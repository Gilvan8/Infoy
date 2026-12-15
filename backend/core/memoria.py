"""Memória Expansível da INfoY IA em PostgreSQL (Curta, Média, Longa, Regras e Mundo)."""
from . import config


async def salvar_memoria(
    usuario_id: int,
    conteudo: str,
    camada: str = "curta",
    categoria: str = "conversa",
    fonte: str = "chat",
) -> dict:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                INSERT INTO memorias (usuario_id, camada, categoria, conteudo, fonte)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id, camada, categoria, conteudo, criado_em
                """,
                (usuario_id, camada, categoria, conteudo, fonte),
            )
            row = await cur.fetchone()
            # Compressão automática da memória curta quando atingir 50 registros
            if camada == "curta":
                await cur.execute(
                    "SELECT COUNT(*) FROM memorias WHERE usuario_id = %s AND camada = 'curta' AND comprimida = FALSE",
                    (usuario_id,),
                )
                total = (await cur.fetchone())[0]
                if total >= 50:
                    await comprimir_memorias(usuario_id)
            await conn.commit()
            try:
                from .memoria_vetorial import indexar_qdrant
                await indexar_qdrant(row[0], usuario_id, conteudo, camada)
            except Exception:
                pass
            return {
                "id": row[0],
                "camada": row[1],
                "categoria": row[2],
                "conteudo": row[3],
                "criado_em": row[4].isoformat(),
            }


async def comprimir_memorias(usuario_id: int) -> str:
    """Comprime lote antigo de memórias curtas em 1 resumo na memória longa sem apagar histórico."""
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, conteudo FROM memorias
                WHERE usuario_id = %s AND camada = 'curta' AND comprimida = FALSE
                ORDER BY criado_em ASC LIMIT 30
                """,
                (usuario_id,),
            )
            rows = await cur.fetchall()
            if not rows:
                return "Nada para comprimir."
            ids = [r[0] for r in rows]
            resumo = " | ".join(r[1][:80] for r in rows[:5])
            await cur.execute(
                """
                INSERT INTO memorias (usuario_id, camada, categoria, conteudo, resumo, fonte)
                VALUES (%s, 'longa', 'compressao_automatica', %s, %s, 'sistema')
                """,
                (usuario_id, f"Resumo comprimido de {len(rows)} interações: {resumo}", resumo),
            )
            await cur.execute(
                "UPDATE memorias SET comprimida = TRUE WHERE id = ANY(%s)",
                (ids,),
            )
            await conn.commit()
            return f"{len(rows)} memórias comprimidas para camada longa."


async def listar_memorias(usuario_id: int, limite: int = 40) -> list[dict]:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, camada, categoria, conteudo, resumo, fonte, comprimida, criado_em
                FROM memorias
                WHERE usuario_id = %s
                ORDER BY criado_em DESC
                LIMIT %s
                """,
                (usuario_id, limite),
            )
            rows = await cur.fetchall()
            return [
                {
                    "id": r[0],
                    "camada": r[1],
                    "categoria": r[2],
                    "conteudo": r[3],
                    "resumo": r[4],
                    "fonte": r[5],
                    "comprimida": r[6],
                    "criado_em": r[7].isoformat(),
                }
                for r in rows
            ]


async def esquecer_memorias(usuario_id: int, termo: str | None = None) -> int:
    """Atende ao comando 'ESQUECE ISSO' e direitos LGPD de exclusão."""
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            if termo:
                await cur.execute(
                    "DELETE FROM memorias WHERE usuario_id = %s AND conteudo ILIKE %s",
                    (usuario_id, f"%{termo}%"),
                )
            else:
                await cur.execute("DELETE FROM memorias WHERE usuario_id = %s", (usuario_id,))
            apagadas = cur.rowcount
            await conn.commit()
            return apagadas


async def registrar_conhecimento_mundo(topico: str, padrao: str, fontes: list[str]) -> None:
    """Memória anônima coletiva sem dados pessoais."""
    import json
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM conhecimento_mundo WHERE topico = %s LIMIT 1",
                (topico[:120],),
            )
            row = await cur.fetchone()
            if row:
                await cur.execute(
                    "UPDATE conhecimento_mundo SET frequencia = frequencia + 1, atualizado_em = NOW() WHERE id = %s",
                    (row[0],),
                )
            else:
                await cur.execute(
                    "INSERT INTO conhecimento_mundo (topico, padrao_aprendido, fontes) VALUES (%s, %s, %s::jsonb)",
                    (topico[:120], padrao[:500], json.dumps(fontes)),
                )
            await conn.commit()
