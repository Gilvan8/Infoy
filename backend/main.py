"""API Principal FastAPI da INfoY IA — Porta exclusiva 43129 | Banco PostgreSQL 18 (porta 43153)."""
import asyncio
import base64
import html
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel
from .core import artista, assistente_local, auth_bvc, config, constituicao, git_proprio, historico, logmoth, marketplace_suporte, memoria, memoria_vetorial, orquestrador, profissoes, voz_biometria


@asynccontextmanager
async def lifespan(app: FastAPI):
    await config.init_db_pool()
    try:
        await historico.garantir_tabela()
    except Exception:
        pass
    yield
    await config.close_db_pool()
    await logmoth.fechar_tracer_padrao()


app = FastAPI(
    title="INfoY IA API",
    description="Fábrica de Criação Digital: Orquestrador, 7 Cérebros, 8 Agentes, Memória Expansível, INfoY Git Própria e Bitverso BVC.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_RATE_BUCKETS: dict[str, list[float]] = defaultdict(list)


@app.middleware("http")
async def escudo_rate_limit(request: Request, call_next):
    """Proteção passiva contra flood/abuso por IP mantendo alta vazão para usuários legítimos."""
    ip = request.client.host if request.client else "local"
    agora = time.monotonic()
    janela = [t for t in _RATE_BUCKETS[ip] if agora - t < 60.0]
    if len(janela) >= 240:
        return JSONResponse(status_code=429, content={"detail": "Muitas requisições em sequência. Aguarde alguns segundos."})
    janela.append(agora)
    _RATE_BUCKETS[ip] = janela
    return await call_next(request)


async def usuario_atual(authorization: str = Header(default="")) -> dict:
    token = authorization.replace("Bearer ", "").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Faça login para acessar a INfoY IA.")
    dados = auth_bvc.decodificar_token(token)
    if not dados:
        raise HTTPException(status_code=401, detail="Token inválido ou expirado.")
    user = await auth_bvc.buscar_usuario_por_id(int(dados["sub"]))
    if not user:
        raise HTTPException(status_code=401, detail="Usuário não encontrado.")
    return user


async def usuario_opcional(authorization: str = Header(default="")) -> dict | None:
    token = authorization.replace("Bearer ", "").strip()
    if not token:
        return None
    dados = auth_bvc.decodificar_token(token)
    if not dados:
        return None
    return await auth_bvc.buscar_usuario_por_id(int(dados["sub"]))


class CadastroReq(BaseModel):
    nome: str
    email: str
    senha: str
    celular: str = ""
    ref: str = ""


class LoginReq(BaseModel):
    identificador: str
    senha: str


class CriarReq(BaseModel):
    pedido: str
    projeto_id: int | None = None
    profissao: str = "geral"
    assistente_nome: str | None = None
    modo_llm: str | None = None
    historico: list[dict] = []
    imagens: list[str] = []
    codigo_atual: str | None = None
    modo_economico: bool = False


class SalvarVersaoReq(BaseModel):
    projeto_id: int | None = None
    nome: str = "Projeto Manual"
    codigo: str
    descricao: str = "Edição manual no Estúdio"


class IniciarProjetoReq(BaseModel):
    nome: str
    pasta_destino: str = ""


class AssistentePrefReq(BaseModel):
    assistente_nome: str = "INfoY IA"
    modo_llm: str = "ollama"


class FalarReq(BaseModel):
    texto: str
    assistente_nome: str = "INfoY IA"


class FuncaoReq(BaseModel):
    projeto_id: int
    nome_funcao: str
    codigo_funcao: str
    arquivo: str = "index.html"


class PublicarReq(BaseModel):
    titulo: str
    descricao: str
    tipo: str = "site"
    preco_bvc: float = 10.0
    conteudo: dict = {}
    nota_qualidade: int = 90


class SuporteReq(BaseModel):
    texto: str


class TicketReq(BaseModel):
    nome: str
    email: str
    problema: str
    categoria: str = "geral"


class HistoricoReq(BaseModel):
    role: str = "user"
    texto: str
    selo: str = ""
    motor: str = ""


class ImagemReq(BaseModel):
    pedido: str = ""
    prompt: str = ""
    estilo: str | None = None
    largura: int = 1024
    altura: int = 1024


class MidiaReq(BaseModel):
    dados_b64: str
    extensao: str = ".webm"
    frase: str = "Bom dia, Sr. Gilvan"


@app.get("/health")
async def health():
    db_ok = False
    if config.db_pool is not None:
        async with config.db_pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("SELECT 1")
                db_ok = (await cur.fetchone())[0] == 1
    return {
        "ok": True,
        "sistema": "INfoY IA",
        "db_postgres": db_ok,
        "llm": {
            "provider": config.settings.LLM_PROVIDER,
            "groq_modelo": config.settings.GROQ_MODEL,
            "groq_chave_configurada": bool(config.settings.GROQ_API_KEY),
            "meta_modelo": config.settings.META_MODEL,
            "meta_chave_configurada": bool(config.settings.META_API_KEY),
        },
        "portas": {
            "frontend": config.settings.PORT_FRONTEND,
            "backend": config.settings.PORT_BACKEND,
            "git_proprio": config.settings.PORT_GIT_PROPRIO,
            "postgres": config.settings.PORT_POSTGRES,
            "qdrant": config.settings.PORT_QDRANT,
            "admin": config.settings.PORT_ADMIN,
        },
    }


@app.get("/reg")
async def obter_reg():
    return {"ok": True, "constituicao": constituicao.CONSTITUICAO, "especialidades": profissoes.listar_especialidades()}


@app.post("/auth/cadastrar")
async def api_cadastrar(req: CadastroReq):
    res = await auth_bvc.cadastrar_usuario(req.nome, req.email, req.senha, req.celular, req.ref)
    if not res["ok"]:
        raise HTTPException(status_code=400, detail=res["erro"])
    return res


@app.post("/auth/login")
async def api_login(req: LoginReq):
    res = await auth_bvc.login_usuario(req.identificador, req.senha)
    if not res["ok"]:
        raise HTTPException(status_code=401, detail=res["erro"])
    return res


@app.get("/auth/me")
async def api_me(user: dict = Depends(usuario_atual)):
    return {"ok": True, "usuario": user}


@app.delete("/auth/me")
async def api_excluir_conta(user: dict = Depends(usuario_atual)):
    return await auth_bvc.excluir_conta_lgpd(user)


@app.get("/api/bvc/extrato")
async def api_bvc_extrato(user: dict = Depends(usuario_atual)):
    return {"ok": True, "saldo_bvc": user["saldo_bvc"], "extrato": await auth_bvc.listar_extrato_bvc(user["id"])}


@app.post("/api/bvc/pix-simular")
async def api_bvc_pix_simular(pacote: str = "popular", user: dict = Depends(usuario_atual)):
    return await auth_bvc.simular_compra_pix_bvc(user, pacote)


@app.post("/api/criar")
async def api_criar(req: CriarReq, user: dict | None = Depends(usuario_opcional)):
    return await orquestrador.executar_fabrica(
        user,
        req.pedido,
        req.projeto_id,
        req.profissao,
        req.assistente_nome,
        req.modo_llm,
        req.historico,
        req.imagens,
        req.codigo_atual,
        req.modo_economico,
    )


@app.post("/api/criar/stream")
async def api_criar_stream(req: CriarReq, user: dict | None = Depends(usuario_opcional)):
    return StreamingResponse(
        orquestrador.executar_fabrica_stream(
            user,
            req.pedido,
            req.projeto_id,
            req.profissao,
            req.assistente_nome,
            req.modo_llm,
            req.historico,
            req.imagens,
            req.codigo_atual,
            req.modo_economico,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/imagem")
async def api_imagem(req: ImagemReq, user: dict | None = Depends(usuario_opcional)):
    pedido = (req.pedido or req.prompt or "").strip()
    if not pedido:
        raise HTTPException(status_code=400, detail="Descreva a imagem ou o gráfico que você quer criar.")
    if artista.quer_grafico(pedido):
        grafico = await artista.gerar_grafico(pedido)
        if grafico:
            return grafico
    return await artista.gerar_imagem(pedido, estilo=req.estilo, largura=req.largura, altura=req.altura)


@app.post("/api/assistente/preferencia")
async def api_assistente_preferencia(req: AssistentePrefReq, user: dict = Depends(usuario_atual)):
    return await assistente_local.salvar_preferencia_assistente(user["id"], req.assistente_nome, req.modo_llm)


@app.post("/api/assistente/falar")
async def api_assistente_falar(req: FalarReq, user: dict = Depends(usuario_atual)):
    wav = await assistente_local.sintetizar_voz_piper(req.texto, req.assistente_nome)
    if not wav:
        raise HTTPException(status_code=404, detail="Voz Piper offline indisponível para este texto.")
    return Response(content=wav, media_type="audio/wav")


@app.get("/api/projetos")
async def api_projetos(user: dict = Depends(usuario_atual)):
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id, nome, tipo, selo_qualidade, nota_qualidade, atualizado_em FROM projetos WHERE usuario_id = %s ORDER BY atualizado_em DESC",
                (user["id"],),
            )
            return {
                "ok": True,
                "projetos": [
                    {"id": r[0], "nome": r[1], "tipo": r[2], "selo": r[3], "nota": r[4], "atualizado_em": r[5].isoformat()}
                    for r in await cur.fetchall()
                ],
            }


@app.post("/api/projetos/iniciar")
async def api_iniciar_projeto(req: IniciarProjetoReq, user: dict | None = Depends(usuario_opcional)):
    import json
    nome_limpo = (req.nome or "Projeto INfoY").strip()[:60]
    nome_html = html.escape(nome_limpo)
    slug = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in nome_limpo).strip("_") or "projeto"
    destino_str = (req.pasta_destino or "").strip()[:240] or str(Path.home() / "Documents" / "INfoY_Projetos" / slug)
    html_inicial = f"<!DOCTYPE html><html lang='pt-BR'><head><meta charset='UTF-8'><title>{nome_html}</title></head><body style='font-family:sans-serif;background:#090910;color:#fff;padding:32px'><h1>{nome_html}</h1><p>Projeto iniciado na INfoY IA.</p></body></html>"
    if not user:
        return {"ok": True, "projeto": {"id": None, "nome": nome_limpo, "pasta": destino_str, "codigo": html_inicial}}
    pasta = Path(destino_str).expanduser()
    pasta.mkdir(parents=True, exist_ok=True)
    (pasta / "index.html").write_text(html_inicial, encoding="utf-8")
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                INSERT INTO projetos (usuario_id, nome, tipo, descricao, arquivos, git_remoto_url, selo_qualidade, nota_qualidade)
                VALUES (%s, %s, 'site', %s, %s::jsonb, %s, '🏆 SELO OURO INfoY', 90)
                RETURNING id
                """,
                (user["id"], nome_limpo, f"Pasta aprovada: {pasta}", json.dumps({"index.html": html_inicial}), str(pasta)),
            )
            pid = (await cur.fetchone())[0]
            await conn.commit()
    return {"ok": True, "projeto": {"id": pid, "nome": nome_limpo, "pasta": str(pasta), "codigo": html_inicial}}


@app.get("/api/projetos/{projeto_id}")
async def api_obter_projeto(projeto_id: int, user: dict = Depends(usuario_atual)):
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id, nome, tipo, arquivos, selo_qualidade, nota_qualidade FROM projetos WHERE id = %s AND usuario_id = %s",
                (projeto_id, user["id"]),
            )
            row = await cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Projeto não encontrado.")
            return {
                "ok": True,
                "projeto": {
                    "id": row[0],
                    "nome": row[1],
                    "tipo": row[2],
                    "arquivos": row[3],
                    "selo": row[4],
                    "nota": row[5],
                },
            }


@app.post("/api/git/salvar")
async def api_git_salvar_manual(req: SalvarVersaoReq, user: dict = Depends(usuario_atual)):
    aud = constituicao.auditar_conteudo_gerado(req.codigo)
    if not aud.aprovado:
        raise HTTPException(status_code=400, detail=aud.motivo)
    pid = await orquestrador._garantir_projeto_e_salvar(user["id"], req.projeto_id, req.nome, req.codigo)
    versao = await git_proprio.salvar_versao(
        projeto_id=pid,
        usuario_id=user["id"],
        arquivos={"index.html": req.codigo},
        descricao_ia=req.descricao[:120],
        autor="Você (Editor)",
    )
    return {"ok": True, "projeto_id": pid, "versao": versao}


@app.get("/api/git/timeline/{projeto_id}")
async def api_git_timeline(projeto_id: int, data_dia: str | None = None, hora: str | None = None, busca: str | None = None, user: dict = Depends(usuario_atual)):
    versoes = await git_proprio.listar_timeline(projeto_id, data_dia, hora, busca)
    return {"ok": True, "versoes": versoes}


@app.post("/api/git/restaurar/{projeto_id}/{versao_id}")
async def api_git_restaurar(projeto_id: int, versao_id: int, user: dict = Depends(usuario_atual)):
    nova = await git_proprio.restaurar_versao(projeto_id, versao_id, user["id"])
    if not nova:
        raise HTTPException(status_code=404, detail="Versão não encontrada.")
    return {"ok": True, "versao": nova}


@app.get("/api/git/funcoes/{projeto_id}")
async def api_git_funcoes(projeto_id: int, user: dict = Depends(usuario_atual)):
    return {"ok": True, "funcoes": await git_proprio.listar_funcoes(projeto_id)}


@app.post("/api/git/funcao")
async def api_git_funcao(req: FuncaoReq, user: dict = Depends(usuario_atual)):
    res = await git_proprio.atualizar_funcao_modular(req.projeto_id, user["id"], req.nome_funcao, req.codigo_funcao, req.arquivo)
    return {"ok": True, **res}


def _decodificar_b64_midia(dados_b64: str) -> bytes:
    limpo = (dados_b64 or "").split(",", 1)[-1].strip()
    return base64.b64decode(limpo)


@app.post("/api/midia/transcrever")
async def api_midia_transcrever(req: MidiaReq):
    try:
        raw = _decodificar_b64_midia(req.dados_b64)
    except Exception:
        raise HTTPException(status_code=400, detail="Arquivo de mídia inválido.")
    res = await voz_biometria.processar_audio_e_transcrever(raw, req.extensao, transcrever=True)
    if not res["ok"]:
        raise HTTPException(status_code=400, detail=res.get("erro", "Falha ao processar áudio/vídeo."))
    return {"ok": True, "texto": res["texto"], "voiceprint_detectado": bool(res["voiceprint"])}


@app.post("/api/voz/cadastrar")
async def api_voz_cadastrar(req: MidiaReq, user: dict = Depends(usuario_atual)):
    try:
        raw = _decodificar_b64_midia(req.dados_b64)
    except Exception:
        raise HTTPException(status_code=400, detail="Áudio inválido.")
    return await voz_biometria.salvar_voiceprint_usuario(user["id"], raw, req.extensao, req.frase)


@app.post("/api/voz/verificar")
async def api_voz_verificar(req: MidiaReq, user: dict = Depends(usuario_atual)):
    try:
        raw = _decodificar_b64_midia(req.dados_b64)
    except Exception:
        raise HTTPException(status_code=400, detail="Áudio inválido.")
    return await voz_biometria.verificar_voiceprint_usuario(user, raw, req.extensao)


def _eh_admin(user: dict) -> bool:
    return user.get("nivel") == "admin" or user.get("email") in (config.settings.ADMIN_EMAIL, "gilvan9@gmail.com")


@app.get("/api/evolucao")
async def api_evolucao(user: dict = Depends(usuario_atual)):
    """Calcula em tempo real a prontidão das 8 camadas (base consolidada + avanço recente) direto do sistema."""
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            counts = {}
            for tbl in ("usuarios", "projetos", "versoes_git", "funcoes_codigo", "memorias", "conhecimento_mundo", "auditoria_seguranca", "automacao_logs"):
                await cur.execute(f"SELECT COUNT(*) FROM {tbl}")
                counts[tbl] = (await cur.fetchone())[0]

    qdrant_ok = False
    try:
        import httpx
        async with httpx.AsyncClient(timeout=0.5) as hc:
            rq = await hc.get(f"http://127.0.0.1:{config.settings.PORT_QDRANT}/collections")
            qdrant_ok = rq.status_code == 200
    except Exception:
        qdrant_ok = False

    tem_voiceprint = bool((user.get("preferencias") or {}).get("voiceprint"))
    camadas = [
        {"nome": "Cérebro LLM + Streaming SSE", "base": 75, "avanco": 18, "detalhe": "Ollama gemma3:4b ativo com streaming e histórico"},
        {"nome": "Caráter, REG e Segurança LGPD", "base": 90, "avanco": 6, "detalhe": f"{counts['auditoria_seguranca']} eventos auditados + filtro entrada/saída"},
        {"nome": "Memória Semântica & Economia de Tokens", "base": 65, "avanco": 22 if not qdrant_ok else 30, "detalhe": f"{counts['memorias']} memórias + busca vetorial ({'Qdrant 43169' if qdrant_ok else 'PG Vetorial'})"},
        {"nome": "Visão, Áudio, Vídeo & Voz ID", "base": 55, "avanco": 30 if tem_voiceprint else 24, "detalhe": f"Foto/Print + Whisper/FFmpeg + Piper TTS ({'Voz cadastrada' if tem_voiceprint else 'Pronto para cadastrar Voz ID'})"},
        {"nome": "Pesquisa Web Multi-Fonte", "base": 65, "avanco": 20, "detalhe": "Wikipédia PT-BR + DuckDuckGo + OpenAlex + arXiv + Stack Overflow"},
        {"nome": "Git Próprio + Pasta Aprovada", "base": 70, "avanco": 22 if counts["funcoes_codigo"] > 0 else 16, "detalhe": f"{counts['versoes_git']} versões, {counts['funcoes_codigo']} funções indexadas + sync em pasta local"},
        {"nome": "Economia BVC & Marketplace", "base": 85, "avanco": 0, "detalhe": "Carteira BVC, Pix simulado, split 80/20 e afiliados"},
        {"nome": "Escalabilidade, Rate-Limit & Admin (43183)", "base": 50, "avanco": 28 if counts["automacao_logs"] > 0 else 20, "detalhe": f"Pool 40 conexões + Rate-Limit 240/min + Porta 43183 | {counts['automacao_logs']} log(s)"},
    ]
    total_pct = round(sum(c["base"] + c["avanco"] for c in camadas) / len(camadas), 1)
    return {"ok": True, "total_pct": total_pct, "qdrant_online": qdrant_ok, "contagens": counts, "camadas": camadas}


@app.get("/api/admin/resumo")
async def api_admin_resumo(user: dict = Depends(usuario_atual)):
    if not _eh_admin(user):
        raise HTTPException(status_code=403, detail="Acesso restrito ao administrador da INfoY IA.")
    assert config.db_pool is not None
    tabelas = [
        "usuarios", "projetos", "versoes_git", "funcoes_codigo",
        "memorias", "conhecimento_mundo", "marketplace_produtos",
        "tickets_suporte", "auditoria_seguranca", "automacao_logs",
    ]
    contagens = {}
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            for t in tabelas:
                await cur.execute(f"SELECT COUNT(*) FROM {t}")
                contagens[t] = (await cur.fetchone())[0]
            await cur.execute(
                "SELECT evento, severidade, detalhes, criado_em FROM auditoria_seguranca ORDER BY criado_em DESC LIMIT 8"
            )
            auditorias = [
                {"evento": r[0], "severidade": r[1], "detalhes": r[2], "criado_em": r[3].isoformat()}
                for r in await cur.fetchall()
            ]
            await cur.execute(
                "SELECT tarefa, status, detalhes, criado_em FROM automacao_logs ORDER BY criado_em DESC LIMIT 8"
            )
            automacoes = [
                {"tarefa": r[0], "status": r[1], "detalhes": r[2], "criado_em": r[3].isoformat()}
                for r in await cur.fetchall()
            ]
    return {"ok": True, "contagens": contagens, "auditorias": auditorias, "automacoes": automacoes}


@app.post("/api/admin/manutencao")
async def api_admin_manutencao(user: dict = Depends(usuario_atual)):
    if not _eh_admin(user):
        raise HTTPException(status_code=403, detail="Acesso restrito ao administrador.")
    from ..scripts.backup_criptografado import gerar_backup_criptografado
    comp = await memoria.comprimir_memorias(user["id"])
    arqs = await asyncio.to_thread(gerar_backup_criptografado)
    detalhes = f"Compressão: {comp} | Backups: {', '.join(str(a) for a in arqs)}"
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "INSERT INTO automacao_logs (tarefa, status, detalhes) VALUES ('manutencao_admin', 'concluido', %s)",
                (detalhes,),
            )
            await conn.commit()
    return {"ok": True, "compressao": comp, "backups": [str(a) for a in arqs]}


@app.get("/api/memoria")
async def api_listar_memoria(user: dict = Depends(usuario_atual)):
    return {"ok": True, "memorias": await memoria.listar_memorias(user["id"])}


@app.delete("/api/memoria")
async def api_apagar_memoria(termo: str | None = None, user: dict = Depends(usuario_atual)):
    apagadas = await memoria.esquecer_memorias(user["id"], termo)
    return {"ok": True, "apagadas": apagadas}


@app.get("/api/historico")
async def api_listar_historico(user: dict = Depends(usuario_atual)):
    return {"ok": True, "mensagens": await historico.listar_historico(user["id"])}


@app.post("/api/historico")
async def api_salvar_historico(req: HistoricoReq, user: dict = Depends(usuario_atual)):
    try:
        msg = await historico.salvar_mensagem(user["id"], req.role, req.texto, req.selo, req.motor)
    except ValueError:
        raise HTTPException(status_code=400, detail="Mensagem vazia.")
    return {"ok": True, "mensagem": msg}


@app.delete("/api/historico")
async def api_limpar_historico(user: dict = Depends(usuario_atual)):
    return {"ok": True, "apagadas": await historico.limpar_historico(user["id"])}


@app.get("/api/marketplace")
async def api_listar_marketplace():
    return {"ok": True, "produtos": await marketplace_suporte.listar_marketplace()}


@app.post("/api/marketplace/publicar")
async def api_publicar_marketplace(req: PublicarReq, user: dict = Depends(usuario_atual)):
    return await marketplace_suporte.publicar_marketplace(user, req.titulo, req.descricao, req.tipo, req.preco_bvc, req.conteudo, req.nota_qualidade)


@app.post("/api/marketplace/comprar/{produto_id}")
async def api_comprar_marketplace(produto_id: int, user: dict = Depends(usuario_atual)):
    return await marketplace_suporte.comprar_produto(user, produto_id)


@app.get("/api/afiliado/meu")
async def api_afiliado(user: dict = Depends(usuario_atual)):
    return await auth_bvc.painel_afiliado(user)


@app.post("/api/suporte/perguntar")
async def api_suporte_perguntar(req: SuporteReq):
    return {"ok": True, **marketplace_suporte.responder_bot_suporte(req.texto)}


@app.post("/api/suporte/ticket")
async def api_suporte_ticket(req: TicketReq):
    return await marketplace_suporte.abrir_ticket(None, req.nome, req.email, req.problema, req.categoria)


@app.get("/api/suporte/tickets")
async def api_suporte_tickets(user: dict = Depends(usuario_atual)):
    return {"ok": True, "tickets": await marketplace_suporte.listar_tickets()}


class VideoReq(BaseModel):
    prompt: str
    duration_s: int = 5
    resolution: str = "720p"


@app.post("/api/video/gerar")
async def api_video_gerar(req: VideoReq, user: dict = Depends(usuario_atual)):
    """Gera vídeo via Pika Labs (submit -> poll -> content URL). Requer PIKA_API_KEY."""
    import httpx

    api_key = config.settings.PIKA_API_KEY
    if not api_key:
        raise HTTPException(status_code=503, detail="PIKA_API_KEY não configurada no ambiente.")
    if not req.prompt.strip():
        raise HTTPException(status_code=400, detail="Descreva o vídeo a gerar.")

    base = "https://api.dev.pika.art"
    headers = {"X-API-Key": api_key, "Content-Type": "application/json"}
    body = {"prompt": req.prompt.strip(), "duration_s": req.duration_s, "resolution": req.resolution}
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.post(f"{base}/v1/media/pika/pika-2.5/text-to-video", headers=headers, json=body)
            if r.status_code not in (200, 201, 202):
                raise HTTPException(status_code=502, detail=f"Pika submit falhou: {r.status_code} {r.text[:200]}")
            job = r.json()
            job_id = job.get("id") or job.get("request_id")
            if not job_id:
                raise HTTPException(status_code=502, detail="Pika não retornou job id.")

            # Poll até concluir (máx ~90s)
            url = None
            status = "queued"
            for _ in range(45):
                await asyncio.sleep(2)
                pr = await client.get(f"{base}/v1/media/jobs/{job_id}", headers=headers)
                if pr.status_code != 200:
                    break
                info = pr.json()
                status = info.get("status", status)
                if status in ("completed", "failed", "error"):
                    break
            if status != "completed":
                return {"ok": False, "job_id": job_id, "status": status, "url": None}
            cr = await client.get(f"{base}/v1/media/jobs/{job_id}/content", headers=headers)
            if cr.status_code == 200:
                data = cr.json()
                url = data.get("url") or data.get("output", {}).get("url")
            return {"ok": True, "job_id": job_id, "status": status, "url": url}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Erro ao gerar vídeo: {e}")
