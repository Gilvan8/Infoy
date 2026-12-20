"""Memória Vetorial Semântica (Qdrant 43169 + Fallback Matemático em PostgreSQL) para economizar tokens."""
import hashlib
import math
import re
import httpx
from . import config

DIM_VETOR = 128
_TOKEN_RE = re.compile(r"[a-zà-ú0-9]{2,}", re.I)

# Pesos da rede neural (embedding local): ajustáveis via .env (EMBED_PESO_*).
PESO_TOKEN = config.settings.EMBED_PESO_TOKEN
PESO_TRIGRAMA = config.settings.EMBED_PESO_TRIGRAMA
PESO_POR_CARACTERE = config.settings.EMBED_PESO_POR_CARACTERE


def gerar_embedding_local(texto: str) -> list[float]:
    """Gera embedding normalizado de 128 dimensões (palavras + trigramas) sem depender de nuvem.

    Palavras inteiras recebem mais peso que trigramas, e termos mais longos recebem peso extra,
    para que a memória semântica favoreça correspondências de palavras completas.
    """
    vec = [0.0] * DIM_VETOR
    t = (texto or "").lower().strip()
    if not t:
        return vec
    tokens = _TOKEN_RE.findall(t)
    # Palavras inteiras com peso maior
    for tok in tokens:
        peso = PESO_TOKEN + max(0, len(tok) - 3) * PESO_POR_CARACTERE
        h = hashlib.blake2b(tok.encode("utf-8"), digest_size=4).digest()
        idx = int.from_bytes(h[:2], "big") % DIM_VETOR
        sinal = 1.0 if (h[2] & 1) == 0 else -1.0
        vec[idx] += sinal * peso
    # Trigramas com peso menor (capturam variações morfológicas)
    for tok in tokens:
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                tri = tok[i : i + 3]
                h = hashlib.blake2b(tri.encode("utf-8"), digest_size=4).digest()
                idx = int.from_bytes(h[:2], "big") % DIM_VETOR
                sinal = 1.0 if (h[2] & 1) == 0 else -1.0
                vec[idx] += sinal * PESO_TRIGRAMA
    norma = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norma, 6) for v in vec]


def similaridade_cosseno(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


async def indexar_qdrant(memoria_id: int, usuario_id: int, texto: str, camada: str) -> bool:
    """Sincroniza ponto no Qdrant (porta 43169) quando o serviço vetorial estiver disponível."""
    url = f"http://127.0.0.1:{config.settings.PORT_QDRANT}"
    vetor = gerar_embedding_local(texto)
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            await client.put(
                f"{url}/collections/infoy_memorias",
                json={"vectors": {"size": DIM_VETOR, "distance": "Cosine"}},
            )
            r = await client.put(
                f"{url}/collections/infoy_memorias/points",
                json={
                    "points": [
                        {
                            "id": memoria_id,
                            "vector": vetor,
                            "payload": {"usuario_id": usuario_id, "texto": texto[:500], "camada": camada},
                        }
                    ]
                },
            )
            return r.status_code in (200, 201)
    except Exception:
        return False


async def buscar_memorias_relevantes(
    usuario_id: int,
    consulta: str,
    limite: int = 4,
    min_score: float = 0.18,
) -> list[dict]:
    """Busca apenas memórias semanticamente próximas + regras permanentes, reduzindo desperdício de tokens."""
    assert config.db_pool is not None
    q_vec = gerar_embedding_local(consulta)

    # Tenta Qdrant (43169) primeiro quando estiver rodando
    url_qdrant = f"http://127.0.0.1:{config.settings.PORT_QDRANT}"
    try:
        async with httpx.AsyncClient(timeout=1.2) as client:
            rq = await client.post(
                f"{url_qdrant}/collections/infoy_memorias/points/search",
                json={
                    "vector": q_vec,
                    "limit": limite,
                    "with_payload": True,
                    "filter": {"must": [{"key": "usuario_id", "match": {"value": usuario_id}}]},
                },
            )
            if rq.status_code == 200:
                hits = rq.json().get("result", [])
                if hits:
                    return [
                        {
                            "id": h["id"],
                            "camada": h["payload"].get("camada", "curta"),
                            "conteudo": h["payload"].get("texto", ""),
                            "score": round(float(h.get("score", 0.0)), 3),
                        }
                        for h in hits
                        if float(h.get("score", 0.0)) >= min_score
                    ]
    except Exception:
        pass

    # Fallback vetorial local direto sobre o PostgreSQL
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, camada, conteudo
                FROM memorias
                WHERE usuario_id = %s
                ORDER BY (camada = 'regra') DESC, criado_em DESC
                LIMIT 60
                """,
                (usuario_id,),
            )
            rows = await cur.fetchall()

    regras = []
    ranqueadas = []
    for mid, camada, conteudo in rows:
        if camada == "regra":
            regras.append({"id": mid, "camada": camada, "conteudo": conteudo, "score": 1.0})
            continue
        score = similaridade_cosseno(q_vec, gerar_embedding_local(conteudo))
        if score >= min_score:
            ranqueadas.append({"id": mid, "camada": camada, "conteudo": conteudo, "score": round(score, 3)})

    ranqueadas.sort(key=lambda x: x["score"], reverse=True)
    return (regras[:2] + ranqueadas)[:limite]
