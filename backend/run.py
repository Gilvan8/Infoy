"""Inicializador da INfoY IA API (43129) + Painel Admin/Automação (43183) com SelectorEventLoop no Windows."""
import asyncio
import selectors
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import uvicorn
from backend.core.config import settings


async def _serve() -> None:
    cfg_api = uvicorn.Config("backend.main:app", host="127.0.0.1", port=settings.PORT_BACKEND, reload=False)
    cfg_admin = uvicorn.Config("backend.main:app", host="127.0.0.1", port=settings.PORT_ADMIN, reload=False)
    await asyncio.gather(uvicorn.Server(cfg_api).serve(), uvicorn.Server(cfg_admin).serve())


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(_serve(), loop_factory=lambda: asyncio.SelectorEventLoop(selectors.SelectSelector()))
    else:
        asyncio.run(_serve())
