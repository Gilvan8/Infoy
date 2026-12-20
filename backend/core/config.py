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

    _database_url = os.getenv("DATABASE_URL")
    if _database_url:
        DATABASE_URL: str = _database_url
    else:
        _pg_user = os.getenv("PGUSER", "infoy")
        _pg_password = os.getenv("PGPASSWORD")
        _pg_host = os.getenv("PGHOST", "127.0.0.1")
        _pg_port = os.getenv("PGPORT", "43153")
        _pg_db = os.getenv("PGDATABASE", "infoy_db")
        if not _pg_password:
            raise RuntimeError("Defina DATABASE_URL ou PGPASSWORD no ambiente.")
        DATABASE_URL: str = f"postgresql://{_pg_user}:{_pg_password}@{_pg_host}:{_pg_port}/{_pg_db}"

    JWT_SECRET: str = os.getenv("JWT_SECRET", "")
    if not JWT_SECRET:
        raise RuntimeError("Defina JWT_SECRET no ambiente.")
    BACKUP_SECRET: str = os.getenv("BACKUP_SECRET", "")
    if not BACKUP_SECRET:
        raise RuntimeError("Defina BACKUP_SECRET no ambiente.")
    ADMIN_EMAIL: str = os.getenv("ADMIN_EMAIL", "gilvan@bitverso.pro")

    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "ollama")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
    OLLAMA_URL: str = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    OLLAMA_MODEL: str = os.getenv("OLLAMA_MODEL", "gemma3:4b")
    OLLAMA_MODEL_BONSAI: str = os.getenv("OLLAMA_MODEL_BONSAI", "hf.co/prism-ml/Bonsai-27B-gguf:Q1_0")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    META_API_KEY: str = (os.getenv("META_API_KEY", "") or os.getenv("MODEL_API_KEY", "")).strip()
    META_API_URL: str = os.getenv("META_API_URL", "https://api.meta.ai/v1").strip().rstrip("/")
    META_MODEL: str = os.getenv("META_MODEL", "muse-spark-1.3").strip()
    PIKA_API_KEY: str = os.getenv("PIKA_API_KEY", "")
    IMAGE_PROVIDER: str = os.getenv("IMAGE_PROVIDER", "auto")

    # Pesos do embedding vetorial local (rede neural semântica). Ajuste via .env.
    EMBED_PESO_TOKEN: float = float(os.getenv("EMBED_PESO_TOKEN", "2.0"))
    EMBED_PESO_TRIGRAMA: float = float(os.getenv("EMBED_PESO_TRIGRAMA", "1.0"))
    EMBED_PESO_POR_CARACTERE: float = float(os.getenv("EMBED_PESO_POR_CARACTERE", "0.1"))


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
