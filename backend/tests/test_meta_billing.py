"""Testes focados para respostas de billing e chave ausente da Meta Muse (chat e stream)."""
import asyncio
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import json
from unittest.mock import patch

import httpx

from backend.core import config, cerebros


class MonkeyPatch:
    def __init__(self):
        self._patches = []

    def setattr(self, obj, name, value):
        old = getattr(obj, name)
        setattr(obj, name, value)
        self._patches.append((obj, name, old))

    def undo(self):
        for obj, name, old in reversed(self._patches):
            setattr(obj, name, old)
        self._patches.clear()


class _FakeResponse:
    def __init__(self, status_code, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload

    @property
    def text(self):
        return json.dumps(self._payload)

    async def aread(self):
        return json.dumps(self._payload).encode()


class _FakeClient:
    def __init__(self, response):
        self._response = response

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def post(self, *a, **k):
        return self._response

    def stream(self, *a, **k):
        return _FakeStreamCtx(self._response)


class _FakeStreamCtx:
    def __init__(self, response):
        self._response = response

    async def __aenter__(self):
        return self._response

    async def __aexit__(self, *a):
        return False


def _make_client(response):
    def factory(*a, **k):
        return _FakeClient(response)
    return factory


async def test_missing_key_chat():
    mp = MonkeyPatch()
    try:
        mp.setattr(config.settings, "META_API_KEY", "")
        resp, modelo, tokens = await cerebros._executar_llm_chat(
            [{"role": "user", "content": "oi"}], modo_llm="meta"
        )
        assert resp is not None and "META_API_KEY não configurada" in resp, resp
        assert modelo == "meta/erro", modelo
        print("PASS missing_key_chat")
    finally:
        mp.undo()


async def test_billing_chat():
    mp = MonkeyPatch()
    try:
        mp.setattr(config.settings, "META_API_KEY", "fake-key")
        mp.setattr(config.settings, "META_API_URL", "https://api.meta.ai/v1")
        mp.setattr(config.settings, "META_MODEL", "muse-spark-1.3")
        payload = {"error": {"message": "Billing verification failed. Billing Issue."}}
        with patch.object(httpx, "AsyncClient", _make_client(_FakeResponse(402, payload))):
            resp, modelo, tokens = await cerebros._executar_llm_chat(
                [{"role": "user", "content": "oi"}], modo_llm="meta"
            )
        assert resp is not None and "Billing verification failed" in resp, resp
        assert modelo == "meta/erro", modelo
        print("PASS billing_chat")
    finally:
        mp.undo()


async def test_billing_stream():
    mp = MonkeyPatch()
    try:
        mp.setattr(config.settings, "META_API_KEY", "fake-key")
        mp.setattr(config.settings, "META_API_URL", "https://api.meta.ai/v1")
        mp.setattr(config.settings, "META_MODEL", "muse-spark-1.3")
        payload = {"error": {"message": "Billing verification failed. Billing Issue."}}
        with patch.object(httpx, "AsyncClient", _make_client(_FakeResponse(402, payload))):
            chunks = []
            async for texto, motor in cerebros.stream_llm_chat(
                [{"role": "user", "content": "oi"}], modo_llm="meta"
            ):
                chunks.append((texto, motor))
        assert chunks and "Billing verification failed" in chunks[0][0], chunks
        assert chunks[0][1] == "meta/erro", chunks[0][1]
        print("PASS billing_stream")
    finally:
        mp.undo()


async def test_missing_key_stream():
    mp = MonkeyPatch()
    try:
        mp.setattr(config.settings, "META_API_KEY", "")
        chunks = []
        async for texto, motor in cerebros.stream_llm_chat(
            [{"role": "user", "content": "oi"}], modo_llm="meta"
        ):
            chunks.append((texto, motor))
        assert chunks and "META_API_KEY não configurada" in chunks[0][0], chunks
        print("PASS missing_key_stream")
    finally:
        mp.undo()


async def main():
    await test_missing_key_chat()
    await test_billing_chat()
    await test_billing_stream()
    await test_missing_key_stream()
    print("ALL PASS")


if __name__ == "__main__":
    asyncio.run(main())
