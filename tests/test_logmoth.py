"""Teste offline e verificacao --live do rastro Logmoth da INfoY IA.

Uso:
  python tests/test_logmoth.py
  python tests/test_logmoth.py --live

O modo padrao nao usa rede nem configuracao real. O modo --live so roda quando
o desenvolvedor executa localmente, com LOGMOTH_INSTANCE_URL e LOGMOTH_INGEST_KEY
no ambiente do servidor. LOGMOTH_READ_KEY e opcional e usado apenas na consulta.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import uuid
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.core import logmoth  # noqa: E402

ORIGEM = "https://instancia-teste.logmoth.sh"
CHAVE_INGESTAO = "chave-ingestao-sintetica"
CHAVE_LEITURA = "chave-leitura-sintetica"

PROMPT_AMOSTRA = "Pergunta fixa de exemplo: diga ola em uma frase curta."
RESPOSTA_AMOSTRA = "Ola! Este e um rastro de exemplo da INfoY IA."


class TransporteFalso:
    def __init__(self, respostas=None):
        self.requisicoes: list[logmoth.HttpRequest] = []
        self._respostas = list(respostas or [])

    async def __call__(self, req: logmoth.HttpRequest) -> logmoth.HttpResponse:
        self.requisicoes.append(req)
        if self._respostas:
            resposta = self._respostas.pop(0)
            if callable(resposta):
                return resposta(req)
            return resposta
        return logmoth.HttpResponse(200, {}, json.dumps({"accepted": True, "events": []}).encode("utf-8"))


def _linhas(corpo: bytes) -> list[dict]:
    return [json.loads(linha) for linha in corpo.decode("utf-8").splitlines() if linha.strip()]


def _recibo_para(req: logmoth.HttpRequest) -> logmoth.HttpResponse:
    linhas = _linhas(req.body)
    dados = {
        "accepted": True,
        "events": [{"event_id": f"evt-{i}-{uuid.uuid4().hex[:8]}"} for i in range(len(linhas))],
    }
    return logmoth.HttpResponse(200, {}, json.dumps(dados).encode("utf-8"))


def _json(corpo: bytes) -> bytes:
    return json.dumps(corpo).encode("utf-8")


async def teste_origem_aceita_e_recusa():
    assert logmoth.validar_origem("https://instancia-teste.logmoth.sh/") == ORIGEM
    for invalida in (
        "",
        "http://instancia-teste.logmoth.sh",
        "https://a.b.logmoth.sh",
        "https://logmoth.sh",
        "https://usuario:senha@instancia-teste.logmoth.sh",
        "https://instancia-teste.logmoth.sh:8443",
        "https://instancia-teste.logmoth.sh/v1",
        "https://outro-dominio.com",
    ):
        try:
            logmoth.validar_origem(invalida)
            raise AssertionError(f"origem deveria ser recusada: {invalida}")
        except ValueError:
            pass


async def teste_lote_correlacao_ids_e_retentativa_429():
    atrasos: list[float] = []

    async def dormir(segundos: float) -> None:
        atrasos.append(segundos)

    transporte = TransporteFalso([
        logmoth.HttpResponse(429, {"retry-after": "2"}, b""),
        _recibo_para,
    ])
    tracer = logmoth.LogmothTracer(
        ORIGEM,
        CHAVE_INGESTAO,
        transport=transporte,
        batch_size=2,
        flush_interval=0.05,
        request_timeout=1.0,
        max_retries=2,
        sleep=dormir,
    )
    prompt_secreto = "PROMPT-SECRETO-NAO-ENVIAR-1"
    resposta_secreta = "RESPOSTA-SECRETA-NAO-ENVIAR-2"
    assert tracer.registrar_chamada(
        operation="llm.chat",
        model="modelo-teste",
        status="ok",
        duration_ms=12.5,
        request_id="req-alpha-001",
        summary={"step": "chamada_modelo", "tokens": 42},
        allow_content=False,
        content={"prompt": prompt_secreto, "response": resposta_secreta},
    ) == "req-alpha-001"
    assert tracer.registrar_chamada(
        operation="tool.handler",
        model="modelo-teste",
        status="erro",
        duration_ms=3,
        request_id="req-beta-002",
        summary={"step": "ferramenta"},
    ) == "req-beta-002"
    assert await tracer.flush(timeout=5.0)
    await tracer.close(timeout=5.0)

    assert len(transporte.requisicoes) == 2
    primeira, segunda = transporte.requisicoes
    assert primeira.method == "POST"
    assert primeira.url == f"{ORIGEM}/v1/ns/agent_traces/events:batch"
    assert segunda.url == primeira.url
    assert primeira.headers["Authorization"] == f"Bearer {CHAVE_INGESTAO}"
    assert primeira.headers["Content-Type"] == "application/x-ndjson"
    assert primeira.body == segunda.body
    assert atrasos == [2.0]
    for proibido in (prompt_secreto, resposta_secreta, CHAVE_INGESTAO):
        assert proibido.encode("utf-8") not in primeira.body

    eventos = _linhas(primeira.body)
    assert len(eventos) == 2
    chaves = [evento["idempotency_key"] for evento in eventos]
    assert all(isinstance(chave, str) and len(chave) >= 16 for chave in chaves)
    assert len(set(chaves)) == 2
    for evento in eventos:
        assert evento["ts"].endswith("Z")
        attrs = evento["attrs"]
        assert isinstance(attrs["request_id"], str) and attrs["request_id"]
        assert isinstance(attrs["duration_ms"], (int, float)) and not isinstance(attrs["duration_ms"], bool)
        assert isinstance(attrs["status"], str) and isinstance(attrs["model"], str)
        trace = evento["payloads"]["trace"]
        assert isinstance(trace["summary"], dict)
        assert "prompt" not in trace and "response" not in trace
    assert [evento["attrs"]["request_id"] for evento in eventos] == ["req-alpha-001", "req-beta-002"]
    assert eventos[0]["payloads"]["trace"]["summary"].get("tokens") == 42
    assert eventos[0]["payloads"]["trace"]["summary"].get("step") == "chamada_modelo"
    assert transporte.requisicoes[0].url.endswith("events:batch")
    assert "payloads" in eventos[0] and "trace" in eventos[0]["payloads"]
    stats = tracer.estatisticas
    assert stats["sent"] == 2 and stats["failed_batches"] == 0 and stats["dropped_failed"] == 0


async def teste_conteudo_opt_in_explicito():
    async def dormir(segundos: float) -> None:
        return None

    transporte = TransporteFalso([_recibo_para])
    tracer = logmoth.LogmothTracer(
        ORIGEM,
        CHAVE_INGESTAO,
        transport=transporte,
        batch_size=1,
        flush_interval=0.01,
        request_timeout=1.0,
        sleep=dormir,
    )
    tracer.registrar_chamada(
        operation="llm.chat",
        model="modelo-teste",
        status="ok",
        duration_ms=1.0,
        request_id="req-optin-001",
        summary={"step": "amostra"},
        allow_content=True,
        content={"prompt": PROMPT_AMOSTRA, "response": RESPOSTA_AMOSTRA},
    )
    assert await tracer.flush(timeout=5.0)
    await tracer.close(timeout=5.0)
    evento = _linhas(transporte.requisicoes[0].body)[0]
    trace = evento["payloads"]["trace"]
    assert trace["prompt"] == PROMPT_AMOSTRA and trace["response"] == RESPOSTA_AMOSTRA
    assert evento["attrs"]["request_id"] == "req-optin-001"


async def teste_sem_configuracao_nao_envia():
    chaves = ("LOGMOTH_INSTANCE_URL", "LOGMOTH_INGEST_KEY")
    salvos = {chave: os.environ.pop(chave, None) for chave in chaves}
    transporte_original = logmoth._transporte_http

    async def transporte_proibido(*args, **kwargs):
        raise AssertionError("nao deveria enviar sem configuracao")

    logmoth._transporte_http = transporte_proibido
    try:
        logmoth.reset_tracer_padrao()
        assert logmoth.obter_tracer_padrao() is None
        assert logmoth.registrar_chamada_llm(
            operation="llm.chat", model="modelo-teste", status="ok", duration_ms=1.0
        ) is None
        os.environ["LOGMOTH_INSTANCE_URL"] = ORIGEM
        assert logmoth.obter_tracer_padrao() is None
        os.environ.pop("LOGMOTH_INSTANCE_URL")
        os.environ["LOGMOTH_INGEST_KEY"] = CHAVE_INGESTAO
        assert logmoth.registrar_chamada_llm(
            operation="llm.chat", model="modelo-teste", status="ok", duration_ms=1.0
        ) is None
    finally:
        logmoth._transporte_http = transporte_original
        logmoth.reset_tracer_padrao()
        for chave in chaves:
            os.environ.pop(chave, None)
            if salvos[chave] is not None:
                os.environ[chave] = salvos[chave]


async def teste_consulta_confere_identidade():
    trace_amostra = {"summary": {"sample": "fixo"}, "prompt": PROMPT_AMOSTRA, "response": RESPOSTA_AMOSTRA}
    resposta_certa = _json({
        "events": [{
            "event_id": "evt-opaco-001",
            "attrs": {"request_id": "req-consulta-001"},
            "payloads": {"trace": trace_amostra},
        }]
    })
    resposta_errada = _json({
        "events": [{
            "event_id": "evt-opaco-999",
            "attrs": {"request_id": "req-consulta-001"},
            "payloads": {"trace": trace_amostra},
        }]
    })
    transporte = TransporteFalso([
        logmoth.HttpResponse(200, {}, resposta_certa),
        logmoth.HttpResponse(200, {}, resposta_errada),
    ])
    resposta = await logmoth.consultar_trace(
        ORIGEM, CHAVE_LEITURA, "req-consulta-001", transport=transporte
    )
    req = transporte.requisicoes[0]
    assert req.method == "POST"
    assert req.url == f"{ORIGEM}/v1/ns/agent_traces/query"
    assert req.headers["Authorization"] == f"Bearer {CHAVE_LEITURA}"
    assert req.headers["Authorization"] != f"Bearer {CHAVE_INGESTAO}"
    assert req.headers["Content-Type"] == "application/json"
    corpo = json.loads(req.body.decode("utf-8"))
    assert corpo["where"] == [{"attr": "request_id", "eq": "req-consulta-001"}]
    assert corpo["include"] == {"attrs": "*", "payloads": ["trace"]}
    assert corpo["page_size"] == 5
    assert "trace" in corpo["include"]["payloads"]

    evento = logmoth.verificar_evento_consultado(
        resposta,
        event_id="evt-opaco-001",
        request_id="req-consulta-001",
        trace_esperado=trace_amostra,
    )
    assert evento["payloads"]["trace"]["prompt"] == PROMPT_AMOSTRA

    divergente = await logmoth.consultar_trace(
        ORIGEM, CHAVE_LEITURA, "req-consulta-001", transport=transporte
    )
    try:
        logmoth.verificar_evento_consultado(
            divergente,
            event_id="evt-opaco-001",
            request_id="req-consulta-001",
            trace_esperado=trace_amostra,
        )
        raise AssertionError("consulta divergente deveria falhar")
    except ValueError:
        pass
    for kwargs in (
        {"event_id": "evt-opaco-001", "request_id": "req-consulta-002", "trace_esperado": trace_amostra},
        {"event_id": "evt-opaco-001", "request_id": "req-consulta-001", "trace_esperado": {"prompt": "outro"}},
    ):
        try:
            logmoth.verificar_evento_consultado(resposta, **kwargs)
            raise AssertionError("evento divergente deveria falhar")
        except ValueError:
            pass


async def executar_live() -> int:
    origem = (os.environ.get("LOGMOTH_INSTANCE_URL") or "").strip()
    chave = (os.environ.get("LOGMOTH_INGEST_KEY") or "").strip()
    if not origem or not chave:
        print("Defina LOGMOTH_INSTANCE_URL e LOGMOTH_INGEST_KEY no ambiente do servidor.")
        return 1
    request_id = str(uuid.uuid4())
    try:
        tracer = logmoth.LogmothTracer(
            origem,
            chave,
            batch_size=1,
            flush_interval=5.0,
            request_timeout=10.0,
            max_retries=3,
        )
        tracer.registrar_chamada(
            operation="llm.chat",
            model="amostra-fixa-logmoth",
            status="ok",
            duration_ms=1.0,
            request_id=request_id,
            summary={"step": "verificacao_live", "sample": "fixo"},
            allow_content=True,
            content={"prompt": PROMPT_AMOSTRA, "response": RESPOSTA_AMOSTRA},
        )
        confirmado = await tracer.flush(timeout=30.0)
        recibo = tracer.ultimo_recibo
        estatisticas = tracer.estatisticas
        await tracer.close(timeout=5.0)
    except Exception as exc:
        print(f"Falha ao enviar rastro de amostra: {type(exc).__name__}")
        return 1
    if not confirmado or not isinstance(recibo, dict):
        print("Falha: lote nao confirmado pelo Logmoth.")
        print(f"Estatisticas seguras: sent={estatisticas['sent']} failed_batches={estatisticas['failed_batches']} dropped_failed={estatisticas['dropped_failed']}")
        return 1
    eventos = recibo.get("events")
    if not isinstance(eventos, list) or len(eventos) != 1 or not isinstance(eventos[0], dict):
        print("Falha: recibo de envio inesperado.")
        return 1
    event_id = eventos[0].get("event_id")
    if not isinstance(event_id, str) or not event_id:
        print("Falha: recibo sem event_id.")
        return 1
    print(f"request_id={request_id}")
    print(f"event_id={event_id}")
    chave_leitura = (os.environ.get("LOGMOTH_READ_KEY") or "").strip()
    if not chave_leitura:
        print("Status: write-only ate a consulta confirmar.")
        print("Lookup no painel da instancia:")
        print(f"SELECT *, payloads.trace FROM agent_traces WHERE request_id = '{request_id}' LIMIT 5")
        return 0
    try:
        resposta = await logmoth.consultar_trace(origem, chave_leitura, request_id, request_timeout=10.0)
        logmoth.verificar_evento_consultado(
            resposta,
            event_id=event_id,
            request_id=request_id,
            trace_esperado={"prompt": PROMPT_AMOSTRA, "response": RESPOSTA_AMOSTRA},
        )
    except Exception as exc:
        print(f"Falha na verificacao da consulta: {type(exc).__name__}")
        return 1
    print("VERIFIED: event_id, request_id e payload de amostra conferem na consulta.")
    return 0


def rodar_offline() -> int:
    testes = [
        teste_origem_aceita_e_recusa,
        teste_lote_correlacao_ids_e_retentativa_429,
        teste_conteudo_opt_in_explicito,
        teste_sem_configuracao_nao_envia,
        teste_consulta_confere_identidade,
    ]
    for teste in testes:
        asyncio.run(teste())
        print(f"PASS {teste.__name__}")
    print(f"OK: {len(testes)} verificacoes offline do Logmoth passaram.")
    return 0


if __name__ == "__main__":
    if "--live" in sys.argv[1:]:
        raise SystemExit(asyncio.run(executar_live()))
    raise SystemExit(rodar_offline())