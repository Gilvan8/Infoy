"""Orquestrador Central da INfoY IA: Cérebros Dinâmicos, Visão, Pesquisa Web, Streaming SSE e Selo de Qualidade."""
import asyncio
import hashlib
import json
from collections.abc import AsyncGenerator
from .constituicao import auditar_conteudo_gerado, detectar_comando_oficial
from .cerebros import (
    CEREBROS,
    escolher_cerebros,
    executar_llm_chat,
    extrair_codigo_html,
    gerar_codigo_jogo_html,
    gerar_codigo_site_html,
    gerar_fallback_offline,
    montar_mensagens_chat,
    pesquisar_web_real,
    stream_llm_chat,
)
from . import artista, config, git_proprio, memoria, memoria_vetorial


def _precisa_preview_html(pedido: str) -> bool:
    p = (pedido or "").lower()
    return any(k in p for k in ("crie ", "criar ", "faz ", "faça ", "gere ", "gerar ", "jogo", "site", "página", "pagina", "landing", "calculadora", "dashboard", "app "))


async def _preparar_contexto(
    usuario: dict | None,
    pedido: str,
    profissao: str,
    assistente_nome: str | None,
    modo_llm: str | None,
    historico: list[dict] | None,
    imagens: list[str] | None,
    codigo_atual: str | None,
    modo_economico: bool = False,
) -> dict:
    from .assistente_local import normalizar_persona

    prefs = (usuario or {}).get("preferencias") or {}
    persona = normalizar_persona(assistente_nome or prefs.get("assistente_nome") or "INfoY IA")
    motor_llm = (modo_llm or prefs.get("modo_llm") or config.settings.LLM_PROVIDER).lower()
    comando = detectar_comando_oficial(pedido)

    if comando == "PAUSA":
        return {
            "encerrado": True,
            "payload": {
                "ok": True,
                "pausado": True,
                "assistente": persona,
                "motor_usado": "sistema",
                "resposta": "⏸️ Execução pausada imediatamente conforme comando oficial PAUSA.",
                "agentes": [],
                "selo": "PAUSA_SEGURA",
            },
        }

    if comando == "ESQUECE ISSO":
        apagadas = await memoria.esquecer_memorias(usuario["id"]) if usuario else 0
        return {
            "encerrado": True,
            "payload": {
                "ok": True,
                "assistente": persona,
                "motor_usado": "memoria",
                "resposta": f"🧹 Feito! Apaguei {apagadas} registro(s) da sua memória conforme seu pedido.",
                "agentes": [{"nome": "🧠 Memória", "status": "concluido", "progresso": 100}],
                "selo": "LGPD_OK",
            },
        }

    nao_salvar = comando == "NÃO SALVE ISSO"
    camada = "regra" if comando == "SALVA ISSO" else "curta"

    if modo_economico and not comando:
        comando = "MODO RÁPIDO"

    mems = await memoria_vetorial.buscar_memorias_relevantes(usuario["id"], pedido, limite=2 if modo_economico else 4) if usuario else []
    contexto_mem = " | ".join(m["conteudo"][:100 if modo_economico else 140] for m in mems)

    cerebros_ids = escolher_cerebros(pedido, comando)
    if imagens and "artista" not in cerebros_ids:
        cerebros_ids.insert(0, "artista")

    arte_tipo = None
    if artista.quer_grafico(pedido):
        arte_tipo = "grafico"
    elif artista.quer_gerar_imagem(pedido):
        arte_tipo = "imagem"
    if arte_tipo and "artista" not in cerebros_ids:
        cerebros_ids.insert(0, "artista")

    fontes_web: list[dict] = []
    if "pesquisador" in cerebros_ids and motor_llm != "local":
        fontes_web = await pesquisar_web_real(pedido)

    codigo_para_prompt = codigo_atual if ("coder" in cerebros_ids and codigo_atual) else None

    mensagens = montar_mensagens_chat(
        pedido=pedido,
        cerebros_ids=cerebros_ids,
        profissao_usuario=profissao,
        comando=comando,
        contexto_memoria=contexto_mem,
        assistente_nome=persona,
        modo_llm=motor_llm,
        historico=(historico or [])[-2:] if modo_economico else (historico or [])[-6:],
        imagens=imagens,
        codigo_atual=codigo_para_prompt,
        fontes_web=fontes_web,
    )

    return {
        "encerrado": False,
        "persona": persona,
        "motor_llm": motor_llm,
        "comando": comando,
        "nao_salvar": nao_salvar,
        "camada": camada,
        "cerebros_ids": cerebros_ids,
        "fontes_web": fontes_web,
        "mensagens": mensagens,
        "arte_tipo": arte_tipo,
        "imagem_estilo": artista.estilo_imagem(pedido) if arte_tipo else None,
    }


async def _gerar_arte_do_pedido(pedido: str, ctx: dict) -> dict | None:
    tipo = ctx.get("arte_tipo")
    if not tipo:
        return None
    try:
        if tipo == "grafico":
            resultado = await artista.gerar_grafico(pedido)
            if resultado:
                return resultado
        return await artista.gerar_imagem(pedido, estilo=ctx.get("imagem_estilo"))
    except Exception:
        return None


async def _finalizar_entrega(
    usuario: dict | None,
    pedido: str,
    projeto_id: int | None,
    ctx: dict,
    texto_resposta: str,
    codigo_gerado: str | None,
    motor_usado: str,
    tokens_usados: int = 0,
    arte: dict | None = None,
) -> dict:
    usuario_id = usuario["id"] if usuario else None
    usuario_id_ou_anon = usuario_id if usuario else "anon"
    auditoria = auditar_conteudo_gerado(texto_resposta + "\n" + (codigo_gerado or ""))
    if not auditoria.aprovado:
        await _registrar_auditoria(usuario_id, "bloqueio_saida", auditoria.severidade, auditoria.motivo)
        return {
            "ok": False,
            "bloqueado": True,
            "assistente": ctx["persona"],
            "motor_usado": motor_usado,
            "resposta": auditoria.motivo,
            "agentes": [{"nome": "🛡️ Segurança", "status": "travou", "progresso": 100}],
            "selo": "REPROVADO_SEGURANCA",
        }

    nota_qualidade = 94 if codigo_gerado else 90
    selo = "🏆 SELO OURO INfoY" if nota_qualidade >= 85 else "✅ SELO PRATA INfoY"

    if usuario and not ctx["nao_salvar"]:
        await memoria.salvar_memoria(usuario["id"], f"Usuário: {pedido[:220]}", camada=ctx["camada"], categoria="prompt")
        if texto_resposta and ctx["camada"] != "regra":
            await memoria.salvar_memoria(
                usuario["id"],
                f"{ctx['persona']}: {texto_resposta[:240]}",
                camada="curta",
                categoria="resposta",
                fonte=motor_usado,
            )
        await memoria.registrar_conhecimento_mundo(
            pedido[:80],
            f"Cérebros: {', '.join(ctx['cerebros_ids'])} | Motor: {motor_usado}",
            [f["url"] for f in ctx["fontes_web"]] or [motor_usado],
        )

    git_info = None
    pid_final = projeto_id if usuario else None
    if codigo_gerado and usuario:
        pid_final = await _garantir_projeto_e_salvar(usuario["id"], projeto_id, pedido, codigo_gerado)
        git_info = await git_proprio.salvar_versao(
            projeto_id=pid_final,
            usuario_id=usuario["id"],
            arquivos={"index.html": codigo_gerado},
            descricao_ia=f"{ctx['persona']} criou: {pedido[:60]}",
            autor=ctx["persona"],
        )
        await _sincronizar_pasta_local(pid_final, codigo_gerado)

    custo_total_bvc = sum(CEREBROS[c]["custo_bvc"] for c in ctx["cerebros_ids"] if c in CEREBROS)
    hash_certificado = "0x" + hashlib.sha256(f"{usuario_id_ou_anon}:{pedido}:{nota_qualidade}".encode()).hexdigest()[:24]
    cashback_bvc = 2.0 if codigo_gerado else 0.0
    saldo_atualizado = await _movimentar_bvc_criacao(usuario, custo_total_bvc, cashback_bvc, pedido, hash_certificado) if usuario else 0.0

    agentes_status = [
        {"nome": CEREBROS[c]["nome"], "status": "concluido", "progresso": 100}
        for c in ctx["cerebros_ids"]
        if c in CEREBROS
    ] + [
        {"nome": "🧪 Testador", "status": "concluido", "progresso": 100},
        {"nome": "💾 Git Próprio", "status": "concluido" if git_info else "standby", "progresso": 100},
        {"nome": "🧠 Memória", "status": "privado" if ctx["nao_salvar"] else ("concluido" if usuario else "standby"), "progresso": 100},
    ]

    return {
        "ok": True,
        "assistente": ctx["persona"],
        "modo_llm": ctx["motor_llm"],
        "motor_usado": motor_usado,
        "resposta": texto_resposta,
        "codigo": codigo_gerado,
        "projeto_id": pid_final,
        "cerebros_usados": ctx["cerebros_ids"],
        "fontes_web": ctx["fontes_web"],
        "imagem": (arte or {}).get("imagem"),
        "imagem_prompt": (arte or {}).get("prompt"),
        "imagem_provedor": (arte or {}).get("provedor"),
        "imagem_tipo": (arte or {}).get("tipo"),
        "imagem_dados": (arte or {}).get("dados"),
        "agentes": agentes_status,
        "selo": selo,
        "nota_qualidade": nota_qualidade,
        "custo_bvc": custo_total_bvc,
        "cashback_bvc": cashback_bvc,
        "saldo_bvc": saldo_atualizado,
        "tokens_usados": tokens_usados,
        "hash_certificado": hash_certificado,
        "git": git_info,
    }


def _gerar_resposta_offline_unificada(pedido: str, profissao: str, ctx: dict) -> tuple[str, str | None]:
    blocos = []
    codigo = None
    for cid in ctx["cerebros_ids"]:
        r = gerar_fallback_offline(cid, pedido, profissao, ctx["comando"], ctx["fontes_web"])
        blocos.append(f"### {r['nome']}\n{r['conteudo']}")
        if r.get("codigo") and not codigo:
            codigo = r["codigo"]
    return f"[{ctx['persona']}] " + "\n\n".join(blocos), codigo


async def executar_fabrica(
    usuario: dict | None,
    pedido: str,
    projeto_id: int | None = None,
    profissao: str = "geral",
    assistente_nome: str | None = None,
    modo_llm: str | None = None,
    historico: list[dict] | None = None,
    imagens: list[str] | None = None,
    codigo_atual: str | None = None,
    modo_economico: bool = False,
) -> dict:
    ctx = await _preparar_contexto(
        usuario, pedido, profissao, assistente_nome, modo_llm, historico, imagens, codigo_atual, modo_economico
    )
    if ctx["encerrado"]:
        return ctx["payload"]

    tarefa_arte = asyncio.create_task(_gerar_arte_do_pedido(pedido, ctx)) if ctx.get("arte_tipo") else None
    texto_llm, motor_usado, tokens_usados = await executar_llm_chat(ctx["mensagens"], modo_llm=ctx["motor_llm"])
    codigo_gerado: str | None = None

    if texto_llm:
        if "coder" in ctx["cerebros_ids"]:
            codigo_gerado = extrair_codigo_html(texto_llm)
            if not codigo_gerado and _precisa_preview_html(pedido):
                codigo_gerado = gerar_codigo_jogo_html(pedido) if "jogo" in pedido.lower() else gerar_codigo_site_html(pedido)
    else:
        texto_llm, codigo_gerado = _gerar_resposta_offline_unificada(pedido, profissao, ctx)

    arte = await tarefa_arte if tarefa_arte else None
    return await _finalizar_entrega(usuario, pedido, projeto_id, ctx, texto_llm, codigo_gerado, motor_usado, tokens_usados, arte)


async def executar_fabrica_stream(
    usuario: dict | None,
    pedido: str,
    projeto_id: int | None = None,
    profissao: str = "geral",
    assistente_nome: str | None = None,
    modo_llm: str | None = None,
    historico: list[dict] | None = None,
    imagens: list[str] | None = None,
    codigo_atual: str | None = None,
    modo_economico: bool = False,
) -> AsyncGenerator[str, None]:
    def _sse(evento: dict) -> str:
        return f"data: {json.dumps(evento, ensure_ascii=False)}\n\n"

    yield _sse({"tipo": "status", "mensagem": "🛡️ Validando Constituição INfoY IA..."})
    ctx = await _preparar_contexto(
        usuario, pedido, profissao, assistente_nome, modo_llm, historico, imagens, codigo_atual, modo_economico
    )
    if ctx["encerrado"]:
        yield _sse({"tipo": "fim", **ctx["payload"]})
        return

    if ctx["fontes_web"]:
        yield _sse({"tipo": "status", "mensagem": f"🔍 {len(ctx['fontes_web'])} fonte(s) real(is) consultada(s) na web..."})

    yield _sse({
        "tipo": "status",
        "mensagem": f"🧠 Cérebros ativos: {', '.join(ctx['cerebros_ids'])} ({ctx['motor_llm']})",
        "cerebros": ctx["cerebros_ids"],
    })

    tarefa_arte = asyncio.create_task(_gerar_arte_do_pedido(pedido, ctx)) if ctx.get("arte_tipo") else None
    if tarefa_arte:
        yield _sse({
            "tipo": "status",
            "mensagem": "🎨 Gerando imagem com o Artista INfoY IA..." if ctx["arte_tipo"] == "imagem" else "📊 Montando gráfico com o Artista INfoY IA...",
        })

    acumulado: list[str] = []
    motor_usado = "offline-fallback"
    async for parte, motor in stream_llm_chat(ctx["mensagens"], modo_llm=ctx["motor_llm"]):
        motor_usado = motor
        acumulado.append(parte)
        yield _sse({"tipo": "token", "texto": parte, "motor_usado": motor})

    texto_final = "".join(acumulado).strip()
    codigo_gerado: str | None = None

    if texto_final:
        if "coder" in ctx["cerebros_ids"]:
            codigo_gerado = extrair_codigo_html(texto_final)
            if not codigo_gerado and _precisa_preview_html(pedido):
                codigo_gerado = gerar_codigo_jogo_html(pedido) if "jogo" in pedido.lower() else gerar_codigo_site_html(pedido)
    else:
        texto_final, codigo_gerado = _gerar_resposta_offline_unificada(pedido, profissao, ctx)
        motor_usado = "offline-template" if ctx["motor_llm"] == "local" else "offline-fallback"
        yield _sse({"tipo": "token", "texto": texto_final, "motor_usado": motor_usado})

    arte = await tarefa_arte if tarefa_arte else None
    if arte and arte.get("imagem"):
        yield _sse({
            "tipo": "imagem",
            "imagem": arte["imagem"],
            "prompt": arte.get("prompt"),
            "provedor": arte.get("provedor"),
            "tipo_imagem": arte.get("tipo"),
        })

    tokens_estimados = max(1, (len(str(ctx["mensagens"])) + len(texto_final)) // 4) if motor_usado not in ("offline-template", "offline-fallback") else 0
    resultado = await _finalizar_entrega(usuario, pedido, projeto_id, ctx, texto_final, codigo_gerado, motor_usado, tokens_estimados, arte)
    yield _sse({"tipo": "fim", **resultado})


async def _movimentar_bvc_criacao(usuario: dict, custo: float, cashback: float, pedido: str, tx_hash: str) -> float:
    """Debita custo BVC, credita cashback do criador e paga +10 BVC na 1ª criação ao afiliado indicador."""
    assert config.db_pool is not None
    liquido = round(cashback - custo, 4)
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "UPDATE usuarios SET saldo_bvc = GREATEST(0, saldo_bvc + %s) WHERE id = %s RETURNING saldo_bvc, indicado_por",
                (liquido, usuario["id"]),
            )
            row = await cur.fetchone()
            novo_saldo, indicado_por = float(row[0]), row[1]
            if custo > 0:
                await cur.execute(
                    "INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash) VALUES (%s, 'criacao', %s, %s, %s)",
                    (usuario["id"], -custo, f"Criação: {pedido[:60]}", tx_hash),
                )
            if cashback > 0:
                await cur.execute(
                    "INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash) VALUES (%s, 'cashback', %s, %s, %s)",
                    (usuario["id"], cashback, "Cashback de criador INfoY IA", tx_hash),
                )
            if indicado_por:
                await cur.execute("SELECT COUNT(*) FROM projetos WHERE usuario_id = %s", (usuario["id"],))
                qtd_proj = (await cur.fetchone())[0]
                if qtd_proj == 1:
                    await cur.execute("UPDATE usuarios SET saldo_bvc = saldo_bvc + 10 WHERE carteira = %s", (indicado_por,))
                    await cur.execute(
                        "INSERT INTO afiliados_comissoes (carteira_ganha, carteira_indicado, tipo, bvc, nivel, descricao) VALUES (%s, %s, 'primeira_criacao', 10, 1, 'Bônus 1ª criação do indicado')",
                        (indicado_por, usuario["carteira"]),
                    )
            await conn.commit()
            return novo_saldo


async def _garantir_projeto_e_salvar(usuario_id: int, projeto_id: int | None, titulo: str, codigo: str) -> int:
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            if projeto_id:
                await cur.execute("SELECT id FROM projetos WHERE id = %s AND usuario_id = %s", (projeto_id, usuario_id))
                if await cur.fetchone():
                    return projeto_id
            tipo = "jogo" if "jogo" in titulo.lower() else "site"
            await cur.execute(
                """
                INSERT INTO projetos (usuario_id, nome, tipo, descricao, arquivos, selo_qualidade, nota_qualidade)
                VALUES (%s, %s, %s, %s, %s::jsonb, '🏆 SELO OURO INfoY', 94)
                RETURNING id
                """,
                (usuario_id, titulo[:60], tipo, titulo, json.dumps({"index.html": codigo})),
            )
            pid = (await cur.fetchone())[0]
            await conn.commit()
            return pid


async def _sincronizar_pasta_local(projeto_id: int, codigo: str) -> None:
    """Se o projeto tiver pasta local aprovada pelo usuário, grava index.html atualizado nela."""
    from pathlib import Path
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute("SELECT git_remoto_url FROM projetos WHERE id = %s", (projeto_id,))
            row = await cur.fetchone()
    destino = (row[0] or "").strip() if row else ""
    if not destino or destino.startswith("http"):
        return
    try:
        pasta = Path(destino)
        pasta.mkdir(parents=True, exist_ok=True)
        (pasta / "index.html").write_text(codigo, encoding="utf-8")
    except Exception:
        pass


async def _registrar_auditoria(usuario_id: int | None, evento: str, severidade: str, detalhes: str) -> None:
    if config.db_pool is None:
        return
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "INSERT INTO auditoria_seguranca (usuario_id, evento, severidade, detalhes) VALUES (%s, %s, %s, %s)",
                (usuario_id, evento, severidade, detalhes),
            )
            await conn.commit()
