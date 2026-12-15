"""Autenticação, Carteira Bitverso/BVC e Afiliados 2 Níveis em PostgreSQL."""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
import jwt
from . import config


def _hash_senha(senha: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", senha.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def _verificar_senha(senha: str, armazenada: str) -> bool:
    if "$" not in armazenada:
        return False
    salt, digest = armazenada.split("$", 1)
    check = hashlib.pbkdf2_hmac("sha256", senha.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(check, digest)


def criar_token(usuario: dict) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=24)
    payload = {"sub": str(usuario["id"]), "email": usuario["email"], "carteira": usuario["carteira"], "exp": exp}
    return jwt.encode(payload, config.settings.JWT_SECRET, algorithm="HS256")


def decodificar_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, config.settings.JWT_SECRET, algorithms=["HS256"])
    except Exception:
        return None


async def cadastrar_usuario(nome: str, email: str, senha: str, celular: str = "", ref: str = "") -> dict:
    assert config.db_pool is not None
    email_norm = email.strip().lower()
    if len(senha) < 6:
        return {"ok": False, "erro": "A senha deve ter pelo menos 6 caracteres."}

    base = "".join(c for c in nome.upper() if c.isalpha())[:6] or "INFOY"
    carteira = "0xBVC" + secrets.token_hex(16)
    senha_hash = _hash_senha(senha)

    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute("SELECT id FROM usuarios WHERE email = %s", (email_norm,))
            if await cur.fetchone():
                return {"ok": False, "erro": "Este e-mail já está cadastrado."}

            codigo_afiliado = f"{base}{secrets.randbelow(9000) + 1000}"
            for _ in range(10):
                await cur.execute("SELECT 1 FROM usuarios WHERE codigo_afiliado = %s", (codigo_afiliado,))
                if not await cur.fetchone():
                    break
                codigo_afiliado = f"{base}{secrets.token_hex(3).upper()}"

            indicador_carteira = None
            if ref:
                await cur.execute(
                    "SELECT carteira FROM usuarios WHERE codigo_afiliado = %s",
                    (ref.strip().upper(),),
                )
                ind = await cur.fetchone()
                if ind and ind[0] != carteira:
                    indicador_carteira = ind[0]

            await cur.execute(
                """
                INSERT INTO usuarios (nome, celular, email, senha_hash, carteira, saldo_bvc, codigo_afiliado, indicado_por)
                VALUES (%s, %s, %s, %s, %s, 100.0000, %s, %s)
                RETURNING id, nome, celular, email, nivel, profissao_ativa, carteira, saldo_bvc, codigo_afiliado
                """,
                (nome.strip(), celular.strip(), email_norm, senha_hash, carteira, codigo_afiliado, indicador_carteira),
            )
            u = await cur.fetchone()
            usuario = {
                "id": u[0],
                "nome": u[1],
                "celular": u[2],
                "email": u[3],
                "nivel": u[4],
                "profissao_ativa": u[5],
                "carteira": u[6],
                "saldo_bvc": float(u[7]),
                "codigo_afiliado": u[8],
            }

            await cur.execute(
                """
                INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash)
                VALUES (%s, 'bonus_cadastro', 100.0, 'Bônus de boas-vindas INfoY IA', %s)
                """,
                (usuario["id"], "0x" + secrets.token_hex(12)),
            )

            # Comissão afiliado nível 1 (20 BVC) e nível 2 (5 BVC)
            if indicador_carteira:
                await _pagar_comissao_db(cur, indicador_carteira, carteira, "cadastro", 20.0, 1, f"Indicou {nome}")
                await cur.execute("SELECT indicado_por FROM usuarios WHERE carteira = %s", (indicador_carteira,))
                avo = await cur.fetchone()
                if avo and avo[0]:
                    await _pagar_comissao_db(cur, avo[0], carteira, "cadastro_nivel2", 5.0, 2, f"Indicação indireta de {nome}")

            await conn.commit()

    return {"ok": True, "token": criar_token(usuario), "usuario": usuario}


async def login_usuario(identificador: str, senha: str) -> dict:
    assert config.db_pool is not None
    ident = identificador.strip().lower()
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, nome, celular, email, senha_hash, nivel, profissao_ativa, carteira, saldo_bvc, codigo_afiliado
                FROM usuarios
                WHERE LOWER(email) = %s OR celular = %s
                """,
                (ident, identificador.strip()),
            )
            u = await cur.fetchone()
            if not u or not _verificar_senha(senha, u[4]):
                return {"ok": False, "erro": "E-mail/celular ou senha inválidos."}

            usuario = {
                "id": u[0],
                "nome": u[1],
                "celular": u[2],
                "email": u[3],
                "nivel": u[5],
                "profissao_ativa": u[6],
                "carteira": u[7],
                "saldo_bvc": float(u[8]),
                "codigo_afiliado": u[9],
            }
            return {"ok": True, "token": criar_token(usuario), "usuario": usuario}


async def buscar_usuario_por_id(usuario_id: int) -> dict | None:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, nome, celular, email, nivel, profissao_ativa, carteira, saldo_bvc, codigo_afiliado, preferencias
                FROM usuarios WHERE id = %s
                """,
                (usuario_id,),
            )
            u = await cur.fetchone()
            if not u:
                return None
            return {
                "id": u[0],
                "nome": u[1],
                "celular": u[2],
                "email": u[3],
                "nivel": u[4],
                "profissao_ativa": u[5],
                "carteira": u[6],
                "saldo_bvc": float(u[7]),
                "codigo_afiliado": u[8],
                "preferencias": u[9] or {},
            }


async def _pagar_comissao_db(cur, carteira_ganha: str, carteira_indicado: str, tipo: str, bvc: float, nivel: int, desc: str) -> None:
    await cur.execute("UPDATE usuarios SET saldo_bvc = saldo_bvc + %s WHERE carteira = %s", (bvc, carteira_ganha))
    await cur.execute(
        """
        INSERT INTO afiliados_comissoes (carteira_ganha, carteira_indicado, tipo, bvc, nivel, descricao)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (carteira_ganha, carteira_indicado, tipo, bvc, nivel, desc),
    )


async def painel_afiliado(usuario: dict) -> dict:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT COUNT(*) FROM usuarios WHERE indicado_por = %s",
                (usuario["carteira"],),
            )
            total_indicados = (await cur.fetchone())[0]
            await cur.execute(
                "SELECT COALESCE(SUM(bvc), 0) FROM afiliados_comissoes WHERE carteira_ganha = %s",
                (usuario["carteira"],),
            )
            total_ganho = float((await cur.fetchone())[0])
            await cur.execute(
                """
                SELECT u.nome, u.codigo_afiliado, COUNT(c.id) AS comissoes, COALESCE(SUM(c.bvc), 0) AS total_bvc
                FROM afiliados_comissoes c
                JOIN usuarios u ON u.carteira = c.carteira_ganha
                GROUP BY u.nome, u.codigo_afiliado
                ORDER BY total_bvc DESC
                LIMIT 10
                """
            )
            ranking = [
                {"nome": r[0], "codigo": r[1], "comissoes": r[2], "bvc": float(r[3])}
                for r in await cur.fetchall()
            ]
    return {
        "ok": True,
        "codigo": usuario["codigo_afiliado"],
        "link": f"https://bitverso.pro/?ref={usuario['codigo_afiliado']}",
        "total_indicados": total_indicados,
        "total_ganho_bvc": total_ganho,
        "ranking": ranking,
    }


async def listar_extrato_bvc(usuario_id: int) -> list[dict]:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, tipo, valor_bvc, descricao, tx_hash, criado_em
                FROM transacoes_bvc
                WHERE usuario_id = %s
                ORDER BY criado_em DESC
                LIMIT 30
                """,
                (usuario_id,),
            )
            return [
                {
                    "id": r[0],
                    "tipo": r[1],
                    "valor_bvc": float(r[2]),
                    "descricao": r[3],
                    "tx_hash": r[4],
                    "criado_em": r[5].isoformat(),
                }
                for r in await cur.fetchall()
            ]


async def simular_compra_pix_bvc(usuario: dict, pacote: str = "popular") -> dict:
    """Registra compra de pacote BVC via Pix e paga comissões de afiliado 10% (nível 1) e 2% (nível 2)."""
    pacotes = {"basico": (100.0, 10.0), "popular": (550.0, 40.0), "pro": (1500.0, 100.0)}
    bvc_qtd, reais = pacotes.get(pacote, pacotes["popular"])
    tx_hash = "0xPIX" + secrets.token_hex(12)
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute("UPDATE usuarios SET saldo_bvc = saldo_bvc + %s WHERE id = %s RETURNING saldo_bvc, indicado_por", (bvc_qtd, usuario["id"]))
            row = await cur.fetchone()
            novo_saldo, indicado_por = float(row[0]), row[1]
            await cur.execute(
                "INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash) VALUES (%s, 'pix', %s, %s, %s)",
                (usuario["id"], bvc_qtd, f"Recarga Pix {pacote} (R$ {reais:.2f})", tx_hash),
            )
            if indicado_por:
                c1 = round(bvc_qtd * 0.10, 4)
                await _pagar_comissao_db(cur, indicado_por, usuario["carteira"], "compra_pix", c1, 1, f"Comissão 10% Pix de {usuario['nome']}")
                await cur.execute("SELECT indicado_por FROM usuarios WHERE carteira = %s", (indicado_por,))
                avo = await cur.fetchone()
                if avo and avo[0]:
                    c2 = round(bvc_qtd * 0.02, 4)
                    await _pagar_comissao_db(cur, avo[0], usuario["carteira"], "compra_pix_nivel2", c2, 2, f"Comissão 2% Pix indireto")
            await conn.commit()
    return {"ok": True, "bvc_creditado": bvc_qtd, "reais": reais, "novo_saldo": novo_saldo, "tx_hash": tx_hash}


async def excluir_conta_lgpd(usuario: dict) -> dict:
    """Executa backup redundante (D: e C:) antes de remover definitivamente a conta e dados do usuário."""
    from ..scripts.backup_criptografado import gerar_backup_criptografado
    backups = gerar_backup_criptografado()
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute("DELETE FROM usuarios WHERE id = %s", (usuario["id"],))
            await conn.commit()
    return {
        "ok": True,
        "mensagem": "Conta excluída definitivamente conforme LGPD. Backup criptografado salvo antes da remoção.",
        "backups": [str(p) for p in backups],
    }
