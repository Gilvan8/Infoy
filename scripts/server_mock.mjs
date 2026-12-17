// Servidor mock local para testar login e Estúdio sem D1 de produção
// Usa módulos ES (mjs) com import/export
// Roda em: node --experimental-modules scripts/server_mock.mjs
// Ou: npx tsx scripts/server_mock.mjs (se tiver tsx)
// Frontend se conecta em: http://127.0.0.1:43129

import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import { pesquisarWebReal } from '../cloudflare/web_search.js';
import { gerarCodigoOffline } from '../frontend/src/offlineTemplates.js';

const app = express();
const PORT = 43129;

app.use(express.json());
app.use(cookieParser());

// Emulação de KV em memória
const kvCurta = new Map();

// Banco de usuários local (em memória + arquivo JSON com hash de senha PBKDF2)
const usuarios = new Map();
const ARQUIVO_USUARIOS = fileURLToPath(new URL('./mock_usuarios.json', import.meta.url));

// Projetos locais (em memória + arquivo JSON)
const projetos = [];
const ARQUIVO_PROJETOS = fileURLToPath(new URL('./mock_projetos.json', import.meta.url));

// Coleções locais (em memória) para Git, memória, suporte, BVC, marketplace e admin
const versoesGit = [];
const funcoesCodigo = [];
const memorias = [];
const transacoesBvc = [];
const afiliadosComissoes = [];
const produtosMarketplace = [];
const tickets = [];
const auditorias = [];
const automacoes = [];
const usoDiario = new Map();
let ultimoId = Date.now();

function novoId() {
  ultimoId += 1;
  return ultimoId;
}

function agoraIso() {
  return new Date().toISOString();
}

function aleatorioHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

function salvarProjetos() {
  try {
    fs.writeFileSync(ARQUIVO_PROJETOS, JSON.stringify(projetos, null, 2));
  } catch (err) {
    console.error('⚠️ Não foi possível salvar projetos do mock:', err.message);
  }
}

function carregarProjetos() {
  try {
    if (!fs.existsSync(ARQUIVO_PROJETOS)) return;
    const lista = JSON.parse(fs.readFileSync(ARQUIVO_PROJETOS, 'utf8'));
    if (Array.isArray(lista)) projetos.push(...lista);
  } catch (err) {
    console.error('⚠️ Não foi possível carregar projetos do mock:', err.message);
  }
}

function usuarioDoToken(req) {
  const token = req.cookies?.infoy_token;
  if (!token) return null;
  try {
    const partes = token.split('.');
    if (partes.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
    return Array.from(usuarios.values()).find((u) => String(u.id) === String(payload.sub)) || null;
  } catch {
    return null;
  }
}

function exigirUsuarioMock(req, res) {
  const user = usuarioDoToken(req);
  if (!user) {
    res.status(401).json({ ok: false, erro: 'Faça login para continuar.' });
    return null;
  }
  return user;
}

function ehAdminMock(user) {
  return Boolean(user && (user.nivel === 'admin' || String(user.email || '').toLowerCase() === 'gilvan9@gmail.com'));
}

function projetoDoUsuario(user, projetoId) {
  return projetos.find((p) => p.id === Number(projetoId) && p.usuario_id === user.id) || null;
}

function salvarVersaoMock({ projetoId, usuarioId, arquivos, descricao, autor, tipo }) {
  const existentes = versoesGit.filter((v) => v.projeto_id === Number(projetoId));
  const numero = existentes.reduce((maior, v) => Math.max(maior, v.numero_versao), 0) + 1;
  const agora = new Date();
  const versao = {
    id: novoId(),
    projeto_id: Number(projetoId),
    usuario_id: usuarioId,
    numero_versao: numero,
    autor: autor || 'INfoY IA',
    descricao_ia: String(descricao || '').slice(0, 120),
    tipo: tipo || 'codigo',
    hash_versao: crypto.createHash('sha256').update(JSON.stringify(arquivos || {})).digest('hex').slice(0, 12),
    data_dia: agora.toISOString().slice(0, 10),
    hora_texto: agora.toTimeString().slice(0, 8),
    arquivos: arquivos || {},
    criado_em: agora.toISOString(),
  };
  versoesGit.unshift(versao);
  return versao;
}

function salvarProjeto(usuarioId, nome, codigo, projetoIdExistente) {
  const agora = new Date().toISOString();
  let projeto = projetoIdExistente ? projetos.find((p) => p.id === Number(projetoIdExistente)) : null;
  if (projeto) {
    if (nome) projeto.nome = String(nome).slice(0, 80);
    if (codigo !== undefined) projeto.codigo = codigo;
    projeto.atualizado_em = agora;
  } else {
    projeto = {
      id: Date.now(),
      usuario_id: usuarioId,
      nome: String(nome || 'Projeto').slice(0, 80),
      pasta: '',
      codigo: codigo || '',
      criado_em: agora,
      atualizado_em: agora,
    };
    projetos.unshift(projeto);
  }
  salvarProjetos();
  return projeto;
}

function salvarUsuarios() {
  try {
    fs.writeFileSync(ARQUIVO_USUARIOS, JSON.stringify(Array.from(usuarios.values()), null, 2));
  } catch (err) {
    console.error('⚠️ Não foi possível salvar usuários do mock:', err.message);
  }
}

function carregarUsuarios() {
  try {
    if (!fs.existsSync(ARQUIVO_USUARIOS)) return;
    const lista = JSON.parse(fs.readFileSync(ARQUIVO_USUARIOS, 'utf8'));
    if (!Array.isArray(lista)) return;
    for (const u of lista) {
      if (u?.email && u?.senha_hash) usuarios.set(String(u.email).toLowerCase(), u);
    }
  } catch (err) {
    console.error('⚠️ Não foi possível carregar usuários do mock:', err.message);
  }
}

// Segredo JWT para signing de tokens (igual ao Worker)
const JWT_SECRET = 'teste-secret-infoy-2026';

// Hash de senha PBKDF2 (matching the Worker's gerarHashSenha pattern)
function hashSenha(senha) {
  const salt = crypto.randomBytes(16);
  const chave = crypto.pbkdf2Sync(senha, salt, 100000, 32, 'sha256');
  // Formato: pbkdf2$100000$base64(salt)$base64(chave)
  return `pbkdf2$100000$${salt.toString('base64')}$${chave.toString('base64')}`;
}

// Verificar senha (matching the Worker's conferirSenha pattern)
function verificarSenha(senha, hashArmazenada) {
  try {
    const partes = String(hashArmazenada).split('$');
    if (partes.length !== 4 || partes[0] !== 'pbkdf2') return false;
    const iteracoes = Number(partes[1]) || 100000;
    const salt = Buffer.from(partes[2], 'base64');
    const esperado = Buffer.from(partes[3], 'base64');
    const chave = crypto.pbkdf2Sync(senha, salt, iteracoes, esperado.length, 'sha256');
    if (chave.length !== esperado.length) return false;
    let dif = 0;
    for (let i = 0; i < esperado.length; i++) dif |= chave[i] ^ esperado[i];
    return dif === 0;
  } catch { return false; }
}

// Criar token cookie (mesmo formato do Worker: JWT com HMAC)
function criarTokenCookie(usuario) {
  const agora = Math.floor(Date.now() / 1000);
  const expire = agora + 60 * 60 * 24 * 7; // 7 dias
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payloadB64 = Buffer.from(JSON.stringify({ sub: String(usuario.id), iat: agora, exp: expire })).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const assinaturaB64 = crypto.createHmac('sha256', JWT_SECRET)
    .update(`${headerB64}.${payloadB64}`).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${headerB64}.${payloadB64}.${assinaturaB64}`;
}

// Usuário de teste pre-definido (email: gilvan9@gmail.com, senha: 123456)
const usuarioTeste = {
  id: 1,
  nome: 'Gilvan',
  email: 'gilvan9@gmail.com',
  senha_hash: hashSenha('123456'),
  carteira: '0xBVC' + crypto.randomBytes(16).toString('hex'),
  saldo_bvc: 100000,
  codigo_afiliado: 'INFOY0001',
  nivel: 'usuario',
  profissao_ativa: 'geral'
};

// Carregar dados salvos e garantir o usuário de teste
carregarUsuarios();
carregarProjetos();
if (!usuarios.has(usuarioTeste.email)) {
  usuarios.set(usuarioTeste.email, usuarioTeste);
  salvarUsuarios();
}
kvCurta.set('curta:1', JSON.stringify({ total: 5, data: 'ok' }));

// Dados iniciais para o site local não abrir telas vazias
produtosMarketplace.push({
  id: novoId(),
  criador_id: 1,
  titulo: 'Calculadora Financeira INfoY',
  descricao: 'Calculadora de juros e parcelas pronta para usar.',
  tipo: 'site',
  preco_bvc: 25,
  nota_qualidade: 92,
  conteudo: { html: '<h1>Calculadora Financeira INfoY</h1>' },
  hash_blockchain: '0x' + aleatorioHex(12),
  vendas: 3,
  avaliacao: 4.9,
  criado_em: agoraIso(),
});
memorias.push({
  id: novoId(),
  usuario_id: 1,
  camada: 'curta',
  conteudo: 'Memória inicial do ambiente mock local.',
  criado_em: agoraIso(),
});
auditorias.push({
  id: novoId(),
  evento: 'constituicao',
  severidade: 'info',
  detalhes: 'Escudo Constitucional ativo no mock local.',
  criado_em: agoraIso(),
});

// Rotas

// POST /api/login - login de usuário (define cookie httpOnly infoy_token)
app.post('/api/login', (req, res) => {
  const { identificador, senha } = req.body;
  if (!identificador || !senha) {
    return res.status(401).json({ ok: false, erro: 'E-mail/celular ou senha inválidos.' });
  }

  const ident = String(identificador).toLowerCase();
  const usuario = usuarios.get(ident) || usuarios.get(identificador);

  if (!usuario || !verificarSenha(senha, usuario.senha_hash)) {
    return res.status(401).json({ ok: false, erro: 'E-mail/celular ou senha inválidos.' });
  }

  // Remover senha do objeto de resposta
  const { senha_hash, ...usuarioSemSenha } = usuario;
  const token = criarTokenCookie(usuarioSemSenha);

  // Definir cookie httpOnly (matching Worker: HttpOnly; Secure; SameSite=Lax; Path=/)
  // secure: false para HTTP local; em produção usar true com HTTPS
  res.cookie('infoy_token', token, {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/'
  });

  return res.json({ ok: true, usuario: usuarioSemSenha });
});

// POST /api/cadastrar - cadastrar novo usuário
app.post('/api/cadastrar', (req, res) => {
  const { nome, email, senha, celular, ref } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({ ok: false, erro: 'Informe nome, e-mail e senha.' });
  }

  const emailLower = String(email).toLowerCase();

  // Verificar se usuário já existe
  if (usuarios.has(emailLower)) {
    return res.status(400).json({ ok: false, erro: 'Este e-mail já está cadastrado.' });
  }

  // Gerar dados do usuário (matching Worker logic)
  const base = String(nome).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'INFOY';
  const carteira = '0xBVC' + crypto.randomBytes(16).toString('hex');
  let codigo = `${base}${1000 + Math.floor(Math.random() * 9000)}`;
  // Verificar código único
  for (let i = 0; i < 6; i++) {
    const usado = Array.from(usuarios.values()).some(u => u.codigo_afiliado === codigo);
    if (!usado) break;
    codigo = `${base}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  let indicador = null;
  if (ref) {
    const refUser = Array.from(usuarios.values()).find(u => u.codigo_afiliado === String(ref).toUpperCase());
    if (refUser && refUser.carteira !== carteira) indicador = refUser.carteira;
  }

  const senhaHash = hashSenha(senha);
  const novoUsuario = {
    id: Date.now(),
    nome,
    email: emailLower,
    senha_hash: senhaHash,
    carteira,
    saldo_bvc: 100,
    codigo_afiliado: codigo,
    indicado_por: indicador,
    nivel: 'usuario',
    profissao_ativa: 'geral'
  };

  usuarios.set(emailLower, novoUsuario);
  salvarUsuarios();

  // Bonus de cadastro e comissões (simplificado - matching Worker)
  const token = criarTokenCookie(novoUsuario);

  res.cookie('infoy_token', token, {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/'
  });

  const { senha_hash, ...usuarioSemSenha } = novoUsuario;
  return res.json({ ok: true, usuario: usuarioSemSenha });
});

// GET /auth/logout e POST /api/logout - logout (limpa cookie)
function logoutMock(req, res) {
  res.cookie('infoy_token', '', {
    httpOnly: true,
    maxAge: 0,
    sameSite: 'lax',
    path: '/'
  });
  return res.json({ ok: true });
}
app.get('/auth/logout', logoutMock);
app.post('/api/logout', logoutMock);

// GET /auth/me - obter perfil do usuário (requer cookie infoy_token)
app.get('/auth/me', (req, res) => {
  const token = req.cookies?.infoy_token;
  if (!token) {
    return res.status(401).json({ ok: false, erro: 'Faça login para continuar.' });
  }

  // Decodificar token (verificar HMAC assinatura)
  const partes = token.split('.');
  if (partes.length !== 3) {
    return res.status(401).json({ ok: false, erro: 'Token inválido.' });
  }

  try {
    // Verificar assinatura
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET)
      .update(`${partes[0]}.${partes[1]}`).digest('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const obtidaSig = partes[2];
    if (expectedSig !== obtidaSig) {
      return res.status(401).json({ ok: false, erro: 'Token inválido.' });
    }

    // Decodificar payload
    const payloadStr = Buffer.from(partes[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadStr);
    const userId = payload.sub;

    // Buscar usuário no "banco"
    const usuario = Array.from(usuarios.values()).find(u => u.id === Number(userId));
    if (!usuario) {
      return res.status(401).json({ ok: false, erro: 'Usuário não encontrado.' });
    }

    const { senha_hash, ...usuarioSemSenha } = usuario;
    return res.json({ ok: true, usuario: usuarioSemSenha });
  } catch (e) {
    return res.status(401).json({ ok: false, erro: 'Token inválido.' });
  }
});

// POST /auth/login - login de usuário (define cookie httpOnly infoy_token)
// Rota adicional para compatibilidade com proxy Vite /auth
app.post('/auth/login', (req, res) => {
  // Encaminha para a rota principal /api/login
  const { identificador, senha } = req.body;
  if (!identificador || !senha) {
    return res.status(401).json({ ok: false, erro: 'E-mail/celular ou senha inválidos.' });
  }

  const ident = String(identificador).toLowerCase();
  const usuario = usuarios.get(ident) || usuarios.get(identificador);

  if (!usuario || !verificarSenha(senha, usuario.senha_hash)) {
    return res.status(401).json({ ok: false, erro: 'E-mail/celular ou senha inválidos.' });
  }

  // Remover senha do objeto de resposta
  const { senha_hash, ...usuarioSemSenha } = usuario;
  const token = criarTokenCookie(usuarioSemSenha);

  // Definir cookie httpOnly (matching Worker: HttpOnly; Secure; SameSite=Lax; Path=/)
  // secure: false para HTTP local; em produção usar true com HTTPS
  res.cookie('infoy_token', token, {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/'
  });

  return res.json({ ok: true, usuario: usuarioSemSenha });
});

// POST /auth/cadastrar - cadastrar novo usuário
// Rota adicional para compatibilidade com proxy Vite /auth
app.post('/auth/cadastrar', (req, res) => {
  const { nome, email, senha, celular, ref } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({ ok: false, erro: 'Informe nome, e-mail e senha.' });
  }

  const emailLower = String(email).toLowerCase();

  // Verificar se usuário já existe
  if (usuarios.has(emailLower)) {
    return res.status(400).json({ ok: false, erro: 'Este e-mail já está cadastrado.' });
  }

  // Gerar dados do usuário (matching Worker logic)
  const base = String(nome).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'INFOY';
  const carteira = '0xBVC' + crypto.randomBytes(16).toString('hex');
  let codigo = `${base}${1000 + Math.floor(Math.random() * 9000)}`;
  // Verificar código único
  for (let i = 0; i < 6; i++) {
    const usado = Array.from(usuarios.values()).some(u => u.codigo_afiliado === codigo);
    if (!usado) break;
    codigo = `${base}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  let indicador = null;
  if (ref) {
    const refUser = Array.from(usuarios.values()).find(u => u.codigo_afiliado === String(ref).toUpperCase());
    if (refUser && refUser.carteira !== carteira) indicador = refUser.carteira;
  }

  const senhaHash = hashSenha(senha);
  const novoUsuario = {
    id: Date.now(),
    nome,
    email: emailLower,
    senha_hash: senhaHash,
    carteira,
    saldo_bvc: 100,
    codigo_afiliado: codigo,
    indicado_por: indicador,
    nivel: 'usuario',
    profissao_ativa: 'geral'
  };

  usuarios.set(emailLower, novoUsuario);
  salvarUsuarios();

  // Bonus de cadastro e comissões (simplificado - matching Worker)
  const token = criarTokenCookie(novoUsuario);

  res.cookie('infoy_token', token, {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/'
  });

  const { senha_hash, ...usuarioSemSenha } = novoUsuario;
  return res.json({ ok: true, usuario: usuarioSemSenha });
});

// GET /health - health check (matching produção)
app.get('/health', (req, res) => {
  return res.json({ ok: true, sistema: 'INfoY IA Edge (Cloudflare Workers)', env: 'local-mock', d1: true });
});

// GET /reg - regulamento/Áreas (dados simulados)
app.get('/reg', (req, res) => {
  const reg = {
    especialidades: [
      { id: 1, area: 'Design', profissoes: ['Designer', 'Artista'] },
      { id: 2, area: 'Tecnologia', profissoes: ['Desenvolvedor', 'Programador'] },
      { id: 3, area: 'Marketing', profissoes: ['Marketing', 'Vendas'] }
    ]
  };
  return res.json({ ok: true, ...reg });
});

// POST /api/assistente/preferencia - salvar preferência
app.post('/api/assistente/preferencia', (req, res) => {
  const user = usuarioDoToken(req);
  const prefs = {
    ...(user?.preferencias || {}),
    assistente_nome: String(req.body.assistente_nome || 'INfoY IA').slice(0, 40),
    modo_llm: String(req.body.modo_llm || 'ollama').slice(0, 20),
  };
  if (user) {
    user.preferencias = prefs;
    salvarUsuarios();
  }
  return res.json({ ok: true, preferencias: prefs });
});

// GET /api/evolucao - prontidão das 8 camadas (mesmo formato do Worker)
app.get('/api/evolucao', (req, res) => {
  const camadas = [
    { nome: 'Cérebro LLM + Streaming SSE', base: 75, avanco: 18, detalhe: 'Workers AI (Qwen Coder + Llama) ativo com streaming SSE' },
    { nome: 'Caráter, REG e Segurança LGPD', base: 90, avanco: 6, detalhe: '0 eventos auditados + filtro entrada/saída' },
    { nome: 'Memória Semântica & Economia de Tokens', base: 65, avanco: 22, detalhe: '0 memórias + KV de memória curta' },
    { nome: 'Visão, Áudio, Vídeo & Voz ID', base: 55, avanco: 20, detalhe: 'Whisper Edge + voz do navegador; Voz ID no backend local' },
    { nome: 'Pesquisa Web Multi-Fonte', base: 65, avanco: 10, detalhe: 'Wikipédia + DuckDuckGo + OpenAlex + arXiv + Stack Overflow' },
    { nome: 'Git Próprio + Pasta Aprovada', base: 70, avanco: 22, detalhe: '0 versões, 0 funções indexadas no D1' },
    { nome: 'Economia BVC & Marketplace', base: 85, avanco: 0, detalhe: 'Carteira BVC, Pix simulado, split 80/20 e afiliados' },
    { nome: 'Escalabilidade, Rate-Limit & Admin', base: 50, avanco: 28, detalhe: 'Edge Cloudflare + D1 | 0 log(s) de automação' },
  ];
  const total = Math.round((camadas.reduce((s, c) => s + c.base + c.avanco, 0) / camadas.length) * 10) / 10;
  return res.json({ ok: true, total_pct: total, qdrant_online: false, camadas });
});

// GET /api/projetos - listar projetos do usuário logado
app.get('/api/projetos', (req, res) => {
  const user = usuarioDoToken(req);
  const lista = user
    ? projetos
        .filter((p) => p.usuario_id === user.id)
        .map(({ id, nome, pasta, criado_em, atualizado_em }) => ({ id, nome, pasta, criado_em, atualizado_em }))
    : [];
  return res.json({ ok: true, projetos: lista });
});

// GET /api/projetos/:id - carregar um projeto do usuário logado
app.get('/api/projetos/:id', (req, res) => {
  const user = usuarioDoToken(req);
  const projeto = user ? projetos.find((p) => p.id === Number(req.params.id) && p.usuario_id === user.id) : null;
  if (!projeto) return res.status(404).json({ ok: false, erro: 'Projeto não encontrado.' });
  return res.json({
    ok: true,
    projeto: { ...projeto, arquivos: { 'index.html': projeto.codigo || '' } },
  });
});

// POST /api/projetos/iniciar - iniciar novo projeto
app.post('/api/projetos/iniciar', (req, res) => {
  const { nome, pasta_destino } = req.body;
  const user = usuarioDoToken(req);
  const titulo = String(nome || 'Novo Projeto').slice(0, 80);
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${titulo}</title></head><body style="font-family:system-ui,sans-serif;background:#090910;color:#fff;padding:32px"><h1>${titulo}</h1><p>Projeto iniciado na INfoY IA.</p></body></html>`;
  const projeto = salvarProjeto(user?.id || 0, titulo, html);
  projeto.pasta = pasta_destino || `Documentos\\INfoY_Projetos\\${titulo.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  salvarProjetos();

  return res.json({ ok: true, projeto: { id: projeto.id, nome: projeto.nome, pasta: projeto.pasta, codigo: projeto.codigo } });
});

// POST /api/criar - criar projeto via IA (gera código HTML baseado no pedido)
app.post('/api/criar', (req, res) => {
  const { pedido } = req.body;
  if (!pedido) {
    return res.status(400).json({ ok: false, erro: 'Descreva o que você quer criar.' });
  }

  const user = usuarioDoToken(req);
  let codigoHtml;
  const upper = String(pedido).toUpperCase();

  if (/VENDAS|LANDING/.test(upper)) {
    codigoHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Landing Page Vendas</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}h1{font-size:28px;margin-bottom:20px} .beneficio{margin:20px 0;padding:10px;background:#1a1a2e;border-radius:8px} .cta{display:inline-block;padding:12px 24px;background:#ff6b35;color:#fff;text-decoration:none;margin-top:20px;border-radius:4px}</style></head><body><h1>Solução de Vendas</h1><p>Benefício principal: Sua oferta aqui.</p><div class="benefício">Prova social: Depoimentos aqui.</div><a href="https://wa.me" class="cta">Comprar no WhatsApp</a></body></html>`;
  } else if (/PORTFOLIO|PORTFOLIO/.test(upper)) {
    codigoHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Portfólio</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}.projeto{margin:20px 0;padding:15px;background:#1a1a2e;border-radius:8px}h2{font-size:20px;margin-bottom:10px}</style></head><body><h1>Portfólio de Gilvan</h1><div class="projeto"><h2>Projeto 1</h2><p>Descrição do projeto.</p></div><div class="projeto"><h2>Projeto 2</h2><p>Outra descrição.</p></div></body></html>`;
  } else if (/Jogo|GAME|JOGOS/.test(upper)) {
    codigoHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Jogo HTML</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:20px;background:#090910;color:#fff#canvas{display:block;margin:0 auto;padding:20px;background:#1a1a2e;border-radius:4px}</style></head><body><h1>Jogo de Nave</h1><canvas id="gameCanvas" width="400" height="300"></canvas><script>const canvas = document.getElementById('gameCanvas'); const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ff6b35'; ctx.fillRect(0,0,50,50);</script></body></html>`;
  } else if (/FORMULÁRIO|FORMULARIO|FORMULARIO/.test(upper)) {
    codigoHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Formulário</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}.form-group{margin:15px 0}.form-group label{display:block;margin-bottom:5px}.form-group input,.form-group textarea{width:100%;padding:8px;border:none;border-radius:4px}.btn{padding:10px 20px;background:#ff6b35;color:#fff;border:none;border-radius:4px;cursor:pointer}</style></head><body><h1>Formulário de Contato</h1><div class="form-group"><label>Nome</label><input type="text" required></div><div class="form-group"><label>E-mail</label><input type="email" required></div><div class="form-group"><label>Mensagem</label><textarea rows="3" required></div><button class="btn">Enviar</button></body></html>`;
  } else if (/ESTUDO|ESTUDO/.test(upper)) {
    codigoHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Estudo</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}.topico{margin:20px 0;padding:10px;background:#1a1a2e;border-radius:8px}.exercicio{margin:20px 0;padding:15px;background:#2a2a3e;border-radius:8px}</style></head><body><h1>Estudo de Tópicos</h1><div class="topico"><h2>Tópico 1</h2><p>Conteúdo do tópico.</p></div><div class="exercicio"><h2>Exercício 1</h2><p>Enunciado do exercício.</p></div></body></html>`;
  } else {
    codigoHtml = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>INfoY IA - Criação</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}h1{font-size:24px}</style></head><body><h1>Sua criação será gerada aqui</h1><p>Pedido: ${String(pedido).slice(0, 50)}</p></body></html>`;
  }

  const projeto = salvarProjeto(user?.id || 0, String(pedido).slice(0, 80), codigoHtml);
  const versao = salvarVersaoMock({
    projetoId: projeto.id,
    usuarioId: user?.id || 0,
    arquivos: { 'index.html': codigoHtml },
    descricao: `Criação: ${String(pedido).slice(0, 90)}`,
    autor: 'INfoY IA',
    tipo: 'criacao',
  });
  return res.json({ ok: true, resposta: `Pedido recebido: ${pedido}`, codigo: codigoHtml, projeto_id: projeto.id, versao });
});

// POST /api/git/salvar - salvar código manual no projeto
app.post('/api/git/salvar', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const { projeto_id, nome, codigo, descricao } = req.body;
  if (!String(codigo || '').trim()) {
    return res.status(400).json({ ok: false, erro: 'Nada para salvar: o código está vazio.' });
  }
  let existente = null;
  if (projeto_id) {
    existente = projetoDoUsuario(user, projeto_id);
    if (!existente) return res.status(404).json({ ok: false, erro: 'Projeto não encontrado.' });
  }
  const projeto = salvarProjeto(user.id, nome || existente?.nome || 'Projeto Estúdio INfoY', codigo || '', existente?.id);
  const versao = salvarVersaoMock({
    projetoId: projeto.id,
    usuarioId: user.id,
    arquivos: { 'index.html': codigo || '' },
    descricao: descricao || 'Edição manual salva pelo Estúdio',
    autor: 'Você (Editor)',
    tipo: 'codigo',
  });
  return res.json({ ok: true, projeto_id: projeto.id, versao });
});

// POST /api/criar/stream - stream SSE (matching Worker SSE format)
app.post('/api/criar/stream', async (req, res) => {
  const user = usuarioDoToken(req);
  const pedido = String(req.body.pedido || 'sem pedido');
  const projetoId = req.body.projeto_id ? Number(req.body.projeto_id) : null;
  const querPesquisa = /pesquis|quem [eé]|o que [eé]|fonte|not[ií]cia/i.test(pedido);
  const querCodigo = /jogo|game|site|p[áa]gina|landing|formul|portf|app|calculadora|quiz|clone|html|programa|sistema|painel|dashboard|loja/i.test(pedido);
  const fontes = querPesquisa ? await pesquisarWebReal(pedido) : [];
  const texto = fontes.length
    ? `🔍 Fontes encontradas para "${pedido}":\n` + fontes.map((f) => `- ${f.titulo}: ${f.resumo} (${f.url})`).join('\n')
    : querCodigo
      ? `💻 [Modo local] Criei uma prévia de "${pedido}" no Preview.`
      : `Pedido recebido: ${pedido}`;
  const codigoFinal = querCodigo || !querPesquisa ? gerarCodigoOffline(pedido) : null;
  const projeto = codigoFinal ? salvarProjeto(user?.id || 0, pedido.slice(0, 80), codigoFinal, projetoId) : null;
  if (projeto && codigoFinal) {
    salvarVersaoMock({
      projetoId: projeto.id,
      usuarioId: user?.id || 0,
      arquivos: { 'index.html': codigoFinal },
      descricao: `Criação no chat: ${pedido.slice(0, 90)}`,
      autor: 'INfoY IA',
      tipo: 'criacao',
    });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  const enviar = (evento) => res.write(`data: ${JSON.stringify(evento)}\n\n`);

  enviar({ tipo: 'status', mensagem: '🛡️ Validando Constituição INfoY IA...' });
  enviar({ tipo: 'status', mensagem: `🧠 Cérebros ativos: ${querPesquisa ? 'pesquisador, ' : ''}${querCodigo ? 'coder, ' : ''}seguranca` });
  if (fontes.length) enviar({ tipo: 'status', mensagem: `🔍 ${fontes.length} fonte(s) real(is) consultada(s) na web...` });

  setTimeout(() => {
    enviar({ tipo: 'token', texto, motor_usado: 'fallback-edge' });
    setTimeout(() => {
      enviar({
        tipo: 'fim',
        resposta: texto,
        selo: codigoFinal ? '🏆 SELO OURO INfoY' : '✅ SELO PRATA INfoY',
        motor_usado: 'fallback-edge',
        codigo: codigoFinal,
        fontes_web: fontes,
        projeto_id: projeto?.id || null,
        tokens_usados: Math.max(1, Math.ceil((pedido.length + texto.length) / 4)),
        saldo_bvc: user?.saldo_bvc ?? 100,
      });
      res.end();
    }, 400);
  }, 600);
});

// ------------------------- Uso anônimo e mídia -------------------------
const USO_CAMINHOS_OK = new Set(['/', 'login', 'estudio', 'evolucao', 'git', 'loja', 'docs', 'suporte']);

app.post('/api/uso/registrar', (req, res) => {
  let caminho = String(req.body?.caminho || '/').trim().toLowerCase().replace(/^\//, '').slice(0, 40);
  if (caminho === '') caminho = '/';
  if (!USO_CAMINHOS_OK.has(caminho)) caminho = 'outra';
  const data = new Date().toISOString().slice(0, 10);
  const atual = usoDiario.get(data) || { total: 0, caminhos: {}, origens: {} };
  atual.total += 1;
  atual.caminhos[caminho] = (atual.caminhos[caminho] || 0) + 1;
  try {
    const ref = req.headers.referer;
    if (ref) {
      const host = new URL(ref).hostname.toLowerCase();
      if (/^[a-z0-9.-]{1,80}$/.test(host)) atual.origens[host] = (atual.origens[host] || 0) + 1;
    }
  } catch {}
  usoDiario.set(data, atual);
  return res.json({ ok: true });
});

function lerUsoMock(dias = 7) {
  const lista = [];
  for (let i = 0; i < dias; i++) {
    const data = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const d = usoDiario.get(data) || { total: 0, caminhos: {}, origens: {} };
    lista.push({ data, total: d.total, caminhos: d.caminhos, origens: d.origens });
  }
  return lista;
}

app.post('/api/assistente/falar', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  return res.status(204).end();
});

app.post('/api/midia/transcrever', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  if (!req.body?.dados_b64) return res.status(400).json({ ok: false, erro: 'Áudio inválido.' });
  return res.json({
    ok: true,
    texto: '🎧 [Mock local] Áudio recebido. Digite sua pergunta para continuar.',
    voiceprint_detectado: false,
  });
});

app.post('/api/voz/cadastrar', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  return res.json({ ok: true, mensagem: '🔒 Voz ID cadastrada no mock local.' });
});

app.post('/api/voz/verificar', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  return res.json({ ok: true, saudacao: '🔐 Voz reconhecida no mock local.' });
});

// --------------------------- BVC e afiliados -----------------------------
app.get('/api/bvc/extrato', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const extrato = transacoesBvc
    .filter((t) => t.usuario_id === user.id)
    .sort((a, b) => b.id - a.id)
    .slice(0, 30);
  return res.json({ ok: true, saldo_bvc: Number(user.saldo_bvc || 0), extrato });
});

app.post('/api/bvc/pix-simular', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const pacote = String(req.query.pacote || 'popular');
  const pacotes = { basico: [100, 10], popular: [550, 40], pro: [1500, 100] };
  const [bvcQtd, reais] = pacotes[pacote] || pacotes.popular;
  const txHash = '0xPIX' + aleatorioHex(12);
  user.saldo_bvc = Number(user.saldo_bvc || 0) + bvcQtd;
  transacoesBvc.push({
    id: novoId(),
    usuario_id: user.id,
    tipo: 'pix',
    valor_bvc: bvcQtd,
    descricao: `Recarga Pix ${pacote} (R$ ${reais.toFixed(2)})`,
    tx_hash: txHash,
    criado_em: agoraIso(),
  });

  const padrinho = user.indicado_por
    ? Array.from(usuarios.values()).find((u) => u.carteira === user.indicado_por)
    : null;
  if (padrinho) {
    const comissao1 = Math.round(bvcQtd * 10) / 100;
    padrinho.saldo_bvc = Number(padrinho.saldo_bvc || 0) + comissao1;
    transacoesBvc.push({ id: novoId(), usuario_id: padrinho.id, tipo: 'comissao_pix', valor_bvc: comissao1, descricao: `Comissão 10% Pix de ${user.nome}`, tx_hash: txHash, criado_em: agoraIso() });
    afiliadosComissoes.push({ id: novoId(), carteira_ganha: padrinho.carteira, carteira_origem: user.carteira, tipo: 'compra_pix', bvc: comissao1, nivel: 1, descricao: `Comissão 10% Pix de ${user.nome}`, criado_em: agoraIso() });
  }
  salvarUsuarios();
  return res.json({ ok: true, bvc_creditado: bvcQtd, reais, novo_saldo: user.saldo_bvc, tx_hash: txHash });
});

app.get('/api/afiliado/meu', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const indicados = Array.from(usuarios.values()).filter((u) => u.indicado_por === user.carteira).length;
  const minhas = afiliadosComissoes.filter((c) => c.carteira_ganha === user.carteira);
  const ranking = Array.from(usuarios.values())
    .map((u) => {
      const coms = afiliadosComissoes.filter((c) => c.carteira_ganha === u.carteira);
      return { nome: u.nome, codigo: u.codigo_afiliado, comissoes: coms.length, bvc: coms.reduce((s, c) => s + Number(c.bvc || 0), 0) };
    })
    .filter((r) => r.comissoes > 0)
    .sort((a, b) => b.bvc - a.bvc)
    .slice(0, 10);
  return res.json({
    ok: true,
    codigo: user.codigo_afiliado,
    link: `https://bitverso.pro/?ref=${user.codigo_afiliado}`,
    total_indicados: indicados,
    total_ganho_bvc: minhas.reduce((s, c) => s + Number(c.bvc || 0), 0),
    ranking,
  });
});

// ----------------------------- Marketplace -------------------------------
app.get('/api/marketplace', (req, res) => {
  const produtos = produtosMarketplace
    .slice()
    .sort((a, b) => (b.vendas || 0) - (a.vendas || 0))
    .map((p) => {
      const criador = Array.from(usuarios.values()).find((u) => u.id === p.criador_id);
      return {
        id: p.id,
        titulo: p.titulo,
        descricao: p.descricao,
        tipo: p.tipo,
        preco_bvc: p.preco_bvc,
        nota_qualidade: p.nota_qualidade,
        vendas: p.vendas || 0,
        avaliacao: p.avaliacao || 0,
        hash_blockchain: p.hash_blockchain,
        criador: criador?.nome || 'INfoY IA',
      };
    });
  return res.json({ ok: true, produtos });
});

app.post('/api/marketplace/publicar', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const titulo = String(req.body?.titulo || '').trim();
  const descricao = String(req.body?.descricao || '').trim();
  const preco = Number(req.body?.preco_bvc || 10);
  const nota = Number(req.body?.nota_qualidade || 90);
  if (!titulo || !descricao) return res.status(400).json({ ok: false, erro: 'Informe título e descrição do produto.' });
  if (!(preco > 0)) return res.status(400).json({ ok: false, erro: 'Preço inválido.' });
  if (nota < 60) return res.status(400).json({ ok: false, erro: 'Produto reprovado no Selo INfoY (mínimo 60 pontos).' });
  const hash = '0x' + crypto.createHash('sha256').update(`${user.carteira}:${titulo}`).digest('hex').slice(0, 24);
  const agora = agoraIso();
  const produto = {
    id: novoId(),
    criador_id: user.id,
    titulo: titulo.slice(0, 120),
    descricao: descricao.slice(0, 1000),
    tipo: String(req.body?.tipo || 'site').slice(0, 30),
    preco_bvc: preco,
    nota_qualidade: nota,
    conteudo: req.body?.conteudo || {},
    hash_blockchain: hash,
    vendas: 0,
    avaliacao: 0,
    criado_em: agora,
  };
  produtosMarketplace.push(produto);
  return res.json({ ok: true, produto: { id: produto.id, titulo: produto.titulo, preco_bvc: preco, hash_blockchain: hash, criado_em: agora } });
});

app.post('/api/marketplace/comprar/:id', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const produto = produtosMarketplace.find((p) => p.id === Number(req.params.id));
  if (!produto) return res.status(404).json({ ok: false, erro: 'Produto não encontrado.' });
  const preco = Number(produto.preco_bvc);
  const saldo = Number(user.saldo_bvc || 0);
  if (saldo < preco) return res.status(400).json({ ok: false, erro: `Saldo insuficiente (${saldo} BVC). Necessário: ${preco} BVC.` });
  const parcela = Math.round(preco * 0.8 * 10000) / 10000;
  const txHash = '0x' + aleatorioHex(14);
  const criador = Array.from(usuarios.values()).find((u) => u.id === produto.criador_id);
  user.saldo_bvc = saldo - preco;
  if (criador) criador.saldo_bvc = Number(criador.saldo_bvc || 0) + parcela;
  produto.vendas = (produto.vendas || 0) + 1;
  transacoesBvc.push({ id: novoId(), usuario_id: user.id, tipo: 'compra_loja', valor_bvc: -preco, descricao: `Compra: ${produto.titulo}`, tx_hash: txHash, criado_em: agoraIso() });
  if (criador) {
    transacoesBvc.push({ id: novoId(), usuario_id: criador.id, tipo: 'venda_loja', valor_bvc: parcela, descricao: `Venda 80%: ${produto.titulo}`, tx_hash: txHash, criado_em: agoraIso() });
  }
  salvarUsuarios();
  return res.json({ ok: true, mensagem: `Compra concluída! Criador recebeu ${parcela} BVC (80%).`, tx_hash: txHash, conteudo: produto.conteudo || {} });
});

// --------------------------- Memória e LGPD ------------------------------
app.get('/api/memoria', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const lista = memorias.filter((m) => m.usuario_id === user.id).sort((a, b) => b.id - a.id).slice(0, 100);
  return res.json({ ok: true, memorias: lista });
});

app.delete('/api/memoria', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const termo = req.query.termo ? String(req.query.termo).toLowerCase() : '';
  let apagadas = 0;
  for (let i = memorias.length - 1; i >= 0; i--) {
    const m = memorias[i];
    const minha = m.usuario_id === user.id;
    const combina = !termo || String(m.conteudo || '').toLowerCase().includes(termo);
    if (minha && combina) {
      memorias.splice(i, 1);
      apagadas += 1;
    }
  }
  return res.json({ ok: true, apagadas });
});

app.delete('/auth/me', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const projetosDoUsuario = projetos.filter((p) => p.usuario_id === user.id).map((p) => p.id);
  for (let i = versoesGit.length - 1; i >= 0; i--) {
    if (versoesGit[i].usuario_id === user.id || projetosDoUsuario.includes(versoesGit[i].projeto_id)) versoesGit.splice(i, 1);
  }
  for (let i = funcoesCodigo.length - 1; i >= 0; i--) {
    if (projetosDoUsuario.includes(funcoesCodigo[i].projeto_id)) funcoesCodigo.splice(i, 1);
  }
  for (let i = projetos.length - 1; i >= 0; i--) {
    if (projetos[i].usuario_id === user.id) projetos.splice(i, 1);
  }
  for (let i = memorias.length - 1; i >= 0; i--) if (memorias[i].usuario_id === user.id) memorias.splice(i, 1);
  for (let i = transacoesBvc.length - 1; i >= 0; i--) if (transacoesBvc[i].usuario_id === user.id) transacoesBvc.splice(i, 1);
  for (let i = tickets.length - 1; i >= 0; i--) {
    if (tickets[i].usuario_id === user.id || String(tickets[i].email || '').toLowerCase() === String(user.email || '').toLowerCase()) tickets.splice(i, 1);
  }
  for (let i = produtosMarketplace.length - 1; i >= 0; i--) if (produtosMarketplace[i].criador_id === user.id) produtosMarketplace.splice(i, 1);
  usuarios.delete(String(user.email).toLowerCase());
  salvarUsuarios();
  salvarProjetos();
  res.cookie('infoy_token', '', { httpOnly: true, maxAge: 0, sameSite: 'lax', path: '/' });
  return res.json({
    ok: true,
    mensagem: 'Conta excluída definitivamente conforme LGPD. Projetos, versões e memórias foram removidos do banco local.',
    backups: [],
  });
});

// ------------------------------- Git Próprio -----------------------------
app.get('/api/git/timeline/:projetoId', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const projeto = projetoDoUsuario(user, req.params.projetoId);
  if (!projeto) return res.status(404).json({ ok: false, erro: 'Projeto não encontrado.' });
  let lista = versoesGit.filter((v) => v.projeto_id === projeto.id);
  const { data_dia, hora, busca } = req.query;
  if (data_dia) lista = lista.filter((v) => v.data_dia === String(data_dia));
  if (hora) lista = lista.filter((v) => String(v.hora_texto || '').startsWith(String(hora)));
  if (busca) lista = lista.filter((v) => String(v.descricao_ia || '').toLowerCase().includes(String(busca).toLowerCase()));
  lista = lista.slice().sort((a, b) => b.numero_versao - a.numero_versao).slice(0, 60);
  return res.json({ ok: true, versoes: lista });
});

app.post('/api/git/restaurar/:projetoId/:versaoId', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const projeto = projetoDoUsuario(user, req.params.projetoId);
  if (!projeto) return res.status(404).json({ ok: false, erro: 'Projeto não encontrado.' });
  const alvo = versoesGit.find((v) => v.id === Number(req.params.versaoId) && v.projeto_id === projeto.id);
  if (!alvo) return res.status(404).json({ ok: false, erro: 'Versão não encontrada.' });
  const versao = salvarVersaoMock({
    projetoId: projeto.id,
    usuarioId: user.id,
    arquivos: alvo.arquivos || {},
    descricao: `Restaurou para v${alvo.numero_versao} (${alvo.descricao_ia})`,
    autor: 'Você (Timeline)',
    tipo: 'restauracao',
  });
  if (alvo.arquivos?.['index.html'] !== undefined) {
    salvarProjeto(user.id, projeto.nome, alvo.arquivos['index.html'], projeto.id);
  }
  return res.json({ ok: true, versao });
});

app.get('/api/git/funcoes/:projetoId', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const projeto = projetoDoUsuario(user, req.params.projetoId);
  if (!projeto) return res.status(404).json({ ok: false, erro: 'Projeto não encontrado.' });
  const funcoes = funcoesCodigo
    .filter((f) => f.projeto_id === projeto.id)
    .slice()
    .sort((a, b) => String(a.nome_funcao).localeCompare(String(b.nome_funcao)));
  return res.json({ ok: true, funcoes });
});

app.post('/api/git/funcao', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  const projetoId = Number(req.body?.projeto_id);
  const nomeFuncao = String(req.body?.nome_funcao || '').trim();
  const codigoFuncao = String(req.body?.codigo_funcao || '');
  const arquivo = String(req.body?.arquivo || 'index.html');
  if (!projetoId || !nomeFuncao || !codigoFuncao.trim()) {
    return res.status(400).json({ ok: false, erro: 'Informe projeto, nome e código da função.' });
  }
  const projeto = projetoDoUsuario(user, projetoId);
  if (!projeto) return res.status(404).json({ ok: false, erro: 'Projeto não encontrado.' });
  const agora = agoraIso();
  let registro = funcoesCodigo.find((f) => f.projeto_id === projeto.id && f.arquivo === arquivo && f.nome_funcao === nomeFuncao);
  if (registro) {
    registro.codigo_funcao = codigoFuncao;
    registro.versao += 1;
    registro.atualizado_em = agora;
  } else {
    registro = { id: novoId(), projeto_id: projeto.id, nome_funcao: nomeFuncao, arquivo, codigo_funcao: codigoFuncao, versao: 1, atualizado_em: agora };
    funcoesCodigo.push(registro);
  }
  const arquivos = { 'index.html': projeto.codigo || '' };
  if (arquivo === 'index.html' && typeof arquivos['index.html'] === 'string') {
    const nomeSeguro = nomeFuncao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(function\\s+${nomeSeguro}\\s*\\([^)]*\\)\\s*\\{)[\\s\\S]*?(\\n\\})`);
    if (regex.test(arquivos['index.html'])) arquivos['index.html'] = arquivos['index.html'].replace(regex, codigoFuncao);
  }
  arquivos[`${arquivo}::${nomeFuncao}()`] = codigoFuncao;
  const git = salvarVersaoMock({
    projetoId: projeto.id,
    usuarioId: user.id,
    arquivos,
    descricao: `Atualizou função modular ${nomeFuncao}() em ${arquivo} (v${registro.versao})`,
    autor: 'Você (Modular)',
    tipo: 'funcao',
  });
  salvarProjeto(user.id, projeto.nome, arquivos['index.html'], projeto.id);
  return res.json({ ok: true, funcao: nomeFuncao, versao_funcao: registro.versao, git });
});

// --------------------------- Suporte e tickets ---------------------------
const BASE_SUPORTE_MOCK = [
  { id: 'login', palavras: ['logar', 'entrar', 'senha', 'esqueci', 'token', 'conta'], titulo: 'Não consigo logar / Esqueci a senha', resposta: 'Confira seu e-mail/celular e senha (mínimo 6 caracteres). Se o token expirou, faça login novamente.' },
  { id: 'bvc', palavras: ['bvc', 'saldo', 'comprar', 'pix', 'ganhar'], titulo: 'BVC — Saldo, Compra e Ganhos', resposta: 'Você começa com 100 BVC ao cadastrar, ganha 20 BVC por amigo indicado e 80% das vendas no Marketplace.' },
  { id: 'voz', palavras: ['voz', 'microfone', 'ouve', 'falar', 'som'], titulo: 'Voz e Microfone', resposta: 'Permita o microfone no cadeado do navegador e clique no botão de microfone para falar em português.' },
  { id: 'git', palavras: ['git', 'versao', 'versão', 'voltar', 'ontem', 'hora'], titulo: 'INfoY Git Própria (Voltar no Tempo)', resposta: 'Abra a aba Git Próprio para filtrar versões por data, hora ou função e voltar com 1 clique sem perder o histórico.' },
  { id: 'lgpd', palavras: ['lgpd', 'apagar', 'excluir', 'privacidade', 'esquecer', 'dados'], titulo: 'LGPD e Privacidade', resposta: "Diga 'ESQUECE ISSO' no chat ou clique em Esquecer Memória na aba Ajuda & LGPD." },
];

function responderBotSuporteMock(pergunta) {
  const q = String(pergunta || '').toLowerCase();
  let melhor = null;
  let pontos = 0;
  for (const item of BASE_SUPORTE_MOCK) {
    const p = item.palavras.filter((kw) => q.includes(kw)).length;
    if (p > pontos) {
      pontos = p;
      melhor = item;
    }
  }
  if (!melhor) {
    return {
      achou: false,
      titulo: 'Não encontrei na base rápida — deseja abrir um ticket?',
      resposta: 'Descreva seu problema abaixo para abrir um ticket salvo no banco local.',
    };
  }
  return { achou: true, titulo: melhor.titulo, resposta: melhor.resposta };
}

app.post('/api/suporte/perguntar', (req, res) => {
  return res.json({ ok: true, ...responderBotSuporteMock(req.body?.texto) });
});

app.post('/api/suporte/ticket', (req, res) => {
  const user = usuarioDoToken(req);
  const problema = String(req.body?.problema || '').trim();
  if (!problema) return res.status(400).json({ ok: false, erro: 'Descreva o problema para abrir o ticket.' });
  const codigo = `ticket_${aleatorioHex(4)}`;
  const agora = agoraIso();
  const ticket = {
    id: novoId(),
    codigo,
    usuario_id: user?.id || null,
    nome: String(req.body?.nome || user?.nome || '').slice(0, 80),
    email: String(req.body?.email || user?.email || '').slice(0, 120),
    categoria: String(req.body?.categoria || 'geral').slice(0, 30),
    problema: problema.slice(0, 2000),
    status: 'aberto',
    resposta: '',
    criado_em: agora,
  };
  tickets.push(ticket);
  return res.json({ ok: true, id: ticket.id, codigo, status: 'aberto', criado_em: agora });
});

app.get('/api/suporte/tickets', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  if (!ehAdminMock(user)) return res.status(403).json({ ok: false, erro: 'Acesso restrito ao administrador.' });
  return res.json({ ok: true, tickets: tickets.slice().sort((a, b) => b.id - a.id).slice(0, 50) });
});

// ----------------------------- Admin 24h --------------------------------
app.get('/api/admin/resumo', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  if (!ehAdminMock(user)) return res.status(403).json({ ok: false, erro: 'Acesso restrito ao administrador da INfoY IA.' });
  const contagens = {
    usuarios: usuarios.size,
    projetos: projetos.length,
    versoes_git: versoesGit.length,
    funcoes_codigo: funcoesCodigo.length,
    memorias: memorias.length,
    marketplace_produtos: produtosMarketplace.length,
    tickets: tickets.length,
    auditoria_seguranca: auditorias.length,
    automacao_logs: automacoes.length,
  };
  const dias = lerUsoMock(7);
  const total7d = dias.reduce((soma, d) => soma + d.total, 0);
  return res.json({
    ok: true,
    contagens,
    auditorias: auditorias.slice().sort((a, b) => b.id - a.id).slice(0, 8),
    automacoes: automacoes.slice().sort((a, b) => b.id - a.id).slice(0, 8),
    uso: { total_7d: total7d, dias },
  });
});

app.post('/api/admin/manutencao', (req, res) => {
  const user = exigirUsuarioMock(req, res);
  if (!user) return;
  if (!ehAdminMock(user)) return res.status(403).json({ ok: false, erro: 'Acesso restrito ao administrador.' });
  const ordenadas = memorias.slice().sort((a, b) => b.id - a.id);
  const antigas = ordenadas.slice(200);
  for (const m of antigas) {
    const i = memorias.findIndex((x) => x.id === m.id);
    if (i >= 0) memorias.splice(i, 1);
  }
  const detalhes = `Compressão local: ${antigas.length} memória(s) antiga(s) removida(s). Backup local simulado.`;
  automacoes.push({ id: novoId(), tarefa: 'manutencao_edge', status: 'concluido', detalhes, criado_em: agoraIso() });
  return res.json({ ok: true, compressao: detalhes, backups: [] });
});

// Iniciar servidor
app.listen(PORT, '127.0.0.1', () => {
  console.log(`🚀 Servidor mock local INfoY IA rodando em http://127.0.0.1:${PORT}`);
  console.log(`📝 Use as credenciais de teste:`);
  console.log(`   E-mail: gilvan9@gmail.com`);
  console.log(`   Senha: 123456`);
  console.log(`\\n📋 Fluxo de teste:`);
  console.log(`   1. POST /api/login com e-mail/senha -> define cookie infoy_token`);
  console.log(`   2. O frontend usa credentials: 'include' para enviar o cookie auto`);
  console.log(`   3. Acessar http://127.0.0.1:43117 para o frontend`);
  console.log(`   4. No Estúdio: tocar as 5 skills, conferir prévia, enviar uma`);
  console.log(`\\n⚠️  Importante: O frontend deve usar credentials: 'include' para enviar o cookie automaticamente via navegador.`);
});

export default app;