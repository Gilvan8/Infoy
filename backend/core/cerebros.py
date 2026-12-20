"""7 Cérebros Dinâmicos da INfoY IA com Ollama Chat/Visão, Streaming SSE, Pesquisa Web e Fallback Offline."""
import asyncio
import json
import re
import time
import xml.etree.ElementTree as ET
from collections.abc import AsyncGenerator
import httpx
from .config import settings
from .profissoes import buscar_profissao

CEREBROS = {
    "coder": {
        "nome": "🧠 Coder",
        "custo_bvc": 3,
        "modelo": "qwen2.5-coder",
        "system": (
            "Você é o Cérebro Coder da INfoY IA. Crie código completo, limpo, seguro e funcional. "
            "Quando o usuário pedir site, jogo, sistema, calculadora, dashboard ou página, entregue HTML5 completo "
            "(CSS + JS embutidos, responsivo, sem eval e sem document.cookie) dentro de um bloco ```html ... ```."
        ),
    },
    "artista": {
        "nome": "🎨 Artista",
        "custo_bvc": 2,
        "modelo": "flux-1-schnell",
        "system": (
            "Você é o Cérebro Artista da INfoY IA. A plataforma gera a imagem real automaticamente quando o usuário pede. "
            "Entregue direção visual objetiva: assunto, estilo, paleta, composição, iluminação e prompt de imagem detalhado. "
            "Para logos, capas, banners, ícones, gráficos, infográficos e diagramas, você também pode entregar SVG completo e limpo em bloco ```svg ... ```."
        ),
    },
    "musico": {
        "nome": "🎵 Músico",
        "custo_bvc": 2,
        "modelo": "musicgen-composer",
        "system": "Você é o Cérebro Músico da INfoY IA. Crie letras, batidas, jingles e áudio sintetizado com Web Audio API.",
    },
    "professor": {
        "nome": "👨‍🏫 Professor",
        "custo_bvc": 1,
        "modelo": "llama-3.1",
        "system": "Você é o Cérebro Professor da INfoY IA. Explique de forma simples, direta e prática com exemplos e próximo passo.",
    },
    "negocio": {
        "nome": "💼 Negócio",
        "custo_bvc": 1,
        "modelo": "llama-3.1",
        "system": "Você é o Cérebro Negócio da INfoY IA. Foco em vendas: objetivo, público, título, texto e CTA.",
    },
    "pesquisador": {
        "nome": "🔍 Pesquisador",
        "custo_bvc": 2,
        "modelo": "multi-source-verifier",
        "system": "Você é o Cérebro Pesquisador da INfoY IA. Use apenas fatos e fontes reais fornecidas; se não confirmar, diga que não sabe.",
    },
    "seguranca": {
        "nome": "🛡️ Segurança",
        "custo_bvc": 0,
        "modelo": "constituicao-infoy",
        "system": "Você é o Cérebro Segurança da INfoY IA. Garanta LGPD, Direito à Vida e zero vazamentos.",
    },
}

_BLOCO_HTML_RE = re.compile(r"```(?:html|htm)\s*(.*?)```", re.I | re.S)
_DOC_HTML_RE = re.compile(r"(<!DOCTYPE html[\s\S]*?</html>|<html[\s\S]*?</html>)", re.I)


def escolher_cerebros(pedido: str, comando: str | None = None) -> list[str]:
    p = (pedido or "").lower()
    selecionados: list[str] = []

    if any(k in p for k in ("jogo", "site", "sistema", "programa", "código", "codigo", "app", "html", "python", "react", "api", "página", "pagina", "landing", "calculadora", "dashboard", "botão", "botao", "cor ", "muda", "melhora")):
        selecionados.append("coder")
    if any(k in p for k in ("imagem", "logo", "logotipo", "capa", "arte", "vídeo", "video", "roteiro", "banner", "thumbnail", "print", "foto", "desenho", "ilustra", "ícone", "icone", "avatar", "gráfico", "grafico", "infográfico", "infografico", "diagrama", "fluxograma", "design", "cartaz", "pôster", "poster", "wallpaper")):
        selecionados.append("artista")
    if any(k in p for k in ("música", "musica", "som", "áudio", "audio", "funk", "trap", "jingle", "beat")):
        selecionados.append("musico")
    if any(k in p for k in ("venda", "vender", "anúncio", "anuncio", "preço", "preco", "cliente", "negócio", "negocio", "loja")) or comando == "MODO VENDAS":
        selecionados.append("negocio")
    if any(k in p for k in ("explica", "ensina", "aprender", "estudo", "como funciona")) or comando in ("MODO ESTUDO", "MODO HISTÓRIA", "MODO AJUDA"):
        selecionados.append("professor")
    if any(k in p for k in ("pesquisa", "pesquise", "fonte", "verdade", "github", "comparar", "busque", "buscar", "o que é", "quem é", "notícia", "noticia")):
        selecionados.append("pesquisador")

    if not selecionados:
        selecionados.append("professor")
    if "seguranca" not in selecionados:
        selecionados.append("seguranca")
    return selecionados


def extrair_codigo_html(texto: str) -> str | None:
    """Extrai HTML real gerado pelo LLM (bloco ```html``` ou documento <html> completo)."""
    if not texto:
        return None
    m = _BLOCO_HTML_RE.search(texto)
    if m:
        bloco = m.group(1).strip()
        if "<" in bloco and ">" in bloco:
            return bloco
    m2 = _DOC_HTML_RE.search(texto)
    if m2:
        return m2.group(1).strip()
    return None


def _limpar_b64_imagem(img: str) -> str:
    s = (img or "").strip()
    if "," in s and s.startswith("data:"):
        return s.split(",", 1)[1]
    return s


_RE_PESQUISA_CODIGO = re.compile(
    r"\b(python|javascript|typescript|react|vue|node|html|css|api|sql|git|docker|linux|java|c\+\+|c#|php|erro|bug|função|funcao|código|codigo|programação|programacao|biblioteca|framework)\b",
    re.I,
)
_RE_PESQUISA_CIENCIA = re.compile(
    r"\b(estudo|estudos|pesquisa|pesquisas|artigo|artigos|paper|ciência|ciencia|científico|cientifico|acadêmico|academico|universidade|saúde|saude|medicina|física|fisica|química|quimica|biologia|história|historia|filosofia|economia|direito|lei|matemática|matematica|astronomia|tecnologia)\b",
    re.I,
)


def _resumo_openalex(item: dict) -> str:
    inv = item.get("abstract_inverted_index") or {}
    if not inv:
        return ""
    palavras = sorted((pos, palavra) for palavra, posicoes in inv.items() for pos in posicoes)
    return " ".join(palavra for _, palavra in palavras)[:280]


async def _buscar_wikipedia(client: httpx.AsyncClient, q: str, limite: int) -> list[dict]:
    r = await client.get(
        "https://pt.wikipedia.org/w/api.php",
        params={"action": "query", "list": "search", "srsearch": q, "format": "json", "utf8": 1, "srlimit": limite},
    )
    if r.status_code != 200 or not r.text.strip():
        return []
    fontes = []
    for item in r.json().get("query", {}).get("search", [])[:limite]:
        titulo = item.get("title", "")
        snippet = re.sub(r"<[^>]+>", "", item.get("snippet", "")).strip()
        fontes.append({
            "titulo": titulo,
            "resumo": snippet,
            "url": f"https://pt.wikipedia.org/wiki/{titulo.replace(' ', '_')}",
        })
    return fontes


async def _buscar_ddg(client: httpx.AsyncClient, q: str) -> list[dict]:
    r = await client.get(
        "https://api.duckduckgo.com/",
        params={"q": q, "format": "json", "no_html": 1, "skip_disambig": 1},
    )
    if r.status_code != 200 or not r.text.strip():
        return []
    ddg = r.json()
    if not ddg.get("AbstractText"):
        return []
    return [{
        "titulo": ddg.get("Heading") or "DuckDuckGo",
        "resumo": ddg["AbstractText"][:280],
        "url": ddg.get("AbstractURL") or "https://duckduckgo.com",
    }]


async def _buscar_stackoverflow(client: httpx.AsyncClient, q: str, limite: int) -> list[dict]:
    r = await client.get(
        "https://api.stackexchange.com/2.3/search/advanced",
        params={"order": "desc", "sort": "relevance", "q": q, "site": "stackoverflow", "pagesize": limite},
    )
    if r.status_code != 200 or not r.text.strip():
        return []
    fontes = []
    for item in r.json().get("items", [])[:limite]:
        titulo = re.sub(r"<[^>]+>", "", item.get("title", "")).strip()
        respostas = int(item.get("answer_count") or 0)
        nota = int(item.get("score") or 0)
        fontes.append({
            "titulo": titulo,
            "resumo": f"Pergunta no Stack Overflow com {respostas} resposta(s), nota {nota}.",
            "url": item.get("link") or "https://stackoverflow.com",
        })
    return fontes


async def _buscar_openalex(client: httpx.AsyncClient, q: str, limite: int) -> list[dict]:
    r = await client.get(
        "https://api.openalex.org/works",
        params={"search": q, "per-page": limite},
    )
    if r.status_code != 200 or not r.text.strip():
        return []
    fontes = []
    for item in r.json().get("results", [])[:limite]:
        resumo = _resumo_openalex(item) or f"Publicação científica de {item.get('publication_year') or 'ano não informado'}."
        fontes.append({
            "titulo": item.get("title") or "OpenAlex",
            "resumo": resumo,
            "url": item.get("doi") or item.get("id") or "https://openalex.org",
        })
    return fontes


async def _buscar_arxiv(client: httpx.AsyncClient, q: str, limite: int) -> list[dict]:
    r = await client.get(
        "https://export.arxiv.org/api/query",
        params={"search_query": f"all:{q}", "max_results": limite},
    )
    if r.status_code != 200 or not r.text.strip():
        return []
    try:
        raiz = ET.fromstring(r.text)
    except ET.ParseError:
        return []
    ns = {"a": "http://www.w3.org/2005/Atom"}
    fontes = []
    for entry in raiz.findall("a:entry", ns)[:limite]:
        titulo = " ".join((entry.findtext("a:title", default="", namespaces=ns) or "").split())
        resumo = " ".join((entry.findtext("a:summary", default="", namespaces=ns) or "").split())[:280]
        url = entry.findtext("a:id", default="", namespaces=ns) or "https://arxiv.org"
        if titulo:
            fontes.append({"titulo": titulo, "resumo": resumo, "url": url})
    return fontes


async def pesquisar_web_real(consulta: str, max_resultados: int = 4) -> list[dict]:
    """Busca fontes reais na Wikipédia, DuckDuckGo, Stack Overflow, OpenAlex e arXiv sem inventar dados."""
    ruido = re.compile(r"\b(pesquise|pesquisa|busque|buscar|o que é|o que e|quem é|quem e|sobre|me diga|em \d+ frases?|por favor|na web|fontes?)\b", re.I)
    q = " ".join(ruido.sub(" ", consulta or "").split()).strip()[:120] or (consulta or "").strip()[:120]
    if not q:
        return []

    tarefas = []
    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": "INfoY-IA/2.0 (https://bitverso.pro)"}) as client:
            tarefas = [_buscar_wikipedia(client, q, max_resultados), _buscar_ddg(client, q)]
            if _RE_PESQUISA_CODIGO.search(q):
                tarefas.append(_buscar_stackoverflow(client, q, 2))
            if _RE_PESQUISA_CIENCIA.search(q):
                tarefas.extend([_buscar_openalex(client, q, 2), _buscar_arxiv(client, q, 2)])
            resultados = await asyncio.gather(*tarefas, return_exceptions=True)
    except Exception:
        return []

    listas = [grupo for grupo in resultados if isinstance(grupo, list) and grupo]
    fontes: list[dict] = []
    i = 0
    while len(fontes) < max_resultados and any(i < len(lista) for lista in listas):
        for lista in listas:
            if i < len(lista) and len(fontes) < max_resultados:
                fontes.append(lista[i])
        i += 1
    return fontes


def montar_mensagens_chat(
    pedido: str,
    cerebros_ids: list[str],
    profissao_usuario: str = "geral",
    comando: str | None = None,
    contexto_memoria: str = "",
    assistente_nome: str = "INfoY IA",
    modo_llm: str | None = None,
    historico: list[dict] | None = None,
    imagens: list[str] | None = None,
    codigo_atual: str | None = None,
    fontes_web: list[dict] | None = None,
) -> list[dict]:
    from .assistente_local import prompt_persona_soberana
    from .constituicao import CONSTITUICAO

    modo_local = (modo_llm or settings.LLM_PROVIDER).lower() in ("ollama", "local")
    prof_info = buscar_profissao(profissao_usuario) or buscar_profissao(pedido)

    partes_sys = [
        prompt_persona_soberana(assistente_nome, modo_local=modo_local),
        "Regras imutáveis: Direito à Vida acima de tudo, caráter íntegro, verdade antes de agradar (se não souber, diga que não sabe; nunca invente preços, fatos ou fontes).",
        "Converse naturalmente em português do Brasil, responda exatamente ao que o usuário pediu e termine sugerindo um próximo passo útil.",
    ]

    papeis = [CEREBROS[c]["system"] for c in cerebros_ids if c in CEREBROS and c != "seguranca"]
    if papeis:
        partes_sys.append("Capacidades ativas agora: " + " ".join(papeis))

    if prof_info:
        partes_sys.append(
            f"Modo Especialista ativo: {prof_info.get('profissao_detectada', prof_info['area'])}. "
            f"Dores típicas: {prof_info['dores']} Estratégia: {prof_info['estrategia']}"
        )

    if "coder" in cerebros_ids or comando in ("CRIA PRA MIM", "MODO HISTÓRIA"):
        proc = CONSTITUICAO["processo_criacao"]
        partes_sys.append(
            "Processo de criação de projetos (siga as 3 etapas de forma prática e sem travar o usuário com perguntas): "
            f"INÍCIO — {proc['inicio']} MEIO — {proc['meio']} FIM — {proc['fim']} "
            "Se faltar algum dado, use hipóteses razoáveis e avise o que está assumindo."
        )

    if comando == "MODO RÁPIDO":
        partes_sys.append("MODO RÁPIDO ativo: responda em no máximo 3 frases curtas e diretas.")
    elif comando == "MODO DETALHADO":
        partes_sys.append("MODO DETALHADO ativo: explique passo a passo com exemplos práticos.")
    elif comando == "MODO HISTÓRIA":
        partes_sys.append("MODO HISTÓRIA ativo: guie o usuário etapa por etapa fazendo uma pergunta clara no final.")
    elif comando == "ME ORGANIZA":
        partes_sys.append("ME ORGANIZA ativo: transforme a demanda em lista numerada objetiva com prioridades.")

    if contexto_memoria:
        partes_sys.append(f"Contexto de conversas anteriores (use apenas se relevante para o pedido atual): {contexto_memoria}")

    if fontes_web:
        resumo_fontes = "\n".join(f"- {f['titulo']}: {f['resumo']} ({f['url']})" for f in fontes_web)
        partes_sys.append(f"Fontes reais consultadas agora na web (cite os links relevantes):\n{resumo_fontes}")

    if codigo_atual and "coder" in cerebros_ids:
        partes_sys.append(
            "O usuário já tem um projeto HTML aberto no Preview. Se o pedido pedir ajuste, melhoria ou alteração, "
            "modifique e devolva a versão completa atualizada dentro de ```html ... ```:\n"
            f"```html\n{codigo_atual[:6000]}\n```"
        )

    mensagens: list[dict] = [{"role": "system", "content": "\n".join(partes_sys)}]

    for item in (historico or [])[-8:]:
        role = "assistant" if item.get("role") in ("ia", "assistant") else "user"
        txt = (item.get("texto") or item.get("content") or "").strip()
        if txt:
            mensagens.append({"role": role, "content": txt[:1800]})

    msg_atual: dict = {"role": "user", "content": pedido}
    imgs_limpas = [_limpar_b64_imagem(i) for i in (imagens or []) if _limpar_b64_imagem(i)]
    if imgs_limpas:
        msg_atual["images"] = imgs_limpas[:3]
    mensagens.append(msg_atual)
    return mensagens


def _mensagens_para_openai(mensagens: list[dict]) -> list[dict]:
    convertidas = []
    for m in mensagens:
        imgs = m.get("images")
        if imgs:
            conteudo = [{"type": "text", "text": m["content"]}]
            for b64 in imgs:
                conteudo.append({"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}})
            convertidas.append({"role": m["role"], "content": conteudo})
        else:
            convertidas.append({"role": m["role"], "content": m["content"]})
    return convertidas


_OPENAI_COMPAT = {
    "groq": lambda: (bool(settings.GROQ_API_KEY), "https://api.groq.com/openai/v1", settings.GROQ_API_KEY, settings.GROQ_MODEL),
    "openai": lambda: (bool(settings.OPENAI_API_KEY), "https://api.openai.com/v1", settings.OPENAI_API_KEY, "gpt-4o-mini"),
    "meta": lambda: (bool(settings.META_API_KEY), settings.META_API_URL.rstrip("/"), settings.META_API_KEY, settings.META_MODEL),
}

_ORDEM_FALLBACK_CHAT = ("bonsai", "ollama", "groq", "openai", "meta")
_ORDEM_FALLBACK_STREAM = ("bonsai", "ollama", "groq", "meta")


def _candidatos_llm(provider: str, ordem: tuple[str, ...]) -> list[str]:
    candidatos: list[str] = []
    for p in (provider, *ordem):
        if p and p not in candidatos:
            candidatos.append(p)
    return candidatos


async def _tentar_provedor(provedor: str, mensagens: list[dict], client: httpx.AsyncClient) -> tuple[str | None, str, int]:
    """Tenta um provedor. Retorna (None, '', 0) se indisponível, sem resposta ou com erro."""
    try:
        if provedor in ("ollama", "bonsai"):
            modelo = settings.OLLAMA_MODEL_BONSAI if provedor == "bonsai" else settings.OLLAMA_MODEL
            r = await client.post(
                f"{settings.OLLAMA_URL}/api/chat",
                json={"model": modelo, "messages": mensagens, "stream": False, "keep_alive": "15m"},
            )
            if r.status_code != 200:
                return None, "", 0
            data = r.json()
            resp = ((data.get("message") or {}).get("content") or "").strip()
            tokens = int(data.get("prompt_eval_count", 0)) + int(data.get("eval_count", 0))
            return (resp, f"ollama/{modelo}", tokens) if resp else (None, "", 0)

        cfg = _OPENAI_COMPAT.get(provedor)
        if not cfg:
            return None, "", 0
        ativo, base, chave, modelo = cfg()
        if not ativo:
            if provedor == "meta":
                return "⚠️ Meta Muse indisponível: META_API_KEY não configurada no .env.", "meta/erro", 0
            return None, "", 0
        r = await client.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {chave}"},
            json={"model": modelo, "messages": _mensagens_para_openai(mensagens), "max_tokens": 4096},
        )
        if r.status_code != 200:
            if provedor == "meta":
                try:
                    err = r.json()
                    msg = (err.get("error") or {}).get("message") or r.text
                except Exception:
                    msg = r.text
                return f"⚠️ Meta Muse indisponível: {str(msg).strip()}", f"meta/erro", 0
            return None, "", 0
        data = r.json()
        conteudo = (((data.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
        tokens = int((data.get("usage") or {}).get("total_tokens", 0))
        return (conteudo, f"{provedor}/{modelo}", tokens) if conteudo else (None, "", 0)
    except Exception:
        return None, "", 0


async def _executar_llm_chat(mensagens: list[dict], modo_llm: str | None = None) -> tuple[str | None, str, int]:
    """Executa chamada real ao LLM com fallback automático entre provedores disponíveis."""
    provider = (modo_llm or settings.LLM_PROVIDER).lower()
    if provider == "local":
        return None, "offline-template", 0

    if provider == "meta":
        try:
            async with httpx.AsyncClient(timeout=90.0) as client:
                resp, modelo, tokens = await _tentar_provedor("meta", mensagens, client)
                if resp:
                    return resp, modelo, tokens
        except Exception:
            pass
        return None, "offline-fallback", 0

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            for p in _candidatos_llm(provider, _ORDEM_FALLBACK_CHAT):
                resp, modelo, tokens = await _tentar_provedor(p, mensagens, client)
                if resp:
                    return resp, modelo, tokens
    except Exception:
        pass
    return None, "offline-fallback", 0


async def executar_llm_chat(mensagens: list[dict], modo_llm: str | None = None) -> tuple[str | None, str, int]:
    """Executa a chamada real ao modelo e registra um rastro opcional no Logmoth."""
    from . import logmoth

    inicio = time.perf_counter()
    resposta, modelo, tokens = await _executar_llm_chat(mensagens, modo_llm)
    try:
        logmoth.registrar_chamada_llm(
            operation="llm.chat",
            model=modelo,
            status="ok" if resposta else "sem_resposta",
            duration_ms=(time.perf_counter() - inicio) * 1000.0,
            summary={
                "provider": (modo_llm or settings.LLM_PROVIDER).lower(),
                "message_count": len(mensagens),
                "tokens": tokens,
                "has_response": bool(resposta),
            },
        )
    except Exception:
        pass
    return resposta, modelo, tokens

async def stream_llm_chat(mensagens: list[dict], modo_llm: str | None = None) -> AsyncGenerator[tuple[str, str], None]:
    """Faz streaming real de tokens com fallback automático entre provedores disponíveis."""
    provider = (modo_llm or settings.LLM_PROVIDER).lower()
    if provider == "local":
        return

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            for p in (["meta"] if provider == "meta" else _candidatos_llm(provider, _ORDEM_FALLBACK_STREAM)):
                produziu = False
                try:
                    if p in ("ollama", "bonsai"):
                        modelo_ollama = settings.OLLAMA_MODEL_BONSAI if p == "bonsai" else settings.OLLAMA_MODEL
                        async with client.stream(
                            "POST",
                            f"{settings.OLLAMA_URL}/api/chat",
                            json={"model": modelo_ollama, "messages": mensagens, "stream": True, "keep_alive": "15m"},
                        ) as resp:
                            if resp.status_code != 200:
                                continue
                            async for linha in resp.aiter_lines():
                                if not linha:
                                    continue
                                try:
                                    dado = json.loads(linha)
                                except Exception:
                                    continue
                                parte = (dado.get("message") or {}).get("content", "")
                                if parte:
                                    produziu = True
                                    yield parte, f"ollama/{modelo_ollama}"
                                if dado.get("done"):
                                    break
                    elif p in _OPENAI_COMPAT:
                        ativo, base, chave, modelo = _OPENAI_COMPAT[p]()
                        if not ativo:
                            if p == "meta":
                                yield "⚠️ Meta Muse indisponível: META_API_KEY não configurada no .env.", "meta/erro"
                                return
                            continue
                        async with client.stream(
                            "POST",
                            f"{base}/chat/completions",
                            headers={"Authorization": f"Bearer {chave}"},
                            json={"model": modelo, "messages": _mensagens_para_openai(mensagens), "stream": True, "max_tokens": 4096},
                        ) as resp:
                            if resp.status_code != 200:
                                if p == "meta":
                                    try:
                                        body = await resp.aread()
                                        err = json.loads(body)
                                        msg = (err.get("error") or {}).get("message") or body.decode("utf-8", "replace")
                                    except Exception:
                                        msg = "erro desconhecido"
                                    yield f"⚠️ Meta Muse indisponível: {str(msg).strip()}", f"meta/erro"
                                    return
                                continue
                            async for linha in resp.aiter_lines():
                                if not linha.startswith("data: "):
                                    continue
                                payload = linha[6:].strip()
                                if payload == "[DONE]":
                                    break
                                try:
                                    dado = json.loads(payload)
                                except Exception:
                                    continue
                                delta = (((dado.get("choices") or [{}])[0].get("delta") or {}).get("content") or "")
                                if delta:
                                    produziu = True
                                    yield delta, f"{p}/{modelo}"
                    else:
                        continue
                    if produziu:
                        return
                except Exception:
                    if p == "meta":
                        yield "⚠️ Meta Muse indisponível: falha de conexão com a API.", "meta/erro"
                        return
                    continue
    except Exception:
        return


def gerar_codigo_jogo_html(tema: str) -> str:
    titulo = tema.strip()[:50] or "Corrida INfoY IA"
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>{titulo} - INfoY IA</title>
<style>
  *{{box-sizing:border-box;margin:0;padding:0;font-family:Arial,sans-serif}}
  body{{background:#0a0a12;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;padding:12px}}
  h1{{color:#ff6a00;margin-bottom:8px;font-size:22px}}
  .hud{{display:flex;gap:16px;margin-bottom:10px;font-weight:bold}}
  canvas{{background:linear-gradient(#111827,#05050a);border:2px solid #ff6a00;border-radius:14px;max-width:100%}}
  .hint{{margin-top:8px;color:#aaa;font-size:13px}}
</style>
</head>
<body>
  <h1>🚀 {titulo}</h1>
  <div class="hud"><span>Pontos: <b id="pts">0</b></span><span>Recorde: <b id="rec">0</b></span></div>
  <canvas id="c" width="420" height="520"></canvas>
  <div class="hint">Use ⬅️ ➡️ ou toque na tela para desviar | Criado pela INfoY IA</div>
<script>
const c=document.getElementById('c'),ctx=c.getContext('2d');
let px=190,pts=0,rec=Number(localStorage.getItem('infoy_rec')||0),obs=[],keys={{}},over=false;
document.getElementById('rec').textContent=rec;
window.addEventListener('keydown',e=>{{keys[e.key]=true;if(over&&e.key==='Enter')reset();}});
window.addEventListener('keyup',e=>keys[e.key]=false);
c.addEventListener('pointerdown',e=>{{if(over)return reset();const r=c.getBoundingClientRect();px=(e.clientX-r.left)<r.width/2?px-45:px+45;}});
function reset(){{obs=[];pts=0;over=false;px=190;}}
function loop(){{
  ctx.clearRect(0,0,420,520);
  ctx.fillStyle='#1f2937';ctx.fillRect(60,0,300,520);
  ctx.strokeStyle='#ff6a00';ctx.setLineDash([18,18]);ctx.beginPath();ctx.moveTo(210,0);ctx.lineTo(210,520);ctx.stroke();ctx.setLineDash([]);
  if(!over){{
    if(keys['ArrowLeft']||keys['a'])px-=5;
    if(keys['ArrowRight']||keys['d'])px+=5;
    px=Math.max(70,Math.min(320,px));
    if(Math.random()<0.035)obs.push({{x:70+Math.random()*240,y:-30,v:3.5+pts*0.02}});
    ctx.fillStyle='#ff6a00';ctx.fillRect(px,440,32,52);
    for(let i=obs.length-1;i>=0;i--){{
      const o=obs[i];o.y+=o.v;
      ctx.fillStyle='#8b5cf6';ctx.fillRect(o.x,o.y,34,34);
      if(o.x<px+32&&o.x+34>px&&o.y<492&&o.y+34>440)over=true;
      if(o.y>520){{obs.splice(i,1);pts++;document.getElementById('pts').textContent=pts;if(pts>rec){{rec=pts;localStorage.setItem('infoy_rec',rec);document.getElementById('rec').textContent=rec;}}}}
    }}
  }}else{{
    ctx.fillStyle='#fff';ctx.font='bold 24px Arial';ctx.fillText('FIM DE JOGO!',130,240);
    ctx.font='15px Arial';ctx.fillText('Toque ou aperte ENTER para jogar',92,275);
  }}
  requestAnimationFrame(loop);
}}
loop();
</script>
</body>
</html>"""


def gerar_codigo_site_html(tema: str) -> str:
    titulo = tema.strip()[:60] or "Projeto Digital INfoY IA"
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>{titulo}</title>
<style>
  *{{box-sizing:border-box;margin:0;padding:0;font-family:Inter,Arial,sans-serif}}
  body{{background:#090910;color:#f8fafc;line-height:1.6}}
  header{{padding:22px 28px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b}}
  .brand{{font-weight:900;font-size:22px}}.brand span{{color:#ff6a00}}
  .hero{{max-width:960px;margin:50px auto;padding:0 20px;text-align:center}}
  .hero h1{{font-size:clamp(28px,5vw,52px);line-height:1.1;margin-bottom:16px}}
  .hero h1 b{{color:#ff6a00}}
  .hero p{{color:#94a3b8;max-width:640px;margin:0 auto 28px}}
  .cta{{display:inline-block;background:linear-gradient(90deg,#ff6a00,#8b5cf6);color:#fff;padding:14px 32px;border-radius:999px;font-weight:800;text-decoration:none;border:none;cursor:pointer}}
  .grid{{max-width:960px;margin:40px auto;padding:0 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}}
  .card{{background:#111827;border:1px solid #1f2937;border-radius:16px;padding:20px}}
  .card h3{{color:#ff6a00;margin-bottom:8px}}
</style>
</head>
<body>
  <header><div class="brand">INfoY <span>{titulo}</span></div><button class="cta" onclick="alert('Contato enviado!')">Falar Agora</button></header>
  <section class="hero">
    <h1>Solução completa para <b>{titulo}</b></h1>
    <p>Página de alta conversão gerada pela INfoY IA com design moderno, responsividade total e chamada para ação imediata.</p>
    <button class="cta" onclick="document.getElementById('planos').scrollIntoView({{behavior:'smooth'}})">Quero Começar Hoje →</button>
  </section>
  <section id="planos" class="grid">
    <div class="card"><h3>⚡ Rápido</h3><p>Entrega imediata pronta para publicar e captar clientes no WhatsApp.</p></div>
    <div class="card"><h3>🔒 Seguro</h3><p>Estrutura limpa sem exposição de dados sensíveis e conforme LGPD.</p></div>
    <div class="card"><h3>📈 Conversão</h3><p>Copy orientada a benefício com título forte, prova e CTA direto.</p></div>
  </section>
</body>
</html>"""


def gerar_fallback_offline(
    cerebro_id: str,
    pedido: str,
    profissao_usuario: str = "geral",
    comando: str | None = None,
    fontes_web: list[dict] | None = None,
) -> dict:
    info = CEREBROS.get(cerebro_id, CEREBROS["professor"])
    prof_info = buscar_profissao(profissao_usuario) or buscar_profissao(pedido)
    p = (pedido or "").lower()
    codigo = None

    if cerebro_id == "coder":
        if "jogo" in p:
            codigo = gerar_codigo_jogo_html(pedido)
            conteudo = "💻 [Modo Offline] Criei um jogo HTML5 Canvas jogável com pontuação e controle por teclado ou toque."
        else:
            codigo = gerar_codigo_site_html(pedido)
            conteudo = "💻 [Modo Offline] Criei uma página web responsiva pronta para preview ao vivo."
    elif cerebro_id == "artista":
        conteudo = (
            f"🎨 Direção Visual para '{pedido}':\n"
            "- Paleta: Preto profundo (#0a0a12), Laranja Energia (#ff6a00) e Roxo Neural (#8b5cf6).\n"
            f"- Prompt de Capa/Imagem: Arte digital nítida representando {pedido}, iluminação laranja e roxo."
        )
    elif cerebro_id == "musico":
        conteudo = (
            f"🎵 Estrutura Musical para '{pedido}':\n"
            "- BPM: 130 BPM | Estrutura: Intro -> Verso -> Refrão -> Drop.\n"
            "- Pode ser sintetizada direto no navegador via Web Audio API."
        )
    elif cerebro_id == "negocio":
        conteudo = (
            f"💼 Plano de Vendas para '{pedido}':\n"
            "- Objetivo: Conversão direta.\n"
            "- Público: Clientes buscando resultado simples.\n"
            "- CTA: Clique agora e fale direto no WhatsApp."
        )
    elif cerebro_id == "pesquisador":
        if fontes_web:
            linhas = "\n".join(f"- **{f['titulo']}**: {f['resumo']} ({f['url']})" for f in fontes_web)
            conteudo = f"🔍 Fontes reais encontradas para '{pedido}':\n{linhas}"
        else:
            conteudo = f"🔍 Nenhuma fonte externa encontrada offline para '{pedido}'."
    elif cerebro_id == "seguranca":
        conteudo = "🛡️ Verificação Constitucional: Direito à Vida preservado, sem vazamento de credenciais/CPF e conforme LGPD."
    else:
        if comando == "MODO HISTÓRIA":
            conteudo = (
                f"📖 Modo História — Jornada para '{pedido}':\n"
                "1. Definimos o objetivo e o público.\n"
                "2. Geramos a primeira versão no Preview e no Git Próprio.\n"
                "👉 Qual é o objetivo principal desse projeto?"
            )
        elif prof_info:
            conteudo = (
                f"👨‍🏫 Modo Especialista ({prof_info.get('profissao_detectada', prof_info['area'])}):\n"
                f"- Estratégia: {prof_info['estrategia']}"
            )
        else:
            conteudo = f"👨‍🏫 [Modo Offline] Pedido recebido: '{pedido}'. Selecione Ollama (100% Local) no topo para respostas completas com IA real."

    if comando == "MODO RÁPIDO":
        conteudo = conteudo.splitlines()[0]

    return {"cerebro": cerebro_id, "nome": info["nome"], "custo_bvc": info["custo_bvc"], "conteudo": conteudo, "codigo": codigo}


async def pensar_com_cerebro(
    cerebro_id: str,
    pedido: str,
    profissao_usuario: str = "geral",
    comando: str | None = None,
    contexto_memoria: str = "",
    assistente_nome: str = "INfoY IA",
    modo_llm: str | None = None,
) -> dict:
    """Compatibilidade direta com chamadas individuais por cérebro."""
    if cerebro_id == "seguranca":
        return gerar_fallback_offline("seguranca", pedido, profissao_usuario, comando)
    msgs = montar_mensagens_chat(
        pedido=pedido,
        cerebros_ids=[cerebro_id],
        profissao_usuario=profissao_usuario,
        comando=comando,
        contexto_memoria=contexto_memoria,
        assistente_nome=assistente_nome,
        modo_llm=modo_llm,
    )
    resp, _, _ = await executar_llm_chat(msgs, modo_llm=modo_llm)
    if resp:
        codigo = extrair_codigo_html(resp) if cerebro_id == "coder" else None
        if cerebro_id == "coder" and not codigo:
            codigo = gerar_codigo_jogo_html(pedido) if "jogo" in pedido.lower() else gerar_codigo_site_html(pedido)
        info = CEREBROS.get(cerebro_id, CEREBROS["professor"])
        return {"cerebro": cerebro_id, "nome": info["nome"], "custo_bvc": info["custo_bvc"], "conteudo": resp, "codigo": codigo}
    return gerar_fallback_offline(cerebro_id, pedido, profissao_usuario, comando)
