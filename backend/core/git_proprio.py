"""INfoY Git Própria: Versionamento no PostgreSQL + Disco por Data, Hora, Modificação e Função."""
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path
from . import config

GIT_DIR = config.ROOT_DIR / "git-proprio"
_FUNC_JS_RE = re.compile(r"function\s+([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{")


def _extrair_blocos_funcoes(codigo: str) -> list[tuple[str, str]]:
    """Extrai funções JS nomeadas de arquivos HTML/JS com balanceamento de chaves."""
    encontradas: list[tuple[str, str]] = []
    for m in _FUNC_JS_RE.finditer(codigo or ""):
        nome = m.group(1)
        inicio = m.start()
        abre = m.end() - 1
        nivel = 0
        fim = abre
        for idx in range(abre, min(len(codigo), abre + 4000)):
            ch = codigo[idx]
            if ch == "{":
                nivel += 1
            elif ch == "}":
                nivel -= 1
                if nivel == 0:
                    fim = idx + 1
                    break
        if fim > abre:
            encontradas.append((nome, codigo[inicio:fim]))
        if len(encontradas) >= 25:
            break
    return encontradas


async def _indexar_funcoes_projeto(cur, projeto_id: int, arquivos: dict) -> None:
    html = (arquivos or {}).get("index.html")
    if not isinstance(html, str):
        return
    for nome_fn, corpo in _extrair_blocos_funcoes(html):
        await cur.execute(
            """
            INSERT INTO funcoes_codigo (projeto_id, nome_funcao, arquivo, codigo_funcao, versao)
            VALUES (%s, %s, 'index.html', %s, 1)
            ON CONFLICT (projeto_id, arquivo, nome_funcao)
            DO NOTHING
            """,
            (projeto_id, nome_fn, corpo),
        )


async def listar_funcoes(projeto_id: int) -> list[dict]:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, nome_funcao, arquivo, codigo_funcao, versao, atualizado_em
                FROM funcoes_codigo
                WHERE projeto_id = %s
                ORDER BY nome_funcao ASC
                """,
                (projeto_id,),
            )
            return [
                {
                    "id": r[0],
                    "nome_funcao": r[1],
                    "arquivo": r[2],
                    "codigo_funcao": r[3],
                    "versao": r[4],
                    "atualizado_em": r[5].isoformat(),
                }
                for r in await cur.fetchall()
            ]


async def salvar_versao(
    projeto_id: int,
    usuario_id: int,
    arquivos: dict,
    descricao_ia: str,
    autor: str = "INfoY IA",
    tipo: str = "codigo",
) -> dict:
    assert config.db_pool is not None
    agora = datetime.now()
    payload = json.dumps(arquivos, ensure_ascii=False, sort_keys=True)
    hash_v = hashlib.sha256(f"{payload}{agora.isoformat()}".encode("utf-8")).hexdigest()[:12]

    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT COALESCE(MAX(numero_versao), 0) + 1 FROM versoes_git WHERE projeto_id = %s",
                (projeto_id,),
            )
            num_versao = (await cur.fetchone())[0]

            await cur.execute(
                """
                INSERT INTO versoes_git (
                    projeto_id, usuario_id, numero_versao, autor, descricao_ia, tipo,
                    arquivos_snapshot, hash_versao, data_dia, hora_texto
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                RETURNING id, numero_versao, autor, descricao_ia, hash_versao, data_dia, hora_texto, criado_em
                """,
                (
                    projeto_id,
                    usuario_id,
                    num_versao,
                    autor,
                    descricao_ia,
                    tipo,
                    payload,
                    hash_v,
                    agora.date(),
                    agora.strftime("%H:%M:%S"),
                ),
            )
            row = await cur.fetchone()
            await cur.execute(
                "UPDATE projetos SET arquivos = %s::jsonb, atualizado_em = NOW() WHERE id = %s",
                (payload, projeto_id),
            )
            await _indexar_funcoes_projeto(cur, projeto_id, arquivos)
            await conn.commit()

    # Grava snapshot local também em git-proprio/<usuario>/<data>/
    pasta = GIT_DIR / f"user_{usuario_id}" / agora.strftime("%Y-%m-%d")
    pasta.mkdir(parents=True, exist_ok=True)
    arq = pasta / f"v{num_versao}-{agora.strftime('%H-%M-%S')}-{hash_v}.json"
    arq.write_text(
        json.dumps(
            {
                "projeto_id": projeto_id,
                "versao": num_versao,
                "autor": autor,
                "descricao": descricao_ia,
                "hash": hash_v,
                "arquivos": arquivos,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    return {
        "id": row[0],
        "numero_versao": row[1],
        "autor": row[2],
        "descricao_ia": row[3],
        "hash_versao": row[4],
        "data_dia": row[5].isoformat(),
        "hora_texto": row[6],
        "criado_em": row[7].isoformat(),
    }


async def listar_timeline(
    projeto_id: int,
    data_dia: str | None = None,
    hora_prefixo: str | None = None,
    busca: str | None = None,
) -> list[dict]:
    assert config.db_pool is not None
    filtros = ["projeto_id = %s"]
    params: list = [projeto_id]
    if data_dia:
        filtros.append("data_dia = %s")
        params.append(data_dia)
    if hora_prefixo:
        filtros.append("hora_texto LIKE %s")
        params.append(f"{hora_prefixo}%")
    if busca:
        filtros.append("descricao_ia ILIKE %s")
        params.append(f"%{busca}%")

    sql = f"""
        SELECT id, numero_versao, autor, descricao_ia, tipo, hash_versao, data_dia, hora_texto, arquivos_snapshot, criado_em
        FROM versoes_git
        WHERE {' AND '.join(filtros)}
        ORDER BY numero_versao DESC
        LIMIT 60
    """
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, tuple(params))
            rows = await cur.fetchall()
            return [
                {
                    "id": r[0],
                    "numero_versao": r[1],
                    "autor": r[2],
                    "descricao_ia": r[3],
                    "tipo": r[4],
                    "hash_versao": r[5],
                    "data_dia": r[6].isoformat(),
                    "hora_texto": r[7],
                    "arquivos": r[8],
                    "criado_em": r[9].isoformat(),
                }
                for r in rows
            ]


async def restaurar_versao(projeto_id: int, versao_id: int, usuario_id: int) -> dict | None:
    """Voltar ou avançar para qualquer versão sem apagar o histórico futuro."""
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT numero_versao, arquivos_snapshot, descricao_ia FROM versoes_git WHERE id = %s AND projeto_id = %s",
                (versao_id, projeto_id),
            )
            alvo = await cur.fetchone()
            if not alvo:
                return None
    return await salvar_versao(
        projeto_id=projeto_id,
        usuario_id=usuario_id,
        arquivos=alvo[1],
        descricao_ia=f"Restaurou para v{alvo[0]} ({alvo[2]})",
        autor="Você (Timeline)",
        tipo="restauracao",
    )


async def atualizar_funcao_modular(
    projeto_id: int,
    usuario_id: int,
    nome_funcao: str,
    codigo_funcao: str,
    arquivo: str = "index.html",
) -> dict:
    """Atualiza apenas uma função isolada e salva nova versão no Git Próprio."""
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                INSERT INTO funcoes_codigo (projeto_id, nome_funcao, arquivo, codigo_funcao, versao)
                VALUES (%s, %s, %s, %s, 1)
                ON CONFLICT (projeto_id, arquivo, nome_funcao)
                DO UPDATE SET codigo_funcao = EXCLUDED.codigo_funcao, versao = funcoes_codigo.versao + 1, atualizado_em = NOW()
                RETURNING id, versao
                """,
                (projeto_id, nome_funcao, arquivo, codigo_funcao),
            )
            f_row = await cur.fetchone()
            await cur.execute("SELECT arquivos FROM projetos WHERE id = %s", (projeto_id,))
            proj = await cur.fetchone()
            arquivos = dict(proj[0]) if proj and proj[0] else {}
            if arquivo == "index.html" and isinstance(arquivos.get("index.html"), str):
                html_atual = arquivos["index.html"]
                for fn_nome, fn_bloco in _extrair_blocos_funcoes(html_atual):
                    if fn_nome == nome_funcao:
                        arquivos["index.html"] = html_atual.replace(fn_bloco, codigo_funcao, 1)
                        break
            arquivos[f"{arquivo}::{nome_funcao}()"] = codigo_funcao
            await conn.commit()

    versao = await salvar_versao(
        projeto_id=projeto_id,
        usuario_id=usuario_id,
        arquivos=arquivos,
        descricao_ia=f"Atualizou função modular {nome_funcao}() em {arquivo} (v{f_row[1]})",
        autor="Você (Modular)",
        tipo="funcao",
    )
    return {"funcao": nome_funcao, "versao_funcao": f_row[1], "git": versao}
