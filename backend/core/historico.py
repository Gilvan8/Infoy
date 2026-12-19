"""Histórico persistente do chat da INfoY IA no PostgreSQL (por usuário)."""
from . import config

LIMITE_TEXTO = 8000
LIMITE_MENSAGENS = 300


async def garantir_tabela() -> None:
    """Cria a tabela de histórico se ainda não existir (idempotente)."""
    if config.db_pool is None:
        return
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                CREATE TABLE IF NOT EXISTS historico_chat (
                    id SERIAL PRIMARY KEY,
                    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
                    role TEXT NOT NULL DEFAULT 'user',
                    texto TEXT NOT NULL,
                    selo TEXT NOT NULL DEFAULT '',
                    motor TEXT NOT NULL DEFAULT '',
                    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            await cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_historico_usuario ON historico_chat(usuario_id, criado_em DESC)"
            )
        await conn.commit()


async def salvar_mensagem(
    usuario_id: int,
    role: str,
    texto: str,
    selo: str = "",
    motor: str = "",
) -> dict:
    assert config.db_pool is not None
    texto_limpo = (texto or "").strip()[:LIMITE_TEXTO]
    if not texto_limpo:
        raise ValueError("Mensagem vazia.")
    papel = "user" if role == "user" else "ia"
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                INSERT INTO historico_chat (usuario_id, role, texto, selo, motor)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id, role, texto, selo, motor, criado_em
                """,
                (usuario_id, papel, texto_limpo, (selo or "")[:80], (motor or "")[:60]),
            )
            row = await cur.fetchone()
            await cur.execute(
                """
                DELETE FROM historico_chat
                WHERE usuario_id = %s AND id NOT IN (
                    SELECT id FROM historico_chat WHERE usuario_id = %s ORDER BY id DESC LIMIT %s
                )
                """,
                (usuario_id, usuario_id, LIMITE_MENSAGENS),
            )
        await conn.commit()
    return {
        "id": row[0],
        "role": row[1],
        "texto": row[2],
        "selo": row[3],
        "motor": row[4],
        "criado_em": row[5].isoformat(),
    }


async def listar_historico(usuario_id: int, limite: int = 100) -> list[dict]:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, role, texto, selo, motor, criado_em
                FROM historico_chat WHERE usuario_id = %s
                ORDER BY id DESC LIMIT %s
                """,
                (usuario_id, max(1, min(int(limite), 300))),
            )
            rows = await cur.fetchall()
    return [
        {"id": r[0], "role": r[1], "texto": r[2], "selo": r[3], "motor": r[4], "criado_em": r[5].isoformat()}
        for r in reversed(rows)
    ]


async def limpar_historico(usuario_id: int) -> int:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute("DELETE FROM historico_chat WHERE usuario_id = %s", (usuario_id,))
            apagadas = cur.rowcount or 0
        await conn.commit()
    return apagadas
