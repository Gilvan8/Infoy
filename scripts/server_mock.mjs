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

// POST /api/logout - logout (limpa cookie)
app.post('/api/logout', (req, res) => {
  res.cookie('infoy_token', '', {
    httpOnly: true,
    maxAge: 0,
    sameSite: 'lax',
    path: '/'
  });
  return res.json({ ok: true });
});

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
  return res.json({ ok: true, preferencias: req.body });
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
  return res.json({ ok: true, resposta: `Pedido recebido: ${pedido}`, codigo: codigoHtml, projeto_id: projeto.id });
});

// POST /api/git/salvar - salvar código manual no projeto
app.post('/api/git/salvar', (req, res) => {
  const { projeto_id, nome, codigo, descricao } = req.body;
  const user = usuarioDoToken(req);
  const projeto = salvarProjeto(user?.id || 0, nome || 'Projeto Estúdio INfoY', codigo || '', projeto_id);
  return res.json({ ok: true, projeto_id: projeto.id, versao: { numero_versao: 1, descricao: descricao || '' } });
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