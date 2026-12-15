"""Marketplace da Fábrica (80% criador / 20% fábrica) + Suporte/Tickets + Automação/Backup AES."""
import hashlib
import json
import secrets
from . import config


async def publicar_marketplace(usuario: dict, titulo: str, descricao: str, tipo: str, preco_bvc: float, conteudo: dict, nota_qualidade: int = 90) -> dict:
    if nota_qualidade < 60:
        return {"ok": False, "erro": "Produto reprovado no Selo INfoY (mínimo 60 pontos)."}
    assert config.db_pool is not None
    hash_bc = "0x" + hashlib.sha256(f"{usuario['carteira']}:{titulo}".encode()).hexdigest()[:24]
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                INSERT INTO marketplace_produtos (criador_id, titulo, descricao, tipo, preco_bvc, nota_qualidade, conteudo, hash_blockchain)
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s)
                RETURNING id, titulo, preco_bvc, hash_blockchain, criado_em
                """,
                (usuario["id"], titulo, descricao, tipo, preco_bvc, nota_qualidade, json.dumps(conteudo), hash_bc),
            )
            row = await cur.fetchone()
            await conn.commit()
            return {
                "ok": True,
                "produto": {
                    "id": row[0],
                    "titulo": row[1],
                    "preco_bvc": float(row[2]),
                    "hash_blockchain": row[3],
                    "criado_em": row[4].isoformat(),
                },
            }


async def listar_marketplace() -> list[dict]:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT m.id, m.titulo, m.descricao, m.tipo, m.preco_bvc, m.nota_qualidade, m.vendas, m.avaliacao, m.hash_blockchain, u.nome
                FROM marketplace_produtos m
                JOIN usuarios u ON u.id = m.criador_id
                ORDER BY m.vendas DESC, m.criado_em DESC
                LIMIT 30
                """
            )
            return [
                {
                    "id": r[0],
                    "titulo": r[1],
                    "descricao": r[2],
                    "tipo": r[3],
                    "preco_bvc": float(r[4]),
                    "nota_qualidade": r[5],
                    "vendas": r[6],
                    "avaliacao": float(r[7]),
                    "hash_blockchain": r[8],
                    "criador": r[9],
                }
                for r in await cur.fetchall()
            ]


async def comprar_produto(comprador: dict, produto_id: int) -> dict:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id, criador_id, titulo, preco_bvc, conteudo FROM marketplace_produtos WHERE id = %s",
                (produto_id,),
            )
            prod = await cur.fetchone()
            if not prod:
                return {"ok": False, "erro": "Produto não encontrado."}
            preco = float(prod[3])
            await cur.execute("SELECT saldo_bvc FROM usuarios WHERE id = %s", (comprador["id"],))
            saldo = float((await cur.fetchone())[0])
            if saldo < preco:
                return {"ok": False, "erro": f"Saldo insuficiente ({saldo} BVC). Necessário: {preco} BVC."}

            parcela_criador = round(preco * 0.80, 4)
            tx_hash = "0x" + secrets.token_hex(14)

            await cur.execute("UPDATE usuarios SET saldo_bvc = saldo_bvc - %s WHERE id = %s", (preco, comprador["id"]))
            await cur.execute("UPDATE usuarios SET saldo_bvc = saldo_bvc + %s WHERE id = %s", (parcela_criador, prod[1]))
            await cur.execute("UPDATE marketplace_produtos SET vendas = vendas + 1 WHERE id = %s", (produto_id,))
            await cur.execute(
                "INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash) VALUES (%s, 'compra_loja', %s, %s, %s)",
                (comprador["id"], -preco, f"Compra: {prod[2]}", tx_hash),
            )
            await cur.execute(
                "INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash) VALUES (%s, 'venda_loja', %s, %s, %s)",
                (prod[1], parcela_criador, f"Venda 80%: {prod[2]}", tx_hash),
            )
            await conn.commit()
            return {"ok": True, "mensagem": f"Compra concluída! Criador recebeu {parcela_criador} BVC (80%).", "tx_hash": tx_hash, "conteudo": prod[4]}


BASE_SUPORTE = [
    {
        "id": "login",
        "palavras": ["logar", "entrar", "senha", "esqueci", "token", "conta"],
        "titulo": "Não consigo logar / Esqueci a senha",
        "resposta": "Confira seu e-mail/celular e senha (mínimo 6 caracteres). Se o token expirou (24h), faça login novamente.",
    },
    {
        "id": "bvc",
        "palavras": ["bvc", "saldo", "comprar", "pix", "ganhar"],
        "titulo": "BVC — Saldo, Compra e Ganhos",
        "resposta": "Você começa com 100 BVC ao cadastrar, ganha 20 BVC por amigo indicado e 80% das vendas no Marketplace.",
    },
    {
        "id": "voz",
        "palavras": ["voz", "microfone", "ouve", "falar", "som"],
        "titulo": "Voz e Microfone",
        "resposta": "Permita o microfone no cadeado do navegador e clique no botão 🎤 para falar em português.",
    },
    {
        "id": "git",
        "palavras": ["git", "versao", "versão", "voltar", "ontem", "hora"],
        "titulo": "INfoY Git Própria (Voltar no Tempo)",
        "resposta": "Abra a aba Git Próprio para filtrar versões por data, hora ou função e voltar com 1 clique sem perder o histórico.",
    },
    {
        "id": "lgpd",
        "palavras": ["lgpd", "apagar", "excluir", "privacidade", "esquecer", "dados"],
        "titulo": "LGPD e Privacidade",
        "resposta": "Diga 'ESQUECE ISSO' no chat ou clique em Apagar Minha Memória na aba Memória & LGPD.",
    },
]


def responder_bot_suporte(pergunta: str) -> dict:
    q = (pergunta or "").lower()
    melhor = None
    pontos = 0
    for item in BASE_SUPORTE:
        p = sum(1 for kw in item["palavras"] if kw in q)
        if p > pontos:
            pontos = p
            melhor = item
    if not melhor:
        return {
            "achou": False,
            "titulo": "Não encontrei na base rápida — deseja abrir um ticket?",
            "resposta": "Descreva seu problema abaixo para abrir um ticket salvo no PostgreSQL.",
        }
    return {"achou": True, **melhor}


async def abrir_ticket(usuario_id: int | None, nome: str, email: str, problema: str, categoria: str = "geral") -> dict:
    assert config.db_pool is not None
    codigo = f"ticket_{secrets.token_hex(4)}"
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                INSERT INTO tickets_suporte (codigo, usuario_id, nome, email, categoria, problema)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id, codigo, status, criado_em
                """,
                (codigo, usuario_id, nome, email, categoria, problema),
            )
            row = await cur.fetchone()
            await conn.commit()
            return {"ok": True, "id": row[0], "codigo": row[1], "status": row[2], "criado_em": row[3].isoformat()}


async def listar_tickets() -> list[dict]:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id, codigo, nome, email, categoria, problema, status, resposta, criado_em FROM tickets_suporte ORDER BY criado_em DESC LIMIT 50"
            )
            return [
                {
                    "id": r[0],
                    "codigo": r[1],
                    "nome": r[2],
                    "email": r[3],
                    "categoria": r[4],
                    "problema": r[5],
                    "status": r[6],
                    "resposta": r[7],
                    "criado_em": r[8].isoformat(),
                }
                for r in await cur.fetchall()
            ]
