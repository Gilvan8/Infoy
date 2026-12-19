"""Cérebro Artista INfoY IA: geração real de imagens, gráficos SVG e arte vetorial offline."""
import asyncio
import base64
import html
import re
import urllib.parse
import httpx
from .config import settings

_ESTILOS = {
    "logo": ("logotipo profissional vetorial, fundo limpo, símbolo memorável, alta qualidade",
             "logotipo profissional, fundo limpo, símbolo memorável, alta qualidade, sem texto ilegível"),
    "capa": ("capa profissional, composição equilibrada, iluminação cinematográfica, espaço para título, alta resolução",
             "capa profissional, composição equilibrada, iluminação cinematográfica, alta resolução"),
    "banner": ("banner horizontal profissional, composição ampla, espaço para texto, alta resolução",
               "banner horizontal profissional, composição ampla, alta resolução"),
    "icone": ("ícone moderno minimalista, fundo limpo, alto contraste",
              "ícone moderno minimalista, fundo limpo, alto contraste"),
    "foto": ("fotografia realista, lente 50mm, iluminação natural, alta definição",
             "fotografia realista, lente 50mm, iluminação natural, alta definição"),
    "padrao": ("arte digital de alta qualidade, composição profissional, iluminação rica, detalhes nítidos, cores vibrantes",
               "arte digital de alta qualidade, composição profissional, iluminação rica, detalhes nítidos, cores vibrantes"),
}

_RE_VERBO = re.compile(
    r"^\s*(por favor[,!]?\s*)?(crie|criar|gere|gerar|desenhe|desenhar|fa[cç]a|faz|monte|produza|quero|me d[êe])\s+",
    re.I,
)
_RE_OBJETO = re.compile(
    r"^(uma|um|o|a)?\s*(imagem|foto|figura|ilustra[cç][aã]o|arte|desenho|logotipo|logo|capa|banner|[ií]cone|icone|thumbnail|cartaz|p[oô]ster|poster|wallpaper|avatar)\s+(de|do|da|para|com|sobre)?\s*",
    re.I,
)
_RE_GERA_VERBO = re.compile(
    r"\b(gerar|criar|crie|faz|fa[cç]a|desenhe|desenha|monte|produza|ilustre|quero|me d[êe])\b",
    re.I,
)
_RE_OBJETO_VISUAL = re.compile(
    r"\b(imagem|foto|figura|ilustra[cç][aã]o|desenho|logotipo|logo|capa|banner|[ií]cone|icone|thumbnail|cartaz|p[oô]ster|poster|wallpaper|avatar|sticker|figurinha|mascote)\b",
    re.I,
)
_RE_ANALISE = re.compile(r"\b(analise|analisa|olhe|veja|descreva|o que (tem|h[aá]) n)\b", re.I)
_RE_GRAFICO = re.compile(r"\b(gr[aá]fico|infogr[aá]fico|diagrama|fluxograma)\b", re.I)
_RE_COMANDO_GRAFICO = re.compile(
    r"\b(crie|criar|gere|gerar|faz|fa[cç]a|monte|produza|desenhe|quero)\b.*\b(gr[aá]fico|infogr[aá]fico|diagrama|fluxograma)\b",
    re.I,
)


_RE_OBJETO_CODIGO = re.compile(r"\b(site|jogo|app|aplicativo|p[aá]gina|landing|sistema|html|dashboard|calculadora|loja virtual)\b", re.I)
_RE_GERA_DIRETO = re.compile(
    r"^\s*(por favor[,!]?\s*)?(crie|criar|gere|gerar|desenhe|desenhar|fa[cç]a|faz|monte|produza|quero|me d[êe])\s+(uma|um|o|a)?\s*(imagem|foto|figura|ilustra[cç][aã]o|arte|desenho|logotipo|logo|capa|banner|[ií]cone|icone|thumbnail|cartaz|p[oô]ster|poster|wallpaper|avatar)\b",
    re.I,
)


def quer_gerar_imagem(pedido: str) -> bool:
    p = pedido or ""
    if _RE_COMANDO_GRAFICO.search(p):
        return False
    if _RE_OBJETO_CODIGO.search(p) and not _RE_GERA_DIRETO.search(p):
        return False
    if _RE_ANALISE.search(p) and not _RE_GERA_VERBO.search(p):
        return False
    if _RE_GERA_VERBO.search(p) and _RE_OBJETO_VISUAL.search(p):
        return True
    if re.match(r"^\s*(desenhe|desenha|ilustre|ilustra)\b", p, re.I):
        return True
    if _RE_OBJETO_VISUAL.search(p) and re.search(r"\b(para|de|do|da|com|estilo)\b", p, re.I):
        return True
    return False


def quer_grafico(pedido: str) -> bool:
    p = pedido or ""
    if not _RE_GRAFICO.search(p):
        return False
    return bool(_RE_COMANDO_GRAFICO.search(p)) or not _RE_ANALISE.search(p)


def estilo_imagem(pedido: str) -> str:
    p = (pedido or "").lower()
    if re.search(r"\b(logo|logotipo)\b", p):
        return "logo"
    if re.search(r"\b(capa|thumbnail)\b", p):
        return "capa"
    if re.search(r"\bbanner\b", p):
        return "banner"
    if re.search(r"\b([ií]cone|icone|avatar|sticker|figurinha)\b", p):
        return "icone"
    if re.search(r"\b(foto|fotografia|fotografia realista)\b", p):
        return "foto"
    return "padrao"


def montar_prompt_imagem(pedido: str, estilo: str | None = None) -> str:
    base = " ".join((pedido or "").split())
    base = _RE_VERBO.sub("", base).strip()
    base = _RE_OBJETO.sub("", base).strip() or " ".join((pedido or "").split())
    est = estilo or estilo_imagem(pedido)
    sufixo = _ESTILOS.get(est, _ESTILOS["padrao"])[1]
    return f"{base}. {sufixo}. Sem marcas d'água, sem texto distorcido."


def _xml(texto: str) -> str:
    return html.escape((texto or "").replace("\n", " "), quote=True)


def _quebrar_texto(texto: str, max_chars: int = 26, max_linhas: int = 3) -> list[str]:
    palavras = (texto or "").split()
    linhas: list[str] = []
    atual = ""
    for palavra in palavras:
        if len(atual) + len(palavra) + 1 <= max_chars:
            atual = f"{atual} {palavra}".strip()
        else:
            if atual:
                linhas.append(atual)
            atual = palavra[:max_chars]
    if atual:
        linhas.append(atual)
    return linhas[:max_linhas] or ["INfoY IA"]


def gerar_svg_arte(titulo: str, estilo: str | None = None) -> str:
    est = estilo or estilo_imagem(titulo)
    linhas = _quebrar_texto(titulo, 26, 3)
    total = len(linhas)
    y0 = 470 - (total - 1) * 30
    tspans = "".join(
        f'<text x="512" y="{y0 + i * 60}" text-anchor="middle" font-family="Arial, sans-serif" '
        f'font-size="44" font-weight="800" fill="#ffffff">{_xml(linha)}</text>'
        for i, linha in enumerate(linhas)
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090910"/>
      <stop offset="55%" stop-color="#1b1033"/>
      <stop offset="100%" stop-color="#3a1206"/>
    </linearGradient>
    <linearGradient id="laranja" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff6a00"/>
      <stop offset="100%" stop-color="#8b5cf6"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <circle cx="820" cy="210" r="260" fill="#ff6a00" opacity="0.22"/>
  <circle cx="180" cy="820" r="300" fill="#8b5cf6" opacity="0.24"/>
  <circle cx="512" cy="512" r="330" fill="none" stroke="url(#laranja)" stroke-width="6" opacity="0.55"/>
  <rect x="64" y="64" width="896" height="896" rx="48" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2"/>
  {tspans}
  <text x="512" y="{y0 + total * 60 + 18}" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" fill="#ffb27a">Estilo: {_xml(est)} • Criado pela INfoY IA</text>
  <text x="512" y="930" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1" opacity="0.8">INfoY IA • Bitverso.pro</text>
</svg>"""


def _extrair_dados_grafico(pedido: str) -> list[tuple[str, float]]:
    texto = re.sub(r"```[\s\S]*?```", " ", pedido or "")
    partes = [p.strip() for p in re.split(r"[,;\n]+", texto) if p.strip()]
    pares: list[tuple[str, float]] = []
    for parte in partes:
        m = re.search(r"(\d+(?:[.,]\d+)?)\s*(%|mil|k|mi|milh[oõ]es)?\s*$", parte, re.I)
        if not m:
            continue
        valor = float(m.group(1).replace(",", "."))
        sufixo = (m.group(2) or "").lower()
        if sufixo in ("mil", "k"):
            valor *= 1000
        elif sufixo in ("mi", "milhão", "milhoes", "milhões"):
            valor *= 1_000_000
        rotulo = parte[: m.start()].strip(" :-=->")
        rotulo = re.sub(r"^(crie|criar|gere|gerar|faz|fa[cç]a|monte|desenhe|quero)\b.*?\b(gr[aá]fico|infogr[aá]fico|diagrama|fluxograma)\b", "", rotulo, flags=re.I).strip(" :-=->")
        rotulo = re.sub(r"^(de|do|da|para|com|sobre|o|a|um|uma)\s+", "", rotulo, flags=re.I).strip()
        if not rotulo:
            rotulo = f"Item {len(pares) + 1}"
        pares.append((rotulo[:28], valor))
    if len(pares) < 2:
        numeros = [float(n.replace(",", ".")) for n in re.findall(r"\b\d+(?:[.,]\d+)?\b", texto)]
        if len(numeros) >= 2:
            pares = [(f"Item {i + 1}", v) for i, v in enumerate(numeros[:12])]
    return pares[:12]


def gerar_svg_grafico(pedido: str) -> tuple[str, list[tuple[str, float]]] | None:
    dados = _extrair_dados_grafico(pedido)
    if len(dados) < 2:
        return None
    titulo = "Gráfico INfoY IA"
    m = re.search(r"(?i)(?:gr[aá]fico|infogr[aá]fico)\s+(?:de|do|da|sobre)?\s*([^,:;\n.]+)", pedido or "")
    if m and m.group(1).strip():
        titulo = f"Gráfico: {m.group(1).strip()[:40]}"
    largura, altura = 1024, 640
    esq, dir_, topo, base = 90, 60, 120, 120
    area_l, area_a = largura - esq - dir_, altura - topo - base
    max_v = max(v for _, v in dados) or 1
    n = len(dados)
    passo = area_l / n
    barra_l = min(110, passo * 0.62)
    barras = []
    for i, (rotulo, valor) in enumerate(dados):
        h = max(6, (valor / max_v) * area_a)
        x = esq + i * passo + (passo - barra_l) / 2
        y = topo + area_a - h
        valor_txt = f"{valor:,.0f}".replace(",", ".") if valor >= 10 else f"{valor:.1f}".replace(".", ",")
        barras.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{barra_l:.1f}" height="{h:.1f}" rx="10" fill="url(#barra)"/>'
            f'<text x="{x + barra_l / 2:.1f}" y="{y - 12:.1f}" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="#ffd7b8">{_xml(valor_txt)}</text>'
            f'<text x="{x + barra_l / 2:.1f}" y="{altura - base + 40:.1f}" text-anchor="middle" font-family="Arial, sans-serif" font-size="19" fill="#e2e8f0">{_xml(rotulo)}</text>'
        )
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{largura}" height="{altura}" viewBox="0 0 {largura} {altura}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090910"/>
      <stop offset="100%" stop-color="#1b1033"/>
    </linearGradient>
    <linearGradient id="barra" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ff8a3d"/>
      <stop offset="100%" stop-color="#8b5cf6"/>
    </linearGradient>
  </defs>
  <rect width="{largura}" height="{altura}" fill="url(#bg)"/>
  <text x="{esq}" y="70" font-family="Arial, sans-serif" font-size="32" font-weight="800" fill="#ffffff">{_xml(titulo)}</text>
  <line x1="{esq}" y1="{topo + area_a}" x2="{largura - dir_}" y2="{topo + area_a}" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>
  <line x1="{esq}" y1="{topo}" x2="{esq}" y2="{topo + area_a}" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>
  {"".join(barras)}
  <text x="{largura - dir_}" y="{altura - 24}" text-anchor="end" font-family="Arial, sans-serif" font-size="16" fill="#94a3b8">Criado pela INfoY IA</text>
</svg>"""
    return svg, dados


def svg_para_data_url(svg: str) -> str:
    b64 = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


async def _gerar_openai(prompt: str, largura: int, altura: int) -> str | None:
    if not settings.OPENAI_API_KEY:
        return None
    tamanho = "1024x1024"
    if largura > altura:
        tamanho = "1536x1024"
    elif altura > largura:
        tamanho = "1024x1536"
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            r = await client.post(
                "https://api.openai.com/v1/images/generations",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={"model": "gpt-image-1", "prompt": prompt, "size": tamanho, "n": 1},
            )
            if r.status_code != 200:
                return None
            item = (r.json().get("data") or [{}])[0]
            b64 = item.get("b64_json")
            if b64:
                return f"data:image/png;base64,{b64}"
            url = item.get("url")
            if url:
                img = await client.get(url)
                if img.status_code == 200 and img.content:
                    tipo = (img.headers.get("content-type") or "image/png").split(";")[0]
                    return f"data:{tipo};base64,{base64.b64encode(img.content).decode('ascii')}"
    except Exception:
        return None
    return None


async def _gerar_pollinations(prompt: str, largura: int, altura: int) -> str | None:
    url = f"https://image.pollinations.ai/prompt/{urllib.parse.quote(prompt, safe='')}"
    params = {"width": largura, "height": altura, "nologo": "true", "model": "flux"}
    for tentativa in range(2):
        try:
            async with httpx.AsyncClient(timeout=90.0, follow_redirects=True) as client:
                r = await client.get(url, params=params)
                tipo = (r.headers.get("content-type") or "").split(";")[0].strip().lower()
                if r.status_code == 200 and tipo.startswith("image/") and len(r.content) > 1500:
                    b64 = base64.b64encode(r.content).decode("ascii")
                    return f"data:{tipo};base64,{b64}"
        except Exception:
            pass
        if tentativa == 0:
            await asyncio.sleep(1.5)
    return None


async def gerar_imagem(
    pedido: str,
    estilo: str | None = None,
    largura: int = 1024,
    altura: int = 1024,
) -> dict:
    """Gera imagem real (OpenAI ou Pollinations) com reserva em SVG vetorial offline."""
    largura = max(256, min(1536, int(largura or 1024)))
    altura = max(256, min(1536, int(altura or 1024)))
    est = estilo or estilo_imagem(pedido)
    prompt = montar_prompt_imagem(pedido, est)
    provedor_pref = (getattr(settings, "IMAGE_PROVIDER", "auto") or "auto").lower()

    imagem = None
    provedor = "svg-local"
    if provedor_pref in ("auto", "openai"):
        imagem = await _gerar_openai(prompt, largura, altura)
        if imagem:
            provedor = "openai"
    if not imagem and provedor_pref in ("auto", "pollinations", "openai"):
        imagem = await _gerar_pollinations(prompt, largura, altura)
        if imagem:
            provedor = "pollinations"

    svg = None
    if not imagem:
        svg = gerar_svg_arte(pedido, est)
        imagem = svg_para_data_url(svg)
    return {
        "ok": True,
        "imagem": imagem,
        "prompt": prompt,
        "estilo": est,
        "provedor": provedor,
        "tipo": "imagem",
        "largura": largura,
        "altura": altura,
        "svg": svg,
    }


async def gerar_grafico(pedido: str) -> dict | None:
    """Gera gráfico de barras em SVG a partir dos números citados no pedido."""
    resultado = gerar_svg_grafico(pedido)
    if not resultado:
        return None
    svg, dados = resultado
    return {
        "ok": True,
        "imagem": svg_para_data_url(svg),
        "prompt": pedido[:300],
        "estilo": "grafico",
        "provedor": "svg-local",
        "tipo": "grafico",
        "dados": [{"rotulo": r, "valor": v} for r, v in dados],
        "svg": svg,
    }
