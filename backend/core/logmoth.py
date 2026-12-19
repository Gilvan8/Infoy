"""Rastros opcionais de chamadas de modelo (Logmoth) para o backend da INfoY IA.

Usa apenas a biblioteca padrao do Python. A aplicacao nunca falha por causa do
rastro. Variaveis lidas somente em tempo de execucao no servidor:
  LOGMOTH_INSTANCE_URL  origem da instancia (https://<rotulo>.logmoth.sh)
  LOGMOTH_INGEST_KEY    chave de escrita (nunca vai para o navegador)
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Awaitable, Callable
from urllib.parse import urlsplit

_HOST_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
_BATCH_PATH = "/v1/ns/agent_traces/events:batch"
_QUERY_PATH = "/v1/ns/agent_traces/query"


@dataclass(frozen=True)
class HttpRequest:
    method: str
    url: str
    headers: dict[str, str]
    body: bytes


@dataclass(frozen=True)
class HttpResponse:
    status: int
    headers: dict[str, str]
    body: bytes


Transport = Callable[[HttpRequest], Awaitable[HttpResponse]]


def validar_origem(origem: str | None) -> str:
    """Aceita somente https://<um-rotulo>.logmoth.sh sem credenciais, porta ou caminho."""
    if not origem or not origem.strip():
        raise ValueError("LOGMOTH_INSTANCE_URL ausente")
    partes = urlsplit(origem.strip())
    if partes.scheme != "https":
        raise ValueError("origem Logmoth precisa usar https")
    if partes.username or partes.password:
        raise ValueError("origem Logmoth nao pode ter credenciais")
    try:
        porta = partes.port
    except ValueError as exc:
        raise ValueError("porta invalida na origem Logmoth") from exc
    if porta is not None:
        raise ValueError("origem Logmoth nao pode ter porta")
    if partes.path not in ("", "/") or partes.query or partes.fragment:
        raise ValueError("origem Logmoth nao pode ter caminho, query ou fragmento")
    host = (partes.hostname or "").lower()
    rotulos = host.split(".")
    if len(rotulos) != 3 or rotulos[1] != "logmoth" or rotulos[2] != "sh" or not _HOST_RE.match(rotulos[0]):
        raise ValueError("origem Logmoth precisa ser https://<instancia>.logmoth.sh")
    if partes.netloc.lower() != host:
        raise ValueError("origem Logmoth invalida")
    return f"https://{host}"


class _SemRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


async def _transporte_http(req: HttpRequest, timeout: float) -> HttpResponse:
    def executar() -> HttpResponse:
        opener = urllib.request.build_opener(_SemRedirect())
        pedido = urllib.request.Request(req.url, data=req.body, headers=req.headers, method=req.method)
        try:
            with opener.open(pedido, timeout=timeout) as resp:
                cabecalhos = {k.lower(): v for k, v in resp.headers.items()}
                return HttpResponse(resp.status, cabecalhos, resp.read())
        except urllib.error.HTTPError as exc:
            corpo = b""
            try:
                corpo = exc.read()
            except Exception:
                pass
            cabecalhos = {k.lower(): v for k, v in (exc.headers.items() if exc.headers else [])}
            return HttpResponse(exc.code, cabecalhos, corpo)

    return await asyncio.to_thread(executar)


def _agora_rfc3339() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _texto_curto(valor: Any, limite: int) -> str:
    if not isinstance(valor, str):
        valor = str(valor or "")
    return valor.strip()[:limite]


def _duracao_numerica(valor: Any) -> float:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        return 0.0
    numero = float(valor)
    if numero != numero or numero in (float("inf"), float("-inf")):
        return 0.0
    return max(0.0, round(numero, 3))


def _resumo_seguro(summary: Any) -> dict[str, Any]:
    if not isinstance(summary, dict):
        return {}
    limpo: dict[str, Any] = {}
    for chave, valor in list(summary.items())[:20]:
        if not isinstance(chave, str) or not chave:
            continue
        nome = chave[:40]
        if isinstance(valor, bool) or valor is None:
            limpo[nome] = valor
        elif isinstance(valor, (int, float)):
            if valor == valor and valor not in (float("inf"), float("-inf")):
                limpo[nome] = valor
        elif isinstance(valor, str):
            limpo[nome] = valor[:200]
    return limpo


def _recibo_valido(dados: Any, tamanho: int) -> bool:
    if not isinstance(dados, dict):
        return False
    if "accepted" not in dados or not dados.get("accepted"):
        return False
    eventos = dados.get("events")
    if not isinstance(eventos, list) or len(eventos) != tamanho:
        return False
    for item in eventos:
        if not isinstance(item, dict):
            return False
        event_id = item.get("event_id")
        if not isinstance(event_id, str) or not event_id:
            return False
    return True


class LogmothTracer:
    """Fila assincrona limitada com lote por tempo, retentativa e contagem de descartes."""

    def __init__(
        self,
        origin: str,
        ingest_key: str,
        *,
        transport: Transport | None = None,
        batch_size: int = 16,
        flush_interval: float = 2.0,
        request_timeout: float = 5.0,
        max_retries: int = 3,
        max_retry_delay: float = 30.0,
        max_queue: int = 256,
        sleep: Callable[[float], Awaitable[Any]] | None = None,
    ) -> None:
        self.origin = validar_origem(origin)
        if not ingest_key or not ingest_key.strip():
            raise ValueError("LOGMOTH_INGEST_KEY ausente")
        self._ingest_key = ingest_key.strip()
        self._transport = transport
        self._batch_size = max(1, int(batch_size))
        self._flush_interval = max(0.0, float(flush_interval))
        self._request_timeout = max(0.1, float(request_timeout))
        self._max_retries = max(0, int(max_retries))
        self._max_retry_delay = max(0.0, float(max_retry_delay))
        self._max_queue = max(1, int(max_queue))
        self._sleep = sleep or asyncio.sleep
        self._fila: asyncio.Queue[dict[str, Any]] | None = None
        self._tarefa: asyncio.Task[Any] | None = None
        self.ultimo_recibo: dict[str, Any] | None = None
        self._enviados = 0
        self._lotes_falhos = 0
        self._descartados_fila_cheia = 0
        self._descartados_falha = 0
        self._descartados_sem_loop = 0
        self._descartados_fechamento = 0

    @property
    def estatisticas(self) -> dict[str, int]:
        return {
            "sent": self._enviados,
            "failed_batches": self._lotes_falhos,
            "dropped_queue_full": self._descartados_fila_cheia,
            "dropped_failed": self._descartados_falha,
            "dropped_no_loop": self._descartados_sem_loop,
            "dropped_on_close": self._descartados_fechamento,
        }

    def registrar_chamada(
        self,
        *,
        operation: str,
        model: str,
        status: str,
        duration_ms: Any,
        request_id: str | None = None,
        summary: dict[str, Any] | None = None,
        allow_content: bool = False,
        content: dict[str, str] | None = None,
    ) -> str | None:
        """Enfileira um rastro sem bloqueio. Conteudo bruto so entra com allow_content=True."""
        try:
            rid = _texto_curto(request_id, 80) if request_id else uuid.uuid4().hex
            if not rid:
                rid = uuid.uuid4().hex
            trace: dict[str, Any] = {"summary": _resumo_seguro(summary)}
            if allow_content is True and isinstance(content, dict):
                for chave in ("prompt", "response"):
                    valor = content.get(chave)
                    if isinstance(valor, str) and valor:
                        trace[chave] = valor[:4000]
            evento = {
                "ts": _agora_rfc3339(),
                "idempotency_key": uuid.uuid4().hex,
                "attrs": {
                    "request_id": rid,
                    "operation": _texto_curto(operation, 80),
                    "model": _texto_curto(model, 120),
                    "status": _texto_curto(status, 40),
                    "duration_ms": _duracao_numerica(duration_ms),
                },
                "payloads": {"trace": trace},
            }
            return self._enfileirar(evento, rid)
        except Exception:
            self._descartados_falha += 1
            return None

    def _enfileirar(self, evento: dict[str, Any], request_id: str) -> str | None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            self._descartados_sem_loop += 1
            return None
        if self._fila is None:
            self._fila = asyncio.Queue(maxsize=self._max_queue)
        try:
            self._fila.put_nowait(evento)
        except asyncio.QueueFull:
            self._descartados_fila_cheia += 1
            return None
        if self._tarefa is None or self._tarefa.done():
            self._tarefa = loop.create_task(self._trabalhador())
        return request_id

    async def _trabalhador(self) -> None:
        fila = self._fila
        if fila is None:
            return
        while True:
            primeiro = await fila.get()
            lote = [primeiro]
            prazo = time.monotonic() + self._flush_interval
            while len(lote) < self._batch_size:
                restante = prazo - time.monotonic()
                if restante <= 0:
                    break
                try:
                    item = await asyncio.wait_for(fila.get(), timeout=restante)
                except asyncio.TimeoutError:
                    break
                lote.append(item)
            try:
                await self._enviar_lote(lote)
            except asyncio.CancelledError:
                raise
            except Exception:
                self._lotes_falhos += 1
                self._descartados_falha += len(lote)
            finally:
                for _ in lote:
                    fila.task_done()

    def _backoff(self, tentativa: int) -> float:
        return min(self._max_retry_delay, 0.5 * (2 ** tentativa))

    def _espera_retry_after(self, valor: str | None, tentativa: int) -> float:
        if valor:
            segundos: float | None = None
            try:
                segundos = float(valor.strip())
            except ValueError:
                try:
                    data = parsedate_to_datetime(valor)
                    if data.tzinfo is None:
                        data = data.replace(tzinfo=timezone.utc)
                    segundos = (data - datetime.now(timezone.utc)).total_seconds()
                except Exception:
                    segundos = None
            if segundos is not None:
                return max(0.0, min(segundos, self._max_retry_delay))
        return self._backoff(tentativa)

    async def _enviar_lote(self, lote: list[dict[str, Any]]) -> bool:
        corpo = ("\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in lote) + "\n").encode("utf-8")
        req = HttpRequest(
            "POST",
            f"{self.origin}{_BATCH_PATH}",
            {
                "Authorization": f"Bearer {self._ingest_key}",
                "Content-Type": "application/x-ndjson",
                "Accept": "application/json",
            },
            corpo,
        )
        for tentativa in range(self._max_retries + 1):
            try:
                if self._transport is None:
                    resp = await _transporte_http(req, self._request_timeout)
                else:
                    resp = await asyncio.wait_for(self._transport(req), timeout=self._request_timeout)
            except Exception:
                if tentativa < self._max_retries:
                    await self._sleep(self._backoff(tentativa))
                    continue
                break
            if resp.status == 200:
                try:
                    dados = json.loads(resp.body.decode("utf-8"))
                except Exception:
                    dados = None
                if _recibo_valido(dados, len(lote)):
                    self.ultimo_recibo = dados
                    self._enviados += len(lote)
                    return True
                break
            if resp.status == 429 and tentativa < self._max_retries:
                espera = self._espera_retry_after(resp.headers.get("retry-after"), tentativa)
                await self._sleep(espera)
                continue
            if 500 <= resp.status < 600 and tentativa < self._max_retries:
                await self._sleep(self._backoff(tentativa))
                continue
            break
        self._lotes_falhos += 1
        self._descartados_falha += len(lote)
        return False

    async def flush(self, timeout: float = 15.0) -> bool:
        if self._fila is None or self._tarefa is None:
            return True
        try:
            await asyncio.wait_for(self._fila.join(), timeout=max(0.1, float(timeout)))
            return True
        except asyncio.TimeoutError:
            return False

    async def close(self, timeout: float = 15.0) -> bool:
        confirmado = await self.flush(timeout=timeout)
        tarefa = self._tarefa
        self._tarefa = None
        if tarefa is not None and not tarefa.done():
            tarefa.cancel()
            try:
                await tarefa
            except (asyncio.CancelledError, Exception):
                pass
        fila = self._fila
        if fila is not None:
            while True:
                try:
                    fila.get_nowait()
                except asyncio.QueueEmpty:
                    break
                else:
                    self._descartados_fechamento += 1
                    fila.task_done()
        return confirmado


_tracer_padrao: LogmothTracer | None = None
_tracer_config: tuple[str, str] | None = None


def obter_tracer_padrao() -> LogmothTracer | None:
    """Le LOGMOTH_INSTANCE_URL e LOGMOTH_INGEST_KEY em tempo de execucao do servidor."""
    global _tracer_padrao, _tracer_config
    origem = (os.environ.get("LOGMOTH_INSTANCE_URL") or "").strip()
    chave = (os.environ.get("LOGMOTH_INGEST_KEY") or "").strip()
    if not origem or not chave:
        return None
    assinatura = (origem, chave)
    if _tracer_padrao is None or _tracer_config != assinatura:
        _tracer_padrao = LogmothTracer(origem, chave)
        _tracer_config = assinatura
    return _tracer_padrao


def reset_tracer_padrao() -> None:
    global _tracer_padrao, _tracer_config
    _tracer_padrao = None
    _tracer_config = None


async def fechar_tracer_padrao(timeout: float = 5.0) -> None:
    global _tracer_padrao, _tracer_config
    tracer = _tracer_padrao
    _tracer_padrao = None
    _tracer_config = None
    if tracer is not None:
        try:
            await tracer.close(timeout=timeout)
        except Exception:
            pass


def registrar_chamada_llm(
    *,
    operation: str,
    model: str,
    status: str,
    duration_ms: Any,
    request_id: str | None = None,
    summary: dict[str, Any] | None = None,
    allow_content: bool = False,
    content: dict[str, str] | None = None,
) -> str | None:
    """Registra um rastro pelo tracer padrao. Sem configuracao, nao faz nada."""
    try:
        tracer = obter_tracer_padrao()
        if tracer is None:
            return None
        return tracer.registrar_chamada(
            operation=operation,
            model=model,
            status=status,
            duration_ms=duration_ms,
            request_id=request_id,
            summary=summary,
            allow_content=allow_content,
            content=content,
        )
    except Exception:
        return None


async def consultar_trace(
    origin: str,
    read_key: str,
    request_id: str,
    *,
    transport: Transport | None = None,
    request_timeout: float = 10.0,
    sleep: Callable[[float], Awaitable[Any]] | None = None,
    max_retries: int = 2,
) -> dict[str, Any]:
    """Consulta um rastro por request_id com a chave de leitura. Nao usar no app."""
    origem = validar_origem(origin)
    if not read_key or not read_key.strip():
        raise ValueError("chave de leitura ausente")
    rid = (request_id or "").strip()
    if not rid:
        raise ValueError("request_id ausente")
    corpo = json.dumps(
        {
            "where": [{"attr": "request_id", "eq": rid}],
            "include": {"attrs": "*", "payloads": ["trace"]},
            "page_size": 5,
        },
        separators=(",", ":"),
    ).encode("utf-8")
    req = HttpRequest(
        "POST",
        f"{origem}{_QUERY_PATH}",
        {
            "Authorization": f"Bearer {read_key.strip()}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        corpo,
    )
    dormir = sleep or asyncio.sleep
    ultimo_status = 0
    for tentativa in range(max(0, int(max_retries)) + 1):
        try:
            if transport is None:
                resp = await _transporte_http(req, request_timeout)
            else:
                resp = await asyncio.wait_for(transport(req), timeout=request_timeout)
        except Exception:
            if tentativa < max_retries:
                await dormir(min(30.0, 0.5 * (2 ** tentativa)))
                continue
            raise
        ultimo_status = resp.status
        if resp.status == 200:
            try:
                dados = json.loads(resp.body.decode("utf-8"))
            except Exception as exc:
                raise ValueError("resposta de consulta Logmoth invalida") from exc
            if not isinstance(dados, dict):
                raise ValueError("resposta de consulta Logmoth invalida")
            return dados
        if resp.status == 429 and tentativa < max_retries:
            await dormir(1.0)
            continue
        break
    raise RuntimeError(f"consulta Logmoth falhou com status {ultimo_status}")


def verificar_evento_consultado(
    resposta: dict[str, Any],
    *,
    event_id: str,
    request_id: str,
    trace_esperado: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Confere event_id, request_id e payloads.trace exatos do evento consultado."""
    eventos = resposta.get("events") if isinstance(resposta, dict) else None
    if not isinstance(eventos, list):
        raise ValueError("resposta de consulta sem eventos")
    for evento in eventos:
        if not isinstance(evento, dict):
            continue
        if evento.get("event_id") != event_id:
            continue
        attrs = evento.get("attrs") or {}
        if not isinstance(attrs, dict) or attrs.get("request_id") != request_id:
            continue
        if trace_esperado:
            payloads = evento.get("payloads") or {}
            trace = payloads.get("trace") if isinstance(payloads, dict) else None
            if not isinstance(trace, dict):
                continue
            if any(trace.get(chave) != valor for chave, valor in trace_esperado.items()):
                continue
        return evento
    raise ValueError("evento consultado nao corresponde ao envio")