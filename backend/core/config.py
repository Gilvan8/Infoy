"""Configuração central e pool assíncrono PostgreSQL da INfoY IA."""
import os
from pathlib import Path
from dotenv import load_dotenv
from psycopg_pool import AsyncConnectionPool

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env")


class Settings:
    PORT_FRONTEND: int = int(os.getenv("PORT_FRONTEND", "43117"))
    PORT_BACKEND: int = int(os.getenv("PORT_BACKEND", "43129"))
    PORT_GIT_PROPRIO: int = int(os.getenv("PORT_GIT_PROPRIO", "43141"))
    PORT_POSTGRES: int = int(os.getenv("PORT_POSTGRES", "43153"))
    PORT_QDRANT: int = int(os.getenv("PORT_QDRANT", "43169"))
    PORT_ADMIN: int = int(os.getenv("PORT_ADMIN", "43183"))

    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "postgresql://infoy:infoy123@127.0.0.1:43153/infoy_db",
    )
    JWT_SECRET: str = os.getenv("JWT_SECRET", "infoy_ia_chave_mestra_2026_bitverso_segura")
    BACKUP_SECRET: str = os.getenv("BACKUP_SECRET", "infoy_backup_aes256_chave_local")
    ADMIN_EMAIL: str = os.getenv("ADMIN_EMAIL", "gilvan@bitverso.pro")

    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "ollama")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    OLLAMA_URL: str = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "gemma3:4b")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")


settings = Settings()

db_pool: AsyncConnectionPool | None = None


async def init_db_pool() -> AsyncConnectionPool:
    """Inicializa o pool assíncrono do PostgreSQL para milhares de conexões."""
    global db_pool
    if db_pool is None:
        db_pool = AsyncConnectionPool(
            conninfo=settings.DATABASE_URL,
            min_size=2,
            max_size=40,
            open=False,
        )
        await db_pool.open()
    return db_pool


async def close_db_pool() -> None:
    global db_pool
    if db_pool is not None:
        await db_pool.close()
        db_pool = None
