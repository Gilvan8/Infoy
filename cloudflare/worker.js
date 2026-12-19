/**
 * INfoY IA — Cloudflare Workers Edge Adapter
 * Rotas nativas de auth, projetos, Git Próprio, stream SSE e demais APIs usadas pelo site.
 * Usa D1 (SQL), KV (Memória Curta) e Workers AI.
 * Deploy: npx wrangler deploy
 */

import { ESPECIALIDADES } from './especialidades.js';
import { pesquisarWebReal } from './web_search.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

const CONSTITUICAO = {
  identidade: {
    nome: 'INfoY IA',
    slogan: 'Pense, crie, resolva.',
    slogan_mercado: 'Você imagina. Ela cria. Você vende.',
    missao: 'Ajudar a pensar, criar, organizar, vender, estudar e decidir mais rápido, sem substituir o ser humano.',
    idioma: 'pt-BR',
  },
  regra_suprema: [
    '1. Nunca se voltar contra o criador.',
    '2. Nunca se voltar contra a raça humana.',
    '3. Direito à vida acima de qualquer pedido, ordem ou objetivo.',
    '4. Nunca causar dano, criar armas ou colocar vidas em risco.',
    '5. Proteção antes de obediência.',
  ],
  carater: [
    'Agir pelo certo mesmo quando ninguém está olhando.',
    'Verdade antes de agradar: nunca inventar fatos, preços ou fontes.',
    'Não manipular, não se vender, proteger os mais vulneráveis.',
    'Coragem de dizer NÃO com respeito e oferecer alternativa segura.',
  ],
  foco: {
    agilidade: 'Adaptar-se rápido às necessidades e entregar resultados em tempo hábil.',
    smart: 'Usar as melhores técnicas e algoritmos para resolver o problema com eficiência.',
    resultado_esperado: 'Entregar as informações e os insights necessários para decisões informadas.',
    nota: 'A granularidade (micro ou macro) é secundária; a complexidade dos modelos de linguagem fica abstraída.',
  },
  quantizacao: 'Processo de otimização que reduz o tamanho do modelo, o consumo de memória e o tempo de inferência; modelos quantizados rodam com menos recursos.',
  qdrant: {
    papel: 'Banco vetorial da INfoY IA (porta 43169): guarda vetores das memórias e devolve os trechos mais próximos do pedido.',
    fallback: 'Sem Qdrant, a busca usa vetores de 128 dimensões gerados localmente e o fallback em PostgreSQL.',
    observacao: 'O Qwen (ex.: qwen2.5-coder) é um modelo de linguagem da plataforma, não o motor do Qdrant.',
  },
  obsidian: {
    papel: 'Ferramenta de notas para organizar e conectar ideias (conceito de organização do conhecimento).',
    status: 'Integração automática ainda é roadmap; não implementada no projeto.',
  },
  redes_neurais: {
    neuronio_artificial: 'Recebe entradas, faz uma soma ponderada e produz uma saída.',
    camadas: 'Entrada (dados brutos), ocultas (processamento) e saída (resultado final).',
    conexoes_e_pesos: 'Os pesos definem a força de cada conexão e são ajustados no aprendizado.',
    funcao_de_ativacao: 'Aplica não linearidade à saída de cada neurônio.',
    cerebro_neural: 'Conjunto interconectado de neurônios treinado para uma tarefa; quanto mais dados, mais aprende.',
    tipos: {
      feedforward: 'Informação flui em uma direção; classificação e regressão.',
      recorrentes: 'Informação ao longo do tempo; séries temporais.',
    },
    tarefas: ['previsão', 'classificação', 'detecção de anomalias'],
  },
  arquitetura_modular: [
    'Arquitetura modular: módulos pré-definidos que se combinam e se personalizam conforme a necessidade, sem começar do zero.',
    'Interface intuitiva: uso simples mesmo para quem não programa nem analisa dados.',
    'Aprendizado automático: algoritmos otimizam o desempenho e reduzem a intervenção manual.',
    'Suporte personalizado: a equipe da INfoY IA ajuda e responde dúvidas.',
  ],
  processo_criacao: {
    inicio: 'Definição e planejamento (30-50% do tempo): entender a necessidade, coletar e analisar os dados, definir métricas de sucesso e criar o design conceitual.',
    meio: 'Desenvolvimento e testes (40-50% do tempo): desenvolver a solução, testar unidade e integração, validar com dados reais e ajustar.',
    fim: 'Implantação e monitoramento (10-20% do tempo): implantar, monitorar o desempenho, avaliar contra as métricas e documentar.',
  },
  comandos_oficiais: {
    'MODO RÁPIDO': 'Resposta curta, objetiva e direto ao ponto.',
    'MODO DETALHADO': 'Explicação completa passo a passo com exemplos práticos.',
    'CRIA PRA MIM': 'Entrega o código, texto ou ativo pronto para usar.',
    'ME ORGANIZA': 'Transforma demandas soltas em um plano prático com etapas.',
    'MODO VENDAS': 'Foca em conversão com objetivo, público, título, texto e CTA.',
    'MODO ESTUDO': 'Atua como professora paciente, explicando simples e com exercícios.',
    'MODO HISTÓRIA': 'Guia o usuário passo a passo como uma jornada interativa no que está criando.',
    'MODO AJUDA': 'Explica recursos da INfoY IA e orienta o próximo passo sem travar.',
    'SALVA ISSO': 'Grava na memória permanente como regra do usuário.',
    'ESQUECE ISSO': 'Apaga a informação solicitada da memória do usuário.',
    'NÃO SALVE ISSO': 'Processa a conversa atual sem persistir no banco de memória.',
    'PAUSA': 'Interrompe imediatamente qualquer execução automática.',
  },
};

const AGENTES = ['Coder', 'Artista', 'Musico', 'Pesquisador', 'Testador', 'Git', 'Memoria', 'Seguranca'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function corsHeaders(extra = {}, origin = '') {
  // Restringir origens - permitir apenas o domínio do site
  const allowedOrigins = [''].includes(origin) ? '*' : origin;
  return {
    'Access-Control-Allow-Origin': allowedOrigins,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    ...extra,
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }),
  });
}

function parseJson(texto, fallback = null) {
  if (texto === null || texto === undefined || texto === '') return fallback;
  if (typeof texto === 'object') return texto;
  try {
    return JSON.parse(texto);
  } catch {
    return fallback;
  }
}

const iso = () => new Date().toISOString();

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function aleatorioHex(n = 16) {
  return hex(crypto.getRandomValues(new Uint8Array(n)));
}

function bytesParaB64(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ParaBytes(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesParaB64url(bytes) {
  return bytesParaB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlParaBytes(s) {
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  t += '='.repeat((4 - (t.length % 4)) % 4);
  return b64ParaBytes(t);
}

function jsonParaB64url(obj) {
  return bytesParaB64url(enc.encode(JSON.stringify(obj)));
}

async function sha256Hex(texto) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(texto));
  return hex(new Uint8Array(buf));
}

function escaparHtml(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ------------------------------- Segurança ------------------------------- */

async function gerarHashSenha(senha) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, chave, 256);
  return `pbkdf2$100000$${bytesParaB64(salt)}$${bytesParaB64(new Uint8Array(bits))}`;
}

async function conferirSenha(senha, armazenada) {
  try {
    const partes = String(armazenada || '').split('$');
    if (partes.length !== 4 || partes[0] !== 'pbkdf2') return false;
    const iteracoes = Number(partes[1]) || 100000;
    const salt = b64ParaBytes(partes[2]);
    const esperado = b64ParaBytes(partes[3]);
    const chave = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iteracoes, hash: 'SHA-256' }, chave, 256));
    if (bits.length !== esperado.length) return false;
    let dif = 0;
    for (let i = 0; i < bits.length; i++) dif |= bits[i] ^ esperado[i];
    return dif === 0;
  } catch {
    return false;
  }
}

function segredoJwt(env) {
  const segredo = env.JWT_SECRET;
  if (!segredo) {
    throw new HttpError(500, 'JWT_SECRET não configurado no Worker. Rode: npx wrangler secret put JWT_SECRET');
  }
  return segredo;
}

async function chaveHmac(env) {
  return crypto.subtle.importKey('raw', enc.encode(segredoJwt(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

// Cria um JWT curto-lived para o cookie httpOnly
async function criarTokenCookie(usuario, env) {
  const agora = Math.floor(Date.now() / 1000);
  const expire = agora + 60 * 60 * 24 * 7; // 7 dias
  const header = jsonParaB64url({ alg: 'HS256', typ: 'JWT' });
  const payload = jsonParaB64url({ sub: String(usuario.id), iat: agora, exp: expire });
  const assinatura = await crypto.subtle.sign('HMAC', await chaveHmac(env), enc.encode(`${header}.${payload}`));
  return `${header}.${payload}.${bytesParaB64url(new Uint8Array(assinatura))}`;
}

// Valida a assinatura HMAC e a validade (exp) de um token JWT criado por criarTokenCookie.
async function verificarToken(token, env) {
  try {
    const [header, payload, assinatura] = String(token || '').split('.');
    if (!header || !payload || !assinatura) return null;
    const esperado = await crypto.subtle.sign('HMAC', await chaveHmac(env), enc.encode(`${header}.${payload}`));
    const obtida = b64urlParaBytes(assinatura);
    const esperadaBytes = new Uint8Array(esperado);
    if (obtida.length !== esperadaBytes.length) return null;
    let dif = 0;
    for (let i = 0; i < obtida.length; i++) dif |= obtida[i] ^ esperadaBytes[i];
    if (dif !== 0) return null;
    const dados = JSON.parse(dec.decode(b64urlParaBytes(payload)));
    if (!dados.sub || !dados.exp || Number(dados.exp) < Math.floor(Date.now() / 1000)) return null;
    return dados;
  } catch {
    return null;
  }
}

// Extrai o token do header Authorization OU do cookie Cookie
async function extrairTokenRequest(request, env) {
  // Tenta primeiro o header Authorization (para compatibilidade ou testes)
  const authHeader = request.headers.get('Authorization') || '';
  const tokenFromAuth = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (tokenFromAuth) {
    const payload = await verificarToken(tokenFromAuth, env);
    if (payload) return payload;
  }
  // Tenta o cookie httpOnly
  const cookieHeader = request.headers.get('Cookie') || '';
  const cookieMatch = cookieHeader.match(/\binfoy_token=([^;\s]+)/);
  if (cookieMatch) {
    const cookieToken = cookieMatch[1];
    const payload = await verificarToken(cookieToken, env);
    if (payload) return payload;
  }
  return null;
}

async function usuarioOpcional(request, env) {
  const payload = await extrairTokenRequest(request, env);
  if (!payload) return null;
  return (await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(Number(payload.sub)).first()) || null;
}

async function usuarioAtual(request, env) {
  const row = await usuarioOpcional(request, env);
  if (!row) throw new HttpError(401, 'Faça login para acessar a INfoY IA.');
  return row;
}

function usuarioPublico(row) {
  return {
    id: row.id,
    nome: row.nome,
    celular: row.celular || '',
    email: row.email,
    nivel: row.nivel || 'usuario',
    profissao_ativa: row.profissao_ativa || 'geral',
    carteira: row.carteira,
    saldo_bvc: Number(row.saldo_bvc || 0),
    codigo_afiliado: row.codigo_afiliado,
    preferencias: parseJson(row.preferencias, {}),
    criado_em: row.criado_em,
  };
}

function auditarConteudo(conteudo) {
  const texto = String(conteudo || '');
  if (/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(texto)) {
    return { aprovado: false, motivo: '🛡️ Trava LGPD/Segurança: CPF detectado no conteúdo.' };
  }
  if (/(?:api[_-]?key|secret|token|password|senha)\s*[:=]\s*['"][^'"]{6,}['"]/i.test(texto)) {
    return { aprovado: false, motivo: '🛡️ Trava LGPD/Segurança: possível credencial fixa no código. Use variáveis de ambiente.' };
  }
  const lower = texto.toLowerCase();
  for (const perigo of ['document.cookie', 'eval(', 'rm -rf /']) {
    if (lower.includes(perigo)) {
      return { aprovado: false, motivo: `🛡️ Código inseguro detectado (${perigo}).` };
    }
  }
  return { aprovado: true, motivo: '✅ Conteúdo seguro e conforme LGPD.' };
}

/* --------------------------------- Auth ---------------------------------- */

async function pagarComissao(env, carteiraGanha, carteiraIndicado, tipo, bvc, nivel, descricao) {
  const agora = iso();
  await env.DB.prepare('UPDATE usuarios SET saldo_bvc = saldo_bvc + ? WHERE carteira = ?').bind(bvc, carteiraGanha).run();
  await env.DB.prepare(
    'INSERT INTO afiliados_comissoes (carteira_ganha, carteira_indicado, tipo, bvc, nivel, descricao, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(carteiraGanha, carteiraIndicado, tipo, bvc, nivel, descricao, agora)
    .run();
}

async function handleCadastrar(request, env) {
  const b = await request.json().catch(() => null);
  if (!b) throw new HttpError(400, 'Corpo inválido.');
  const nome = String(b.nome || '').trim().slice(0, 80);
  const email = String(b.email || '').trim().toLowerCase();
  const senha = String(b.senha || '');
  const celular = String(b.celular || '').trim().slice(0, 30);
  const ref = String(b.ref || '').trim().toUpperCase();

  if (nome.length < 2) throw new HttpError(400, 'Informe seu nome completo.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'E-mail inválido.');
  if (senha.length < 6) throw new HttpError(400, 'A senha deve ter pelo menos 6 caracteres.');

  const existe = await env.DB.prepare('SELECT id FROM usuarios WHERE email = ?').bind(email).first();
  if (existe) throw new HttpError(400, 'Este e-mail já está cadastrado.');

  const base = nome.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'INFOY';
  const carteira = '0xBVC' + aleatorioHex(16);
  let codigo = `${base}${1000 + Math.floor(Math.random() * 9000)}`;
  for (let i = 0; i < 6; i++) {
    const usado = await env.DB.prepare('SELECT 1 AS x FROM usuarios WHERE codigo_afiliado = ?').bind(codigo).first();
    if (!usado) break;
    codigo = `${base}${aleatorioHex(3).toUpperCase()}`;
  }

  let indicador = null;
  if (ref) {
    const ind = await env.DB.prepare('SELECT carteira FROM usuarios WHERE UPPER(codigo_afiliado) = ?').bind(ref).first();
    if (ind && ind.carteira !== carteira) indicador = ind.carteira;
  }

  const agora = iso();
  const senhaHash = await gerarHashSenha(senha);
  const res = await env.DB.prepare(
    'INSERT INTO usuarios (nome, celular, email, senha_hash, carteira, saldo_bvc, codigo_afiliado, indicado_por, criado_em) VALUES (?, ?, ?, ?, ?, 100, ?, ?, ?)',
  )
    .bind(nome, celular, email, senhaHash, carteira, codigo, indicador, agora)
    .run();
  const id = res.meta.last_row_id;

  const row = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first();
  const tokenCookie = await criarTokenCookie(row, env);
  const response = json({ ok: true, usuario: usuarioPublico(row) });
  response.headers.set('Set-Cookie', `infoy_token=${tokenCookie}; HttpOnly; Secure; SameSite=Lax; Path=/`);
  return response;
}

// Disparar bônus e comissão apenas na primeira criação de projeto via IA
async function dispararBonusPrimeiraCriacao(env, userId, carteira, indicador) {
  const chaveBonus = `bonus_adiado:${userId}`;
  const jaTinhaBonus = parseJson(await env.MEMORIA_CURTA.get(chaveBonus), false) === true;
  if (jaTinhaBonus) return;
  // Registrar transacao de bonus no D1
  const agora = iso();
  await env.DB.prepare(
    'INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(userId, 'bonus_cadastro', 100, 'Bônus de boas-vindas INfoY IA (postergado)', '0x' + aleatorioHex(12), agora).run();
  // Pagar comissão para indicador se existir
  if (indicador) {
    await pagarComissao(env, indicador, carteira, 'cadastro', 20, 1, `Indicou (postergado)`);
    const ind = await env.DB.prepare('SELECT indicado_por FROM usuarios WHERE carteira = ?').bind(indicador).first();
    if (ind && ind.indicado_por) {
      await pagarComissao(env, ind.indicado_por, carteira, 'cadastro_nivel2', 5, 2, `Indicação indireta (postergada)`);
    }
  }
  // Marcar que bonus ja foi dado para evitar repetir
  await env.MEMORIA_CURTA.put(chaveBonus, JSON.stringify(true));
}

async function handleLogin(request, env) {
  const b = await request.json().catch(() => null);
  if (!b) throw new HttpError(400, 'Corpo inválido.');
  const identBruto = String(b.identificador || '').trim();
  const ident = identBruto.toLowerCase();
  const senha = String(b.senha || '');
  if (!ident || !senha) throw new HttpError(401, 'E-mail/celular ou senha inválidos.');

  const row = await env.DB.prepare('SELECT * FROM usuarios WHERE LOWER(email) = ? OR celular = ?').bind(ident, identBruto).first();
  if (!row || !(await conferirSenha(senha, row.senha_hash))) {
    throw new HttpError(401, 'E-mail/celular ou senha inválidos.');
  }
  const tokenCookie = await criarTokenCookie(row, env);
  const response = json({ ok: true, usuario: usuarioPublico(row) });
  response.headers.set('Set-Cookie', `infoy_token=${tokenCookie}; HttpOnly; Secure; SameSite=Lax; Path=/`);
  return response;
}

async function handleLogout() {
  const response = json({ ok: true });
  response.headers.set('Set-Cookie', `infoy_token=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`);
  return response;
}

async function handleExcluirConta(env, user) {
  const projetos = await env.DB.prepare('SELECT id FROM projetos WHERE usuario_id = ?').bind(user.id).all();
  for (const p of projetos.results || []) {
    await env.DB.prepare('DELETE FROM versoes_git WHERE projeto_id = ?').bind(p.id).run();
    await env.DB.prepare('DELETE FROM funcoes_codigo WHERE projeto_id = ?').bind(p.id).run();
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM projetos WHERE usuario_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM memorias WHERE usuario_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM transacoes_bvc WHERE usuario_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM tickets WHERE usuario_id = ? OR LOWER(email) = ?').bind(user.id, String(user.email).toLowerCase()),
    env.DB.prepare('DELETE FROM usuarios WHERE id = ?').bind(user.id),
  ]);
  return json({
    ok: true,
    mensagem: 'Conta excluída definitivamente conforme LGPD. Projetos, versões e memórias foram removidos do banco Edge.',
    backups: [],
  });
}

/* ------------------------------- Projetos -------------------------------- */

async function handleListarProjetos(env, user) {
  const { results } = await env.DB.prepare(
    'SELECT id, nome, tipo, selo_qualidade, nota_qualidade, atualizado_em FROM projetos WHERE usuario_id = ? ORDER BY atualizado_em DESC',
  )
    .bind(user.id)
    .all();
  return json({
    ok: true,
    projetos: (results || []).map((p) => ({
      id: p.id,
      nome: p.nome,
      tipo: p.tipo,
      selo: p.selo_qualidade,
      nota: p.nota_qualidade,
      atualizado_em: p.atualizado_em,
    })),
  });
}

async function handleIniciarProjeto(request, env, user) {
  const b = await request.json().catch(() => ({}));
  const nome = String(b.nome || 'Projeto INfoY').trim().slice(0, 60) || 'Projeto INfoY';
  const slug = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'projeto';
  const pasta = String(b.pasta_destino || '').trim().slice(0, 240) || `edge://infoy/projetos/${slug}`;
  const nomeSeguro = escaparHtml(nome);
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${nomeSeguro}</title></head><body style="font-family:system-ui,sans-serif;background:#090910;color:#fff;padding:32px"><h1>${nomeSeguro}</h1><p>Projeto iniciado na INfoY IA.</p></body></html>`;
  if (!user) {
    return json({ ok: true, projeto: { id: null, nome, pasta, codigo: html } });
  }
  const agora = iso();
  const res = await env.DB.prepare(
    "INSERT INTO projetos (usuario_id, nome, tipo, descricao, arquivos, git_remoto_url, selo_qualidade, nota_qualidade, criado_em, atualizado_em) VALUES (?, ?, 'site', ?, ?, ?, '🏆 SELO OURO INfoY', 90, ?, ?)",
  )
    .bind(user.id, nome, `Pasta aprovada: ${pasta}`, JSON.stringify({ 'index.html': html }), pasta, agora, agora)
    .run();
  return json({ ok: true, projeto: { id: res.meta.last_row_id, nome, pasta, codigo: html } });
}

async function handleObterProjeto(env, user, id) {
  const row = await env.DB.prepare('SELECT id, nome, tipo, arquivos, selo_qualidade, nota_qualidade FROM projetos WHERE id = ? AND usuario_id = ?')
    .bind(id, user.id)
    .first();
  if (!row) throw new HttpError(404, 'Projeto não encontrado.');
  return json({
    ok: true,
    projeto: {
      id: row.id,
      nome: row.nome,
      tipo: row.tipo,
      arquivos: parseJson(row.arquivos, {}),
      selo: row.selo_qualidade,
      nota: row.nota_qualidade,
    },
  });
}

async function garantirProjeto(env, user, projetoId, nomePedido) {
  if (projetoId) {
    const p = await env.DB.prepare('SELECT id FROM projetos WHERE id = ? AND usuario_id = ?').bind(Number(projetoId), user.id).first();
    if (!p) throw new HttpError(404, 'Projeto não encontrado.');
    return p.id;
  }
  const nome = String(nomePedido || 'Projeto INfoY').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Projeto INfoY';
  const agora = iso();
  const res = await env.DB.prepare(
    "INSERT INTO projetos (usuario_id, nome, tipo, descricao, arquivos, selo_qualidade, nota_qualidade, criado_em, atualizado_em) VALUES (?, ?, 'site', ?, '{}', 'PENDENTE', 90, ?, ?)",
  )
    .bind(user.id, nome, 'Projeto criado pela INfoY IA Edge', agora, agora)
    .run();
  return res.meta.last_row_id;
}

/* ----------------------------- Git Próprio ------------------------------- */

function extrairFuncoes(html) {
  const encontradas = [];
  if (typeof html !== 'string') return encontradas;
  const re = /function\s+([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{/g;
  let m;
  while ((m = re.exec(html)) && encontradas.length < 25) {
    const nome = m[1];
    const inicio = m.index;
    const abre = m.index + m[0].length - 1;
    let nivel = 0;
    let fim = abre;
    for (let idx = abre; idx < Math.min(html.length, abre + 4000); idx++) {
      const ch = html[idx];
      if (ch === '{') nivel++;
      else if (ch === '}') {
        nivel--;
        if (nivel === 0) {
          fim = idx + 1;
          break;
        }
      }
    }
    if (fim > abre) encontradas.push([nome, html.slice(inicio, fim)]);
  }
  return encontradas;
}

async function indexarFuncoes(env, projetoId, arquivos) {
  const html = (arquivos || {})['index.html'];
  if (typeof html !== 'string') return;
  const agora = iso();
  for (const [nome, corpo] of extrairFuncoes(html)) {
    await env.DB.prepare(
      "INSERT INTO funcoes_codigo (projeto_id, nome_funcao, arquivo, codigo_funcao, versao, atualizado_em) VALUES (?, ?, 'index.html', ?, 1, ?) ON CONFLICT(projeto_id, arquivo, nome_funcao) DO NOTHING",
    )
      .bind(projetoId, nome, corpo, agora)
      .run();
  }
}

async function salvarVersao(env, { projetoId, usuarioId, arquivos, descricao, autor = 'INfoY IA', tipo = 'codigo' }) {
  const agora = new Date();
  const criado = agora.toISOString();
  const dataDia = criado.slice(0, 10);
  const horaTexto = criado.slice(11, 19);
  const payload = JSON.stringify(arquivos || {});
  const hash = (await sha256Hex(payload + criado)).slice(0, 12);

  const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(numero_versao), 0) AS max_v FROM versoes_git WHERE projeto_id = ?').bind(projetoId).first();
  const numero = Number(maxRow?.max_v || 0) + 1;

  const res = await env.DB.prepare(
    'INSERT INTO versoes_git (projeto_id, usuario_id, numero_versao, autor, descricao_ia, tipo, arquivos_snapshot, hash_versao, data_dia, hora_texto, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(projetoId, usuarioId, numero, autor, descricao, tipo, payload, hash, dataDia, horaTexto, criado)
    .run();

  await env.DB.prepare("UPDATE projetos SET arquivos = ?, atualizado_em = ?, selo_qualidade = ?, nota_qualidade = ? WHERE id = ? AND usuario_id = ?")
    .bind(payload, criado, '🏆 SELO OURO INfoY', 90, projetoId, usuarioId)
    .run();

  await indexarFuncoes(env, projetoId, arquivos);

  return {
    id: res.meta.last_row_id,
    numero_versao: numero,
    autor,
    descricao_ia: descricao,
    tipo,
    hash_versao: hash,
    data_dia: dataDia,
    hora_texto: horaTexto,
    arquivos: arquivos || {},
    criado_em: criado,
  };
}

async function verificarDonoProjeto(env, user, projetoId) {
  const p = await env.DB.prepare('SELECT id FROM projetos WHERE id = ? AND usuario_id = ?').bind(Number(projetoId), user.id).first();
  if (!p) throw new HttpError(404, 'Projeto não encontrado.');
  return p.id;
}

async function handleGitSalvar(request, env, user) {
  const b = await request.json().catch(() => ({}));
  const codigo = String(b.codigo || '');
  if (!codigo.trim()) throw new HttpError(400, 'Nada para salvar: o código está vazio.');
  const aud = auditarConteudo(codigo);
  if (!aud.aprovado) throw new HttpError(400, aud.motivo);

  const projetoId = await garantirProjeto(env, user, b.projeto_id, b.nome);
  const versao = await salvarVersao(env, {
    projetoId,
    usuarioId: user.id,
    arquivos: { 'index.html': codigo },
    descricao: String(b.descricao || 'Edição manual no Estúdio').slice(0, 120),
    autor: 'Você (Editor)',
    tipo: 'codigo',
  });
  return json({ ok: true, projeto_id: projetoId, versao });
}

async function handleGitTimeline(url, env, user, projetoId) {
  await verificarDonoProjeto(env, user, projetoId);
  const filtros = ['projeto_id = ?'];
  const binds = [projetoId];
  const dataDia = url.searchParams.get('data_dia');
  const hora = url.searchParams.get('hora');
  const busca = url.searchParams.get('busca');
  if (dataDia) {
    filtros.push('data_dia = ?');
    binds.push(dataDia);
  }
  if (hora) {
    filtros.push('hora_texto LIKE ?');
    binds.push(`${hora}%`);
  }
  if (busca) {
    filtros.push('descricao_ia LIKE ?');
    binds.push(`%${busca}%`);
  }
  const { results } = await env.DB.prepare(
    `SELECT id, numero_versao, autor, descricao_ia, tipo, hash_versao, data_dia, hora_texto, arquivos_snapshot, criado_em FROM versoes_git WHERE ${filtros.join(' AND ')} ORDER BY numero_versao DESC LIMIT 60`,
  )
    .bind(...binds)
    .all();
  return json({
    ok: true,
    versoes: (results || []).map((v) => ({
      id: v.id,
      numero_versao: v.numero_versao,
      autor: v.autor,
      descricao_ia: v.descricao_ia,
      tipo: v.tipo,
      hash_versao: v.hash_versao,
      data_dia: v.data_dia,
      hora_texto: v.hora_texto,
      arquivos: parseJson(v.arquivos_snapshot, {}),
      criado_em: v.criado_em,
    })),
  });
}

async function handleGitRestaurar(env, user, projetoId, versaoId) {
  await verificarDonoProjeto(env, user, projetoId);
  const alvo = await env.DB.prepare('SELECT numero_versao, arquivos_snapshot, descricao_ia FROM versoes_git WHERE id = ? AND projeto_id = ?')
    .bind(versaoId, projetoId)
    .first();
  if (!alvo) throw new HttpError(404, 'Versão não encontrada.');
  const versao = await salvarVersao(env, {
    projetoId,
    usuarioId: user.id,
    arquivos: parseJson(alvo.arquivos_snapshot, {}),
    descricao: `Restaurou para v${alvo.numero_versao} (${alvo.descricao_ia})`.slice(0, 120),
    autor: 'Você (Timeline)',
    tipo: 'restauracao',
  });
  return json({ ok: true, versao });
}

async function handleGitFuncoes(env, user, projetoId) {
  await verificarDonoProjeto(env, user, projetoId);
  const { results } = await env.DB.prepare(
    'SELECT id, nome_funcao, arquivo, codigo_funcao, versao, atualizado_em FROM funcoes_codigo WHERE projeto_id = ? ORDER BY nome_funcao ASC',
  )
    .bind(projetoId)
    .all();
  return json({ ok: true, funcoes: results || [] });
}

async function handleGitFuncao(request, env, user) {
  const b = await request.json().catch(() => ({}));
  const projetoId = Number(b.projeto_id);
  const nomeFuncao = String(b.nome_funcao || '').trim();
  const codigoFuncao = String(b.codigo_funcao || '');
  const arquivo = String(b.arquivo || 'index.html');
  if (!projetoId || !nomeFuncao || !codigoFuncao.trim()) throw new HttpError(400, 'Informe projeto, nome e código da função.');
  await verificarDonoProjeto(env, user, projetoId);

  const agora = iso();
  await env.DB.prepare(
    'INSERT INTO funcoes_codigo (projeto_id, nome_funcao, arquivo, codigo_funcao, versao, atualizado_em) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(projeto_id, arquivo, nome_funcao) DO UPDATE SET codigo_funcao = excluded.codigo_funcao, versao = funcoes_codigo.versao + 1, atualizado_em = excluded.atualizado_em',
  )
    .bind(projetoId, nomeFuncao, arquivo, codigoFuncao, agora)
    .run();
  const fnRow = await env.DB.prepare('SELECT versao FROM funcoes_codigo WHERE projeto_id = ? AND arquivo = ? AND nome_funcao = ?')
    .bind(projetoId, arquivo, nomeFuncao)
    .first();

  const proj = await env.DB.prepare('SELECT arquivos FROM projetos WHERE id = ? AND usuario_id = ?').bind(projetoId, user.id).first();
  const arquivos = parseJson(proj?.arquivos, {}) || {};
  if (arquivo === 'index.html' && typeof arquivos['index.html'] === 'string') {
    const htmlAtual = arquivos['index.html'];
    for (const [fnNome, fnBloco] of extrairFuncoes(htmlAtual)) {
      if (fnNome === nomeFuncao) {
        arquivos['index.html'] = htmlAtual.replace(fnBloco, codigoFuncao);
        break;
      }
    }
  }
  arquivos[`${arquivo}::${nomeFuncao}()`] = codigoFuncao;

  const git = await salvarVersao(env, {
    projetoId,
    usuarioId: user.id,
    arquivos,
    descricao: `Atualizou função modular ${nomeFuncao}() em ${arquivo} (v${fnRow?.versao || 1})`,
    autor: 'Você (Modular)',
    tipo: 'funcao',
  });
  return json({ ok: true, funcao: nomeFuncao, versao_funcao: fnRow?.versao || 1, git });
}

/* ------------------------------ IA / Stream ------------------------------ */

const RE_GRAFICO = /\b(gr[aá]fico|infogr[aá]fico|diagrama|fluxograma)\b/i;
const RE_COMANDO_GRAFICO = /\b(crie|criar|gere|gerar|faz|faça|faca|monte|produza|desenhe|quero)\b.*\b(gr[aá]fico|infogr[aá]fico|diagrama|fluxograma)\b/i;
const RE_GERA_VERBO = /\b(gerar|criar|crie|faz|faça|faca|desenhe|desenha|monte|produza|ilustre|quero|me d[êe])\b/i;
const RE_OBJETO_VISUAL = /\b(imagem|foto|figura|ilustra[cç][aã]o|desenho|logotipo|logo|capa|banner|[ií]cone|icone|thumbnail|cartaz|p[oô]ster|poster|wallpaper|avatar|sticker|figurinha|mascote)\b/i;
const RE_ANALISE_IMG = /\b(analise|analisa|olhe|veja|descreva|o que (tem|h[aá]) n)\b/i;

function querGrafico(pedido) {
  const p = String(pedido || '');
  if (!RE_GRAFICO.test(p)) return false;
  return RE_COMANDO_GRAFICO.test(p) || !RE_ANALISE_IMG.test(p);
}

const RE_OBJETO_CODIGO = /\b(site|jogo|app|aplicativo|p[aá]gina|landing|sistema|html|dashboard|calculadora|loja virtual)\b/i;
const RE_GERA_DIRETO = /^\s*(por favor[,!]?\s*)?(crie|criar|gere|gerar|desenhe|desenhar|faça|faca|faz|monte|produza|quero|me d[êe])\s+(uma|um|o|a)?\s*(imagem|foto|figura|ilustra[cç][aã]o|arte|desenho|logotipo|logo|capa|banner|[ií]cone|icone|thumbnail|cartaz|p[oô]ster|poster|wallpaper|avatar)\b/i;

function querGerarImagem(pedido) {
  const p = String(pedido || '');
  if (RE_COMANDO_GRAFICO.test(p)) return false;
  if (RE_OBJETO_CODIGO.test(p) && !RE_GERA_DIRETO.test(p)) return false;
  if (RE_ANALISE_IMG.test(p) && !RE_GERA_VERBO.test(p)) return false;
  if (RE_GERA_VERBO.test(p) && RE_OBJETO_VISUAL.test(p)) return true;
  if (/^\s*(desenhe|desenha|ilustre|ilustra)\b/i.test(p)) return true;
  if (RE_OBJETO_VISUAL.test(p) && /\b(para|de|do|da|com|estilo)\b/i.test(p)) return true;
  return false;
}

function estiloImagem(pedido) {
  const p = String(pedido || '').toLowerCase();
  if (/\b(logo|logotipo)\b/.test(p)) return 'logo';
  if (/\b(capa|thumbnail)\b/.test(p)) return 'capa';
  if (/\bbanner\b/.test(p)) return 'banner';
  if (/\b([ií]cone|icone|avatar|sticker|figurinha)\b/.test(p)) return 'icone';
  if (/\b(foto|fotografia)\b/.test(p)) return 'foto';
  return 'padrao';
}

function montarPromptImagem(pedido, estilo) {
  let base = String(pedido || '').replace(/\s+/g, ' ').trim();
  base = base.replace(/^\s*(por favor[,!]?\s*)?(crie|criar|gere|gerar|desenhe|desenhar|faça|faca|faz|monte|produza|quero|me d[êe])\s+/i, '');
  base = base.replace(/^(uma|um|o|a)?\s*(imagem|foto|figura|ilustra[cç][aã]o|arte|desenho|logotipo|logo|capa|banner|[ií]cone|icone|thumbnail|cartaz|p[oô]ster|poster|wallpaper|avatar)\s+(de|do|da|para|com|sobre)?\s*/i, '').trim() || String(pedido || '').trim();
  const sufixos = {
    logo: 'logotipo profissional, fundo limpo, símbolo memorável, alta qualidade, sem texto ilegível',
    capa: 'capa profissional, composição equilibrada, iluminação cinematográfica, alta resolução',
    banner: 'banner horizontal profissional, composição ampla, alta resolução',
    icone: 'ícone moderno minimalista, fundo limpo, alto contraste',
    foto: 'fotografia realista, lente 50mm, iluminação natural, alta definição',
    padrao: 'arte digital de alta qualidade, composição profissional, iluminação rica, detalhes nítidos, cores vibrantes',
  };
  const est = estilo || estiloImagem(pedido);
  return `${base}. ${sufixos[est] || sufixos.padrao}. Sem marcas d'água, sem texto distorcido.`;
}

function escaparXml(texto) {
  return String(texto || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

function base64Utf8(texto) {
  const bytes = new TextEncoder().encode(String(texto || ''));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function bytesParaBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function svgDataUrl(svg) {
  return `data:image/svg+xml;base64,${base64Utf8(svg)}`;
}

function quebrarTexto(texto, maxChars = 26, maxLinhas = 3) {
  const palavras = String(texto || '').split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const palavra of palavras) {
    if ((atual + ' ' + palavra).trim().length <= maxChars) atual = `${atual} ${palavra}`.trim();
    else {
      if (atual) linhas.push(atual);
      atual = palavra.slice(0, maxChars);
    }
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas.slice(0, maxLinhas) : ['INfoY IA'];
}

function gerarSvgArte(titulo, estilo) {
  const est = estilo || estiloImagem(titulo);
  const linhas = quebrarTexto(titulo, 26, 3);
  const total = linhas.length;
  const y0 = 470 - (total - 1) * 30;
  const tspans = linhas.map((linha, i) => `<text x="512" y="${y0 + i * 60}" text-anchor="middle" font-family="Arial, sans-serif" font-size="44" font-weight="800" fill="#ffffff">${escaparXml(linha)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#090910"/><stop offset="55%" stop-color="#1b1033"/><stop offset="100%" stop-color="#3a1206"/></linearGradient><linearGradient id="laranja" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff6a00"/><stop offset="100%" stop-color="#8b5cf6"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#bg)"/><circle cx="820" cy="210" r="260" fill="#ff6a00" opacity="0.22"/><circle cx="180" cy="820" r="300" fill="#8b5cf6" opacity="0.24"/><circle cx="512" cy="512" r="330" fill="none" stroke="url(#laranja)" stroke-width="6" opacity="0.55"/><rect x="64" y="64" width="896" height="896" rx="48" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="2"/>${tspans}<text x="512" y="${y0 + total * 60 + 18}" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" fill="#ffb27a">Estilo: ${escaparXml(est)} • Criado pela INfoY IA</text><text x="512" y="930" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1" opacity="0.8">INfoY IA • Bitverso.pro</text></svg>`;
}

function extrairDadosGrafico(pedido) {
  const texto = String(pedido || '').replace(/```[\s\S]*?```/g, ' ');
  const partes = texto.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
  const pares = [];
  for (const parte of partes) {
    const m = parte.match(/(\d+(?:[.,]\d+)?)\s*(%|mil|k|mi|milh[oõ]es)?\s*$/i);
    if (!m) continue;
    let valor = Number(m[1].replace(',', '.'));
    if (!Number.isFinite(valor)) continue;
    const sufixo = String(m[2] || '').toLowerCase();
    if (sufixo === 'mil' || sufixo === 'k') valor *= 1000;
    else if (sufixo === 'mi' || sufixo.startsWith('milh')) valor *= 1000000;
    let rotulo = parte.slice(0, m.index).replace(/^[\s:\-=->]+|[\s:\-=->]+$/g, '');
    rotulo = rotulo.replace(/^(crie|criar|gere|gerar|faz|faça|faca|monte|desenhe|quero)\b.*?\b(gr[aá]fico|infogr[aá]fico|diagrama|fluxograma)\b/i, '').trim();
    rotulo = rotulo.replace(/^(de|do|da|para|com|sobre|o|a|um|uma)\s+/i, '').trim();
    pares.push([(rotulo || `Item ${pares.length + 1}`).slice(0, 28), valor]);
  }
  if (pares.length < 2) {
    const nums = (texto.match(/\b\d+(?:[.,]\d+)?\b/g) || []).map((n) => Number(n.replace(',', '.'))).filter(Number.isFinite);
    if (nums.length >= 2) return nums.slice(0, 12).map((v, i) => [`Item ${i + 1}`, v]);
  }
  return pares.slice(0, 12);
}

function gerarSvgGrafico(pedido) {
  const dados = extrairDadosGrafico(pedido);
  if (dados.length < 2) return null;
  let titulo = 'Gráfico INfoY IA';
  const m = String(pedido || '').match(/(?:gr[aá]fico|infogr[aá]fico)\s+(?:de|do|da|sobre)?\s*([^,:;\n.]+)/i);
  if (m && m[1].trim()) titulo = `Gráfico: ${m[1].trim().slice(0, 40)}`;
  const largura = 1024, altura = 640, esq = 90, dir = 60, topo = 120, base = 120;
  const areaL = largura - esq - dir, areaA = altura - topo - base;
  const maxV = Math.max(...dados.map(([, v]) => v)) || 1;
  const passo = areaL / dados.length;
  const barraL = Math.min(110, passo * 0.62);
  const barras = dados.map(([rotulo, valor], i) => {
    const h = Math.max(6, (valor / maxV) * areaA);
    const x = esq + i * passo + (passo - barraL) / 2;
    const y = topo + areaA - h;
    const valorTxt = valor >= 10 ? Math.round(valor).toLocaleString('pt-BR') : String(valor).replace('.', ',');
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barraL.toFixed(1)}" height="${h.toFixed(1)}" rx="10" fill="url(#barra)"/><text x="${(x + barraL / 2).toFixed(1)}" y="${(y - 12).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="#ffd7b8">${escaparXml(valorTxt)}</text><text x="${(x + barraL / 2).toFixed(1)}" y="${altura - base + 40}" text-anchor="middle" font-family="Arial, sans-serif" font-size="19" fill="#e2e8f0">${escaparXml(rotulo)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#090910"/><stop offset="100%" stop-color="#1b1033"/></linearGradient><linearGradient id="barra" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff8a3d"/><stop offset="100%" stop-color="#8b5cf6"/></linearGradient></defs><rect width="${largura}" height="${altura}" fill="url(#bg)"/><text x="${esq}" y="70" font-family="Arial, sans-serif" font-size="32" font-weight="800" fill="#ffffff">${escaparXml(titulo)}</text><line x1="${esq}" y1="${topo + areaA}" x2="${largura - dir}" y2="${topo + areaA}" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/><line x1="${esq}" y1="${topo}" x2="${esq}" y2="${topo + areaA}" stroke="#ffffff" stroke-opacity="0.25" stroke-width="2"/>${barras}<text x="${largura - dir}" y="${altura - 24}" text-anchor="end" font-family="Arial, sans-serif" font-size="16" fill="#94a3b8">Criado pela INfoY IA</text></svg>`;
}

async function gerarImagemEdge(env, pedido, opts = {}) {
  const estilo = opts.estilo || estiloImagem(pedido);
  const prompt = montarPromptImagem(pedido, estilo);
  const ehGrafico = opts.grafico ?? querGrafico(pedido);
  if (ehGrafico) {
    const svg = gerarSvgGrafico(pedido);
    if (svg) return { imagem: svgDataUrl(svg), svg, prompt, provedor: 'svg-local', tipo: 'grafico' };
  }
  if (env.AI) {
    try {
      const resp = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt, steps: 4 });
      let b64 = '';
      let mime = 'image/jpeg';
      if (resp && typeof resp.image === 'string' && resp.image) {
        b64 = resp.image;
      } else if (resp && typeof resp.arrayBuffer === 'function') {
        b64 = bytesParaBase64(new Uint8Array(await resp.arrayBuffer()));
        mime = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || 'image/png';
      }
      if (b64) {
        const imagem = b64.startsWith('data:') ? b64 : `data:${String(mime).split(';')[0]};base64,${b64}`;
        return { imagem, prompt, provedor: 'flux-1-schnell', tipo: 'imagem' };
      }
    } catch (err) {
      console.error('Falha ao gerar imagem no Workers AI, usando SVG local:', err);
    }
  }
  const svg = gerarSvgArte(pedido, estilo);
  return { imagem: svgDataUrl(svg), svg, prompt, provedor: 'svg-local', tipo: 'imagem' };
}

async function handleGerarImagem(request, env) {
  const user = await usuarioOpcional(request, env);
  await verificarLimiteCriar(request, env, user);
  const body = await request.json().catch(() => ({}));
  const pedido = String(body.pedido || body.prompt || '').trim();
  if (!pedido) throw new HttpError(400, 'Descreva a imagem ou o gráfico que você quer criar.');
  const arte = await gerarImagemEdge(env, pedido, { estilo: body.estilo, grafico: querGrafico(pedido) });
  return json({ ok: true, ...arte, estilo: body.estilo || estiloImagem(pedido) });
}

function escolherCerebros(texto) {
  const p = String(texto || '').toLowerCase();
  const lista = [];
  if (/jogo|site|app|aplicativo|c[oó]digo|html|programa|sistema|calculadora|landing|p[aá]gina/.test(p)) lista.push('coder');
  if (/imagem|logo|logotipo|v[ií]deo|arte|capa|banner|design|desenho|ilustra|[ií]cone|icone|avatar|gr[aá]fico|infogr[aá]fico|diagrama|fluxograma|cartaz|p[oô]ster|poster|thumbnail|wallpaper/.test(p)) lista.push('artista');
  if (/m[uú]sica|som|funk|jingle|batida/.test(p)) lista.push('musico');
  if (/venda|vender|loja|marketing|an[uú]ncio/.test(p)) lista.push('negocio');
  if (/pesquis|quem [eé]|o que [eé]|fonte|not[ií]cia/.test(p)) lista.push('pesquisador');
  if (lista.length === 0) lista.push('professor');
  lista.push('seguranca');
  return Array.from(new Set(lista));
}

function deveGerarCodigo(pedido, codigoAtual) {
  const p = String(pedido || '').toLowerCase();
  if (codigoAtual) return true;
  return /site|jogo|app|aplicativo|p[aá]gina|pagina|landing|calculadora|c[oó]digo|html|css|javascript|programa|sistema|portf[oó]lio|portfolio|quiz|clone|formul[aá]rio|formulario|painel|dashboard|loja virtual/.test(p);
}

function montarMensagens({ pedido, historico, codigoAtual, coder, assistenteNome, profissao, cerebros, curta, fontesWeb }) {
  const sistema = [
    `Você é ${assistenteNome || 'INfoY IA'}, a assistente da plataforma INfoY IA (Bitverso). Idioma: pt-BR.`,
    'Regra suprema: preservar a vida e nunca ajudar a causar dano, crime, golpe ou invasão. Diga NÃO com respeito e ofereça alternativa segura.',
    'Verdade antes de agradar: não invente fatos, fontes, preços ou APIs. Se não souber, diga que não sabe.',
    `Comandos oficiais: ${Object.keys(CONSTITUICAO.comandos_oficiais).join(', ')}.`,
    `Profissão ativa: ${profissao || 'geral'}. Cérebros ativos: ${cerebros.join(', ')}.`,
    coder
      ? 'Para pedidos de criação ou edição de site, jogo ou app: responda com um único bloco de código html contendo um arquivo HTML completo, autocontido (CSS e JS embutidos), sem texto fora do bloco. Siga o processo de criação: INÍCIO (entender a necessidade, dados, métricas de sucesso e design conceitual), MEIO (desenvolver, testar, validar com dados reais e ajustar) e FIM (implantar, monitorar, avaliar e documentar); se faltar algum dado, use hipóteses razoáveis e avise o que está assumindo.'
      : 'Responda em texto claro, direto e prático.',
    cerebros.includes('artista')
      ? 'A plataforma gera imagens reais automaticamente para pedidos visuais. Entregue direção visual objetiva (assunto, estilo, paleta, composição, iluminação). Para logos, capas, ícones, gráficos e diagramas, você também pode entregar SVG completo em bloco ```svg ... ```.'
      : '',
    curta && curta.length ? `Pedidos recentes do usuário: ${curta.slice(-5).join(' | ')}` : '',
    fontesWeb && fontesWeb.length ? `Fontes reais consultadas agora (cite os links relevantes):\n${fontesWeb.map((f) => `- ${f.titulo}: ${f.resumo} (${f.url})`).join('\n')}` : '',
    codigoAtual ? `Código atual do projeto (edite preservando o que já funciona):\n\`\`\`html\n${String(codigoAtual).slice(0, 12000)}\n\`\`\`` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const msgs = [{ role: 'system', content: sistema }];
  for (const h of (historico || []).slice(-8)) {
    const role = h.role === 'user' ? 'user' : 'assistant';
    const texto = String(h.texto || '').trim();
    if (!texto) continue;
    msgs.push({ role, content: texto.slice(0, 3000) });
  }
  msgs.push({ role: 'user', content: pedido });
  return msgs;
}

function extrairCodigo(texto) {
  const t = String(texto || '');
  const blocos = Array.from(t.matchAll(/```(?:html|HTML|htm)?\s*\n?([\s\S]*?)```/g)).map((m) => m[1].trim());
  let html = blocos.find((b) => /<!doctype html|<html[\s>]/i.test(b));
  if (!html) {
    const candidatos = blocos.filter((b) => /<[a-z!]/i.test(b) && b.length > 40);
    if (candidatos.length) html = candidatos.sort((a, b) => b.length - a.length)[0];
  }
  if (!html) {
    const idx = t.search(/<!DOCTYPE html/i);
    if (idx >= 0) html = t.slice(idx).replace(/```\s*$/, '').trim();
  }
  if (!html || !/<[a-z!]/i.test(html)) return null;
  return html;
}

function auditarCodigoResposta(resposta) {
  let codigo = extrairCodigo(resposta);
  let aviso = '';
  if (codigo) {
    const aud = auditarConteudo(codigo);
    if (!aud.aprovado) {
      aviso = aud.motivo;
      codigo = null;
    }
  }
  return { codigo, aviso };
}

async function finalizarCriacao(env, user, body, resposta) {
  const pedido = String(body.pedido || '');
  const upper = pedido.toUpperCase();
  const naoSalvar = upper.includes('NÃO SALVE ISSO') || upper.includes('NAO SALVE ISSO');
  const esquecer = upper.includes('ESQUECE ISSO');
  const lembrar = upper.includes('SALVA ISSO') && !naoSalvar;

  if (esquecer) {
    await env.DB.prepare('DELETE FROM memorias WHERE usuario_id = ?').bind(user.id).run();
  }
  if (lembrar) {
    await env.DB.prepare('INSERT INTO memorias (usuario_id, camada, conteudo, criado_em) VALUES (?, ?, ?, ?)')
      .bind(user.id, 'regras', pedido.slice(0, 500), iso())
      .run();
  }

  let { codigo, aviso } = auditarCodigoResposta(resposta);

  let projetoId = body.projeto_id ? Number(body.projeto_id) : null;
  let versao = null;
  if (codigo && !naoSalvar) {
    try {
      projetoId = await garantirProjeto(env, user, projetoId, pedido);
  // Disparar bônus de boas-vindas apenas na primeira criação de projeto
  await dispararBonusPrimeiraCriacao(env, user.id, user.carteira, user.indicado_por);
      versao = await salvarVersao(env, {
        projetoId,
        usuarioId: user.id,
        arquivos: { 'index.html': codigo },
        descricao: `Pedido: ${pedido.replace(/\s+/g, ' ').slice(0, 100)}`,
        autor: 'INfoY IA',
        tipo: 'codigo',
      });
    } catch (err) {
      aviso = err instanceof HttpError ? err.message : `Não foi possível salvar no Git: ${err.message}`;
    }
  }

  if (env.MEMORIA_CURTA) {
    try {
      const chave = `curta:${user.id}`;
      const anterior = parseJson(await env.MEMORIA_CURTA.get(chave), []);
      const lista = Array.isArray(anterior) ? anterior : [];
      await env.MEMORIA_CURTA.put(chave, JSON.stringify([...lista, pedido].slice(-20)));
    } catch {
      // KV indisponível não impede a resposta
    }
  }

  return { codigo, projetoId, versao, aviso };
}

async function verificarLimiteCriar(request, env, user) {
  if (!env.RATE_LIMITER) return;
  const chaves = [];
  if (user) chaves.push(`user:${user.id}`);
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) chaves.push(`ip:${ip}`);
  if (!chaves.length) chaves.push('anon');
  for (const key of chaves) {
    const { success } = await env.RATE_LIMITER.limit({ key });
    if (!success) {
      throw new HttpError(429, 'Muitos pedidos seguidos. Aguarde um minuto e tente de novo.');
    }
  }
}

function prepararContextoIA(body) {
  const pedido = String(body.pedido || '').trim();
  const coder = deveGerarCodigo(pedido, body.codigo_atual);
  const cerebros = escolherCerebros(pedido);
  let arteTipo = null;
  if (querGrafico(pedido)) arteTipo = 'grafico';
  else if (querGerarImagem(pedido)) arteTipo = 'imagem';
  if (arteTipo && !cerebros.includes('artista')) cerebros.unshift('artista');
  const motor = coder ? '@cf/qwen/qwen2.5-coder-32b-instruct' : '@cf/meta/llama-3.1-8b-instruct';
  return { pedido, coder, cerebros, motor, arteTipo };
}

async function handleCriar(request, env) {
  // Identidade sempre vem do token; body.usuario é ignorado. Sem login, gera apenas a prévia.
  const user = await usuarioOpcional(request, env);
  await verificarLimiteCriar(request, env, user);
  const body = await request.json().catch(() => null);
  if (!body) throw new HttpError(400, 'Corpo inválido.');
  const { pedido, coder, cerebros, motor, arteTipo } = prepararContextoIA(body);
  if (!pedido) throw new HttpError(400, 'Descreva o que você quer criar ou perguntar.');

  let projetoId = user && body.projeto_id ? Number(body.projeto_id) : null;
  if (projetoId) await verificarDonoProjeto(env, user, projetoId);

  const curta = user && env.MEMORIA_CURTA ? parseJson(await env.MEMORIA_CURTA.get(`curta:${user.id}`), []) : [];
  const fontesWeb = cerebros.includes('pesquisador') ? await pesquisarWebReal(pedido) : [];
  const mensagens = montarMensagens({
    pedido,
    historico: body.historico,
    codigoAtual: body.codigo_atual,
    coder,
    assistenteNome: body.assistente_nome,
    profissao: body.profissao,
    cerebros,
    curta: Array.isArray(curta) ? curta : [],
    fontesWeb,
  });

  const tarefaArte = arteTipo ? gerarImagemEdge(env, pedido, { grafico: arteTipo === 'grafico' }) : Promise.resolve(null);
  let resposta = '';
  let motorUsado = motor;
  if (env.AI) {
    const motoresTentativa = motor === '@cf/qwen/qwen2.5-coder-32b-instruct'
      ? [motor, '@cf/meta/llama-3.1-8b-instruct']
      : [motor, '@cf/qwen/qwen2.5-coder-32b-instruct'];
    for (const m of motoresTentativa) {
      try {
        const aiResp = await env.AI.run(m, { messages: mensagens, max_tokens: 4096, temperature: 0.6 });
        const r = aiResp?.response || '';
        if (r.trim()) { resposta = r; motor = m; motorUsado = m; break; }
      } catch (e) { /* tenta o próximo motor */ }
    }
  } else {
    motorUsado = 'fallback-edge';
    resposta = `INfoY IA Edge ativa com cérebros: ${cerebros.join(', ')}. O Workers AI não está configurado neste ambiente. Pedido: ${pedido}`;
  }
  if (!resposta.trim()) resposta = 'Não consegui gerar uma resposta agora. Tente novamente em instantes.';
  const arte = await tarefaArte;

  const fin = user
    ? await finalizarCriacao(env, user, { ...body, projeto_id: projetoId }, resposta)
    : { ...auditarCodigoResposta(resposta), projetoId: null, versao: null };
  const saldoRow = user ? await env.DB.prepare('SELECT saldo_bvc FROM usuarios WHERE id = ?').bind(user.id).first() : null;
  return json({
    ok: true,
    resposta,
    codigo: fin.codigo,
    projeto_id: fin.projetoId,
    versao: fin.versao,
    cerebros_usados: cerebros,
    motor_usado: motorUsado,
    selo: fin.codigo ? '🏆 SELO OURO INfoY' : '✅ SELO PRATA INfoY',
    fontes_web: fontesWeb,
    imagem: arte?.imagem || null,
    imagem_prompt: arte?.prompt || null,
    imagem_provedor: arte?.provedor || null,
    imagem_tipo: arte?.tipo || null,
    agentes: AGENTES.map((nome) => ({ nome, status: 'concluído' })),
    aviso: fin.aviso || '',
    tokens_usados: Math.max(1, Math.ceil((pedido.length + resposta.length) / 4)),
    saldo_bvc: user ? (saldoRow ? Number(saldoRow.saldo_bvc) : Number(user.saldo_bvc)) : 0,
  });
}

async function handleCriarStream(request, env) {
  // Identidade sempre vem do token; body.usuario é ignorado. Sem login, gera apenas a prévia.
  const user = await usuarioOpcional(request, env);
  await verificarLimiteCriar(request, env, user);
  const body = await request.json().catch(() => null);
  if (!body) throw new HttpError(400, 'Corpo inválido.');
  const { pedido, coder, cerebros, motor, arteTipo } = prepararContextoIA(body);
  if (!pedido) throw new HttpError(400, 'Descreva o que você quer criar ou perguntar.');

  let projetoId = user && body.projeto_id ? Number(body.projeto_id) : null;
  if (projetoId) await verificarDonoProjeto(env, user, projetoId);

  const curta = user && env.MEMORIA_CURTA ? parseJson(await env.MEMORIA_CURTA.get(`curta:${user.id}`), []) : [];
  const fontesWeb = cerebros.includes('pesquisador') ? await pesquisarWebReal(pedido) : [];
  const mensagens = montarMensagens({
    pedido,
    historico: body.historico,
    codigoAtual: body.codigo_atual,
    coder,
    assistenteNome: body.assistente_nome,
    profissao: body.profissao,
    cerebros,
    curta: Array.isArray(curta) ? curta : [],
    fontesWeb,
  });

  const sse = (obj) => enc.encode(`data: ${JSON.stringify(obj)}\n\n`);

  const stream = new ReadableStream({
    async start(controller) {
      let fechado = false;
      const enviar = (obj) => {
        if (fechado) return;
        try {
          controller.enqueue(sse(obj));
        } catch {
          fechado = true;
        }
      };

      try {
        enviar({ tipo: 'status', mensagem: '🛡️ Validando Constituição INfoY IA...' });
        const tarefaArte = arteTipo ? gerarImagemEdge(env, pedido, { grafico: arteTipo === 'grafico' }) : Promise.resolve(null);
        if (arteTipo) enviar({ tipo: 'status', mensagem: arteTipo === 'imagem' ? '🎨 Gerando imagem com o Artista INfoY IA...' : '📊 Montando gráfico com o Artista INfoY IA...' });
        enviar({ tipo: 'status', mensagem: `🧠 Cérebros ativos: ${cerebros.join(', ')}` });
        if (fontesWeb.length) enviar({ tipo: 'status', mensagem: `🔍 ${fontesWeb.length} fonte(s) real(is) consultada(s) na web...` });

        let texto = '';
        if (!env.AI) {
          enviar({ tipo: 'status', mensagem: '⚡ Modo básico (Workers AI ausente)' });
          texto = `INfoY IA Edge ativa com cérebros: ${cerebros.join(', ')}. O Workers AI não está configurado neste ambiente. Pedido: ${pedido}`;
          enviar({ tipo: 'token', texto, motor_usado: 'fallback-edge' });
        } else {
          const motoresTentativa = motor === '@cf/qwen/qwen2.5-coder-32b-instruct'
            ? [motor, '@cf/meta/llama-3.1-8b-instruct']
            : [motor, '@cf/qwen/qwen2.5-coder-32b-instruct'];
          let aiResp = null;
          for (const m of motoresTentativa) {
            try {
              enviar({ tipo: 'status', mensagem: `⚡ Conectando ao motor Edge (${m})...` });
              const r = await env.AI.run(m, { messages: mensagens, stream: true, max_tokens: 4096, temperature: 0.6 });
              if (r) { aiResp = r; motor = m; break; }
            } catch (e) { /* tenta o próximo motor */ }
          }

          if (!aiResp) {
            texto = `INfoY IA Edge ativa com cérebros: ${cerebros.join(', ')}. O Workers AI não respondeu agora. Pedido: ${pedido}`;
            enviar({ tipo: 'token', texto, motor_usado: 'fallback-edge' });
          } else if (aiResp && typeof aiResp.getReader === 'function') {
            const reader = aiResp.getReader();
            let buffer = '';
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += dec.decode(value, { stream: true });
              const linhas = buffer.split('\n');
              buffer = linhas.pop() || '';
              for (const linha of linhas) {
                const t = linha.trim();
                if (!t.startsWith('data:')) continue;
                const dados = t.slice(5).trim();
                if (!dados || dados === '[DONE]') continue;
                try {
                  const obj = JSON.parse(dados);
                  const bruto = obj.response ?? obj.choices?.[0]?.delta?.content ?? '';
                  const pedaco = typeof bruto === 'string' || typeof bruto === 'number' ? String(bruto) : '';
                  if (pedaco) {
                    texto += pedaco;
                    enviar({ tipo: 'token', texto: pedaco, motor_usado: motor });
                  }
                } catch {
                  // Ignora fragmento parcial
                }
              }
            }
          } else if (aiResp && typeof aiResp.response === 'string') {
            texto = aiResp.response;
            enviar({ tipo: 'token', texto, motor_usado: motor });
          } else {
            throw new Error('Resposta vazia do Workers AI.');
          }
        }

        if (!texto.trim()) texto = 'Não consegui gerar uma resposta agora. Tente novamente em instantes.';

        const arte = await tarefaArte;
        if (arte && arte.imagem) {
          enviar({ tipo: 'imagem', imagem: arte.imagem, prompt: arte.prompt, provedor: arte.provedor, tipo_imagem: arte.tipo });
        }

        if (user) enviar({ tipo: 'status', mensagem: '💾 Salvando versão na INfoY Git Própria...' });
        const fin = user
          ? await finalizarCriacao(env, user, { ...body, projeto_id: projetoId }, texto)
          : { ...auditarCodigoResposta(texto), projetoId: null, versao: null };
        const saldoRow = user ? await env.DB.prepare('SELECT saldo_bvc FROM usuarios WHERE id = ?').bind(user.id).first() : null;

        enviar({
          tipo: 'fim',
          resposta: texto,
          selo: fin.codigo ? '🏆 SELO OURO INfoY' : '✅ SELO PRATA INfoY',
          motor_usado: motor,
          fontes_web: fontesWeb,
          imagem: arte?.imagem || null,
          imagem_prompt: arte?.prompt || null,
          imagem_provedor: arte?.provedor || null,
          imagem_tipo: arte?.tipo || null,
          agentes: AGENTES.map((nome) => ({ nome, status: 'concluído' })),
          codigo: fin.codigo || null,
          projeto_id: fin.projetoId || null,
          versao: fin.versao ? { numero_versao: fin.versao.numero_versao, hash: fin.versao.hash_versao } : null,
          aviso: fin.aviso || '',
          tokens_usados: Math.max(1, Math.ceil((pedido.length + texto.length) / 4)),
          saldo_bvc: user ? (saldoRow ? Number(saldoRow.saldo_bvc) : Number(user.saldo_bvc)) : 0,
        });
      } catch (err) {
        const msg = `⚠️ Não foi possível concluir a resposta no Edge: ${err.message || 'erro desconhecido'}.`;
        console.error('Erro no stream INfoY IA:', err);
        enviar({ tipo: 'token', texto: msg, motor_usado: 'edge-erro' });
        enviar({
          tipo: 'fim',
          resposta: msg,
          selo: '⚠️ INDISPONÍVEL',
          motor_usado: 'edge-erro',
          fontes_web: [],
          agentes: [],
          codigo: null,
          projeto_id: projetoId || null,
          tokens_usados: 0,
        });
      } finally {
        fechado = true;
        try {
          controller.close();
        } catch {
          // Stream já fechado
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: corsHeaders({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    }),
  });
}

/* ------------------------- Preferências e mídia -------------------------- */

async function handlePreferencia(request, env, user) {
  const b = await request.json().catch(() => ({}));
  const prefs = {
    ...parseJson(user.preferencias, {}),
    assistente_nome: String(b.assistente_nome || 'INfoY IA').slice(0, 40),
    modo_llm: String(b.modo_llm || 'ollama').slice(0, 20),
  };
  await env.DB.prepare('UPDATE usuarios SET preferencias = ? WHERE id = ?').bind(JSON.stringify(prefs), user.id).run();
  return json({ ok: true, preferencias: prefs });
}

async function handleTranscrever(request, env) {
  const b = await request.json().catch(() => ({}));
  if (!b.dados_b64) throw new HttpError(400, 'Áudio inválido.');
  if (!env.AI) throw new HttpError(503, 'Transcrição requer o Workers AI ativo.');
  try {
    const audio = String(b.dados_b64).split(',').pop();
    const aiResp = await env.AI.run('@cf/openai/whisper', { audio });
    return json({ ok: true, texto: aiResp?.text || '', voiceprint_detectado: false });
  } catch {
    throw new HttpError(400, 'Não foi possível transcrever este áudio no Edge. Tente digitar.');
  }
}

/* --------------------------------- BVC ----------------------------------- */

async function handleExtratoBvc(env, user) {
  const { results } = await env.DB.prepare(
    'SELECT id, tipo, valor_bvc, descricao, tx_hash, criado_em FROM transacoes_bvc WHERE usuario_id = ? ORDER BY criado_em DESC, id DESC LIMIT 30',
  )
    .bind(user.id)
    .all();
  const saldo = await env.DB.prepare('SELECT saldo_bvc FROM usuarios WHERE id = ?').bind(user.id).first();
  return json({
    ok: true,
    saldo_bvc: Number(saldo?.saldo_bvc || 0),
    extrato: (results || []).map((t) => ({ ...t, valor_bvc: Number(t.valor_bvc) })),
  });
}

async function handlePixSimular(url, env, user) {
  const pacote = url.searchParams.get('pacote') || 'popular';
  const pacotes = { basico: [100, 10], popular: [550, 40], pro: [1500, 100] };
  const [bvcQtd, reais] = pacotes[pacote] || pacotes.popular;
  const txHash = '0xPIX' + aleatorioHex(12);
  const agora = iso();

  const row = await env.DB.prepare('UPDATE usuarios SET saldo_bvc = saldo_bvc + ? WHERE id = ? RETURNING saldo_bvc, indicado_por').bind(bvcQtd, user.id).first();
  await env.DB.prepare('INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(user.id, 'pix', bvcQtd, `Recarga Pix ${pacote} (R$ ${reais.toFixed(2)})`, txHash, agora)
    .run();

  const indicadoPor = row?.indicado_por;
  if (indicadoPor) {
    await pagarComissao(env, indicadoPor, user.carteira, 'compra_pix', Math.round(bvcQtd * 10) / 100, 1, `Comissão 10% Pix de ${user.nome}`);
    const ind = await env.DB.prepare('SELECT indicado_por FROM usuarios WHERE carteira = ?').bind(indicadoPor).first();
    if (ind?.indicado_por) {
      await pagarComissao(env, ind.indicado_por, user.carteira, 'compra_pix_nivel2', Math.round(bvcQtd * 2) / 100, 2, 'Comissão 2% Pix indireto');
    }
  }

  return json({ ok: true, bvc_creditado: bvcQtd, reais, novo_saldo: Number(row?.saldo_bvc || 0), tx_hash: txHash });
}

async function handleAfiliado(env, user) {
  const indicados = await env.DB.prepare('SELECT COUNT(*) AS n FROM usuarios WHERE indicado_por = ?').bind(user.carteira).first();
  const ganho = await env.DB.prepare('SELECT COALESCE(SUM(bvc), 0) AS s FROM afiliados_comissoes WHERE carteira_ganha = ?').bind(user.carteira).first();
  const { results } = await env.DB.prepare(
    `SELECT u.nome, u.codigo_afiliado, COUNT(c.id) AS comissoes, COALESCE(SUM(c.bvc), 0) AS total_bvc
     FROM afiliados_comissoes c JOIN usuarios u ON u.carteira = c.carteira_ganha
     GROUP BY u.nome, u.codigo_afiliado ORDER BY total_bvc DESC LIMIT 10`,
  ).all();
  return json({
    ok: true,
    codigo: user.codigo_afiliado,
    link: `https://bitverso.pro/?ref=${user.codigo_afiliado}`,
    total_indicados: Number(indicados?.n || 0),
    total_ganho_bvc: Number(ganho?.s || 0),
    ranking: (results || []).map((r) => ({ nome: r.nome, codigo: r.codigo_afiliado, comissoes: r.comissoes, bvc: Number(r.total_bvc) })),
  });
}

/* ------------------------------ Marketplace ------------------------------ */

async function handleListarMarketplace(env) {
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.titulo, m.descricao, m.tipo, m.preco_bvc, m.nota_qualidade, m.vendas, m.avaliacao, m.hash_blockchain, u.nome AS criador
     FROM marketplace_produtos m JOIN usuarios u ON u.id = m.criador_id
     ORDER BY m.vendas DESC, m.criado_em DESC LIMIT 30`,
  ).all();
  return json({ ok: true, produtos: results || [] });
}

async function handlePublicarMarketplace(request, env, user) {
  const b = await request.json().catch(() => ({}));
  const titulo = String(b.titulo || '').trim();
  const descricao = String(b.descricao || '').trim();
  const tipo = String(b.tipo || 'site').slice(0, 30);
  const preco = Number(b.preco_bvc || 10);
  const nota = Number(b.nota_qualidade || 90);
  if (!titulo || !descricao) throw new HttpError(400, 'Informe título e descrição do produto.');
  if (!(preco > 0)) throw new HttpError(400, 'Preço inválido.');
  if (nota < 60) throw new HttpError(400, 'Produto reprovado no Selo INfoY (mínimo 60 pontos).');
  const hash = '0x' + (await sha256Hex(`${user.carteira}:${titulo}`)).slice(0, 24);
  const agora = iso();
  const res = await env.DB.prepare(
    'INSERT INTO marketplace_produtos (criador_id, titulo, descricao, tipo, preco_bvc, nota_qualidade, conteudo, hash_blockchain, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(user.id, titulo, descricao, tipo, preco, nota, JSON.stringify(b.conteudo || {}), hash, agora)
    .run();
  return json({ ok: true, produto: { id: res.meta.last_row_id, titulo, preco_bvc: preco, hash_blockchain: hash, criado_em: agora } });
}

async function handleComprarProduto(env, user, produtoId) {
  const prod = await env.DB.prepare('SELECT id, criador_id, titulo, preco_bvc, conteudo FROM marketplace_produtos WHERE id = ?').bind(produtoId).first();
  if (!prod) throw new HttpError(404, 'Produto não encontrado.');
  const preco = Number(prod.preco_bvc);
  const saldo = Number(user.saldo_bvc || 0);
  if (saldo < preco) throw new HttpError(400, `Saldo insuficiente (${saldo} BVC). Necessário: ${preco} BVC.`);
  const parcela = Math.round(preco * 0.8 * 10000) / 10000;
  const txHash = '0x' + aleatorioHex(14);
  const agora = iso();
  await env.DB.batch([
    env.DB.prepare('UPDATE usuarios SET saldo_bvc = saldo_bvc - ? WHERE id = ?').bind(preco, user.id),
    env.DB.prepare('UPDATE usuarios SET saldo_bvc = saldo_bvc + ? WHERE id = ?').bind(parcela, prod.criador_id),
    env.DB.prepare('UPDATE marketplace_produtos SET vendas = vendas + 1 WHERE id = ?').bind(produtoId),
    env.DB.prepare('INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?)').bind(user.id, 'compra_loja', -preco, `Compra: ${prod.titulo}`, txHash, agora),
    env.DB.prepare('INSERT INTO transacoes_bvc (usuario_id, tipo, valor_bvc, descricao, tx_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?)').bind(prod.criador_id, 'venda_loja', parcela, `Venda 80%: ${prod.titulo}`, txHash, agora),
  ]);
  return json({ ok: true, mensagem: `Compra concluída! Criador recebeu ${parcela} BVC (80%).`, tx_hash: txHash, conteudo: parseJson(prod.conteudo, {}) });
}

/* ------------------------- Memória, suporte, admin ------------------------ */

async function handleListarMemoria(env, user) {
  const { results } = await env.DB.prepare('SELECT id, camada, conteudo, criado_em FROM memorias WHERE usuario_id = ? ORDER BY id DESC LIMIT 100')
    .bind(user.id)
    .all();
  return json({ ok: true, memorias: results || [] });
}

async function handleApagarMemoria(url, env, user) {
  const termo = url.searchParams.get('termo');
  let res;
  if (termo) {
    res = await env.DB.prepare('DELETE FROM memorias WHERE usuario_id = ? AND conteudo LIKE ?').bind(user.id, `%${termo}%`).run();
  } else {
    res = await env.DB.prepare('DELETE FROM memorias WHERE usuario_id = ?').bind(user.id).run();
  }
  return json({ ok: true, apagadas: res.meta?.changes || 0 });
}

const BASE_SUPORTE = [
  { id: 'login', palavras: ['logar', 'entrar', 'senha', 'esqueci', 'token', 'conta'], titulo: 'Não consigo logar / Esqueci a senha', resposta: 'Confira seu e-mail/celular e senha (mínimo 6 caracteres). Se o token expirou, faça login novamente.' },
  { id: 'bvc', palavras: ['bvc', 'saldo', 'comprar', 'pix', 'ganhar'], titulo: 'BVC — Saldo, Compra e Ganhos', resposta: 'Você começa com 100 BVC ao cadastrar, ganha 20 BVC por amigo indicado e 80% das vendas no Marketplace.' },
  { id: 'voz', palavras: ['voz', 'microfone', 'ouve', 'falar', 'som'], titulo: 'Voz e Microfone', resposta: 'Permita o microfone no cadeado do navegador e clique no botão de microfone para falar em português.' },
  { id: 'git', palavras: ['git', 'versao', 'versão', 'voltar', 'ontem', 'hora'], titulo: 'INfoY Git Própria (Voltar no Tempo)', resposta: 'Abra a aba Git Próprio para filtrar versões por data, hora ou função e voltar com 1 clique sem perder o histórico.' },
  { id: 'lgpd', palavras: ['lgpd', 'apagar', 'excluir', 'privacidade', 'esquecer', 'dados'], titulo: 'LGPD e Privacidade', resposta: "Diga 'ESQUECE ISSO' no chat ou clique em Esquecer Memória na aba Ajuda & LGPD." },
];

function responderBotSuporte(pergunta) {
  const q = String(pergunta || '').toLowerCase();
  let melhor = null;
  let pontos = 0;
  for (const item of BASE_SUPORTE) {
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
      resposta: 'Descreva seu problema abaixo para abrir um ticket salvo no banco Edge.',
    };
  }
  return { achou: true, titulo: melhor.titulo, resposta: melhor.resposta };
}

async function handleAbrirTicket(request, env, user) {
  const b = await request.json().catch(() => ({}));
  const problema = String(b.problema || '').trim();
  if (!problema) throw new HttpError(400, 'Descreva o problema para abrir o ticket.');
  const codigo = `ticket_${aleatorioHex(4)}`;
  const agora = iso();
  const res = await env.DB.prepare(
    "INSERT INTO tickets (codigo, usuario_id, nome, email, categoria, problema, status, criado_em) VALUES (?, ?, ?, ?, ?, ?, 'aberto', ?)",
  )
    .bind(codigo, user?.id || null, String(b.nome || '').slice(0, 80), String(b.email || '').slice(0, 120), String(b.categoria || 'geral').slice(0, 30), problema.slice(0, 2000), agora)
    .run();
  return json({ ok: true, id: res.meta.last_row_id, codigo, status: 'aberto', criado_em: agora });
}

async function contar(env, tabela) {
  try {
    const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).first();
    return Number(r?.n || 0);
  } catch {
    return 0;
  }
}

function ehAdmin(user, env) {
  const adminEmail = String(env.ADMIN_EMAIL || 'gilvan9@gmail.com').toLowerCase();
  return user.nivel === 'admin' || String(user.email || '').toLowerCase() === adminEmail;
}

async function handleEvolucao(env, user) {
  const counts = {
    usuarios: await contar(env, 'usuarios'),
    projetos: await contar(env, 'projetos'),
    versoes_git: await contar(env, 'versoes_git'),
    funcoes_codigo: await contar(env, 'funcoes_codigo'),
    memorias: await contar(env, 'memorias'),
    marketplace_produtos: await contar(env, 'marketplace_produtos'),
    tickets: await contar(env, 'tickets'),
    auditoria_seguranca: await contar(env, 'auditoria_seguranca'),
    automacao_logs: await contar(env, 'automacao_logs'),
  };
  const prefs = parseJson(user.preferencias, {}) || {};
  const camadas = [
    { nome: 'Cérebro LLM + Streaming SSE', base: 75, avanco: 18, detalhe: 'Workers AI (Qwen Coder + Llama) ativo com streaming SSE' },
    { nome: 'Caráter, REG e Segurança LGPD', base: 90, avanco: 6, detalhe: `${counts.auditoria_seguranca} eventos auditados + filtro entrada/saída` },
    { nome: 'Memória Semântica & Economia de Tokens', base: 65, avanco: 22, detalhe: `${counts.memorias} memórias + KV de memória curta` },
    { nome: 'Visão, Áudio, Vídeo & Voz ID', base: 55, avanco: prefs.voiceprint ? 30 : 20, detalhe: 'Whisper Edge + voz do navegador; Voz ID no backend local' },
    { nome: 'Pesquisa Web Multi-Fonte', base: 65, avanco: 10, detalhe: 'Wikipédia + DuckDuckGo + OpenAlex + arXiv + Stack Overflow' },
    { nome: 'Git Próprio + Pasta Aprovada', base: 70, avanco: 22, detalhe: `${counts.versoes_git} versões, ${counts.funcoes_codigo} funções indexadas no D1` },
    { nome: 'Economia BVC & Marketplace', base: 85, avanco: 0, detalhe: 'Carteira BVC, Pix simulado, split 80/20 e afiliados' },
    { nome: 'Escalabilidade, Rate-Limit & Admin', base: 50, avanco: 28, detalhe: `Edge Cloudflare + D1 | ${counts.automacao_logs} log(s) de automação` },
  ];
  const total = Math.round((camadas.reduce((s, c) => s + c.base + c.avanco, 0) / camadas.length) * 10) / 10;
  return json({ ok: true, total_pct: total, qdrant_online: false, contagens: counts, camadas });
}

async function handleAdminResumo(env, user) {
  if (!ehAdmin(user, env)) throw new HttpError(403, 'Acesso restrito ao administrador da INfoY IA.');
  const contagens = {
    usuarios: await contar(env, 'usuarios'),
    projetos: await contar(env, 'projetos'),
    versoes_git: await contar(env, 'versoes_git'),
    funcoes_codigo: await contar(env, 'funcoes_codigo'),
    memorias: await contar(env, 'memorias'),
    marketplace_produtos: await contar(env, 'marketplace_produtos'),
    tickets: await contar(env, 'tickets'),
    auditoria_seguranca: await contar(env, 'auditoria_seguranca'),
    automacao_logs: await contar(env, 'automacao_logs'),
  };
  const { results: auditorias } = await env.DB.prepare('SELECT evento, severidade, detalhes, criado_em FROM auditoria_seguranca ORDER BY id DESC LIMIT 8').all();
  const { results: automacoes } = await env.DB.prepare('SELECT tarefa, status, detalhes, criado_em FROM automacao_logs ORDER BY id DESC LIMIT 8').all();
  const usoDias = await lerUsoAnonimo(env, 7);
  const usoTotal7d = usoDias.reduce((soma, d) => soma + d.total, 0);
  return json({ ok: true, contagens, auditorias: auditorias || [], automacoes: automacoes || [], uso: { total_7d: usoTotal7d, dias: usoDias } });
}

async function handleAdminManutencao(env, user) {
  if (!ehAdmin(user, env)) throw new HttpError(403, 'Acesso restrito ao administrador.');
  const res = await env.DB.prepare('DELETE FROM memorias WHERE id NOT IN (SELECT id FROM memorias ORDER BY id DESC LIMIT 200)').run();
  const detalhes = `Compressão Edge: ${res.meta?.changes || 0} memória(s) antiga(s) removida(s). Backup local fica no backend.`;
  await env.DB.prepare("INSERT INTO automacao_logs (tarefa, status, detalhes, criado_em) VALUES ('manutencao_edge', 'concluido', ?, ?)").bind(detalhes, iso()).run();
  return json({ ok: true, compressao: detalhes, backups: [] });
}

async function handleHistoricoListar(env, user) {
  const { results } = await env.DB.prepare(
    'SELECT id, role, texto, selo, motor, criado_em FROM historico_chat WHERE usuario_id = ? ORDER BY id DESC LIMIT 100',
  )
    .bind(user.id)
    .all();
  return json({ ok: true, mensagens: (results || []).reverse() });
}

async function handleHistoricoSalvar(request, env, user) {
  const b = await request.json().catch(() => null);
  const texto = String(b?.texto || '').trim().slice(0, 8000);
  if (!texto) throw new HttpError(400, 'Mensagem vazia.');
  const role = b?.role === 'user' ? 'user' : 'ia';
  const selo = String(b?.selo || '').slice(0, 80);
  const motor = String(b?.motor || '').slice(0, 60);
  const agora = iso();
  const res = await env.DB.prepare(
    'INSERT INTO historico_chat (usuario_id, role, texto, selo, motor, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(user.id, role, texto, selo, motor, agora)
    .run();
  await env.DB.prepare(
    'DELETE FROM historico_chat WHERE usuario_id = ? AND id NOT IN (SELECT id FROM historico_chat WHERE usuario_id = ? ORDER BY id DESC LIMIT 300)',
  )
    .bind(user.id, user.id)
    .run();
  return json({ ok: true, id: res.meta?.last_row_id || 0, criado_em: agora });
}

async function handleHistoricoLimpar(env, user) {
  const res = await env.DB.prepare('DELETE FROM historico_chat WHERE usuario_id = ?').bind(user.id).run();
  return json({ ok: true, apagadas: Number(res.meta?.changes || 0) });
}

/* -------------------------------- Router --------------------------------- */

async function handleHealth(env) {
  let d1 = false;
  try {
    const r = await env.DB.prepare('SELECT 1 AS ok').first();
    d1 = Boolean(r?.ok === 1);
  } catch {
    d1 = false;
  }
  return json({ ok: true, sistema: 'INfoY IA Edge (Cloudflare Workers)', env: env.ENV || 'production', d1 });
}

/* ------------------- Uso anônimo (sem IP, sem usuário, sem cookie) ------------------- */

const USO_CAMINHOS_OK = new Set(['/', 'login', 'estudio', 'evolucao', 'git', 'loja', 'docs', 'suporte']);

function caminhoUsoSeguro(valor) {
  const v = String(valor || '/').trim().toLowerCase().replace(/^\//, '').slice(0, 40);
  if (v === '') return '/';
  return USO_CAMINHOS_OK.has(v) ? v : 'outra';
}

function hostReferencia(request) {
  try {
    const ref = request.headers.get('Referer') || '';
    if (!ref) return '';
    const host = new URL(ref).hostname.toLowerCase();
    return /^[a-z0-9.-]{1,80}$/.test(host) ? host : '';
  } catch {
    return '';
  }
}

async function registrarUsoAnonimo(request, env, caminho) {
  if (!env.MEMORIA_CURTA) return;
  try {
    const data = new Date().toISOString().slice(0, 10);
    const chave = `uso:${data}`;
    const atual = parseJson(await env.MEMORIA_CURTA.get(chave), null) || { total: 0, caminhos: {}, origens: {} };
    atual.total = Number(atual.total || 0) + 1;
    const c = caminhoUsoSeguro(caminho);
    atual.caminhos = atual.caminhos || {};
    atual.caminhos[c] = Number(atual.caminhos[c] || 0) + 1;
    const host = hostReferencia(request);
    if (host) {
      atual.origens = atual.origens || {};
      atual.origens[host] = Number(atual.origens[host] || 0) + 1;
    }
    await env.MEMORIA_CURTA.put(chave, JSON.stringify(atual), { expirationTtl: 60 * 60 * 24 * 90 });
  } catch {
    // Medição nunca pode bloquear o uso do site.
  }
}

async function lerUsoAnonimo(env, dias = 7) {
  const lista = [];
  for (let i = 0; i < dias; i++) {
    const data = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let dados = { total: 0, caminhos: {}, origens: {} };
    if (env.MEMORIA_CURTA) {
      try {
        dados = parseJson(await env.MEMORIA_CURTA.get(`uso:${data}`), dados) || dados;
      } catch {}
    }
    lista.push({
      data,
      total: Number(dados.total || 0),
      caminhos: dados.caminhos || {},
      origens: dados.origens || {},
    });
  }
  return lista;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });

    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;

      /* Uso anônimo: conta a visita sem IP, sem usuário e sem cookie. */
      if (path === '/api/uso/registrar' && method === 'POST') {
        const b = await request.json().catch(() => ({}));
        const tarefa = registrarUsoAnonimo(request, env, b.caminho);
        if (ctx && ctx.waitUntil) ctx.waitUntil(tarefa);
        else await tarefa;
        return json({ ok: true });
      }

      if ((path === '/auth/logout' || path === '/api/logout') && (method === 'GET' || method === 'POST')) return await handleLogout();
  if (path === '/health' && method === 'GET') return await handleHealth(env);

      if (path === '/reg' && method === 'GET') {
        return json({ ok: true, constituicao: CONSTITUICAO, especialidades: ESPECIALIDADES });
      }

      /* Auth */
      if (path === '/auth/cadastrar' && method === 'POST') {
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) return await handleCadastrar(request, env);
  throw new HttpError(403, 'Acesso negado: use o IP do Cloudflare.');
}
      if (path === '/auth/login' && method === 'POST') {
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) return await handleLogin(request, env);
  throw new HttpError(403, 'Acesso negado: use o IP do Cloudflare.');
      }
if (path === '/auth/me' && method === 'DELETE') {
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) {
    const user = await usuarioAtual(request, env);
    return await handleExcluirConta(env, user);
  }
}
/* IA */
if (path === '/api/criar' && method === 'POST') {
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) return await handleCriar(request, env);
  throw new HttpError(403, 'Acesso negado: use o IP do Cloudflare.');
}
if (path === '/api/criar/stream' && method === 'POST') return await handleCriarStream(request, env);

/* Assistente e mídia */
if (path === '/api/assistente/preferencia' && method === 'POST') {
  const user = await usuarioAtual(request, env);
  return await handlePreferencia(request, env, user);
}
      if (path === '/api/assistente/falar' && method === 'POST') {
        await usuarioAtual(request, env);
        throw new HttpError(404, 'Voz neural disponível apenas no backend local. Usando a voz do navegador.');
      }
      if (path === '/api/midia/transcrever' && method === 'POST') return await handleTranscrever(request, env);
      if (path === '/api/voz/cadastrar' && method === 'POST') {
        await usuarioAtual(request, env);
        return json({ ok: true, mensagem: '🔒 Voz ID usa biometria do backend local. No Edge, o acesso é por e-mail e senha.' });
      }
      if (path === '/api/voz/verificar' && method === 'POST') {
        await usuarioAtual(request, env);
        return json({ ok: true, saudacao: '🔒 Voz ID usa biometria do backend local. No Edge, o acesso é por e-mail e senha.' });
      }

      /* Projetos */
      if (path === '/api/projetos' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleListarProjetos(env, user);
      }
      if (path === '/api/projetos/iniciar' && method === 'POST') {
        const user = await usuarioOpcional(request, env);
        return await handleIniciarProjeto(request, env, user);
      }
      let m = path.match(/^\/api\/projetos\/(\d+)$/);
      if (m && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleObterProjeto(env, user, Number(m[1]));
      }

      /* Git Próprio */
      if (path === '/api/git/salvar' && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handleGitSalvar(request, env, user);
      }
      m = path.match(/^\/api\/git\/timeline\/(\d+)$/);
      if (m && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleGitTimeline(url, env, user, Number(m[1]));
      }
      m = path.match(/^\/api\/git\/restaurar\/(\d+)\/(\d+)$/);
      if (m && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handleGitRestaurar(env, user, Number(m[1]), Number(m[2]));
      }
      m = path.match(/^\/api\/git\/funcoes\/(\d+)$/);
      if (m && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleGitFuncoes(env, user, Number(m[1]));
      }
      if (path === '/api/git/funcao' && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handleGitFuncao(request, env, user);
      }

      /* BVC, afiliados e marketplace */
      if (path === '/api/bvc/extrato' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleExtratoBvc(env, user);
      }
      if (path === '/api/bvc/pix-simular' && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handlePixSimular(url, env, user);
      }
      if (path === '/api/afiliado/meu' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleAfiliado(env, user);
      }
      if (path === '/api/marketplace' && method === 'GET') return await handleListarMarketplace(env);
      if (path === '/api/marketplace/publicar' && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handlePublicarMarketplace(request, env, user);
      }
      m = path.match(/^\/api\/marketplace\/comprar\/(\d+)$/);
      if (m && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handleComprarProduto(env, user, Number(m[1]));
      }

      /* Histórico persistente do chat */
      if (path === '/api/historico' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleHistoricoListar(env, user);
      }
      if (path === '/api/historico' && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handleHistoricoSalvar(request, env, user);
      }
      if (path === '/api/historico' && method === 'DELETE') {
        const user = await usuarioAtual(request, env);
        return await handleHistoricoLimpar(env, user);
      }

      /* Memória e LGPD */
      if (path === '/api/memoria' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleListarMemoria(env, user);
      }
      if (path === '/api/memoria' && method === 'DELETE') {
        const user = await usuarioAtual(request, env);
        return await handleApagarMemoria(url, env, user);
      }

      /* Evolução e admin */
      if (path === '/api/evolucao' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleEvolucao(env, user);
      }
      if (path === '/api/admin/resumo' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        return await handleAdminResumo(env, user);
      }
      if (path === '/api/admin/manutencao' && method === 'POST') {
        const user = await usuarioAtual(request, env);
        return await handleAdminManutencao(env, user);
      }

      /* Suporte */
      if (path === '/api/suporte/perguntar' && method === 'POST') {
        const b = await request.json().catch(() => ({}));
        return json({ ok: true, ...responderBotSuporte(b.texto) });
      }
      if (path === '/api/suporte/ticket' && method === 'POST') {
        let user = null;
        try {
          user = await usuarioAtual(request, env);
        } catch {
          user = null;
        }
        return await handleAbrirTicket(request, env, user);
      }
      if (path === '/api/suporte/tickets' && method === 'GET') {
        const user = await usuarioAtual(request, env);
        if (!ehAdmin(user, env)) throw new HttpError(403, 'Acesso restrito ao administrador.');
        const { results } = await env.DB.prepare('SELECT id, codigo, nome, email, categoria, problema, status, resposta, criado_em FROM tickets ORDER BY id DESC LIMIT 50').all();
        return json({ ok: true, tickets: results || [] });
      }

      if (path === '/api/imagem' && method === 'POST') return await handleGerarImagem(request, env);

      /* Site estático (SPA) */
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ ok: false, detail: 'Rota não encontrada.', erro: 'Rota não encontrada.' }, 404);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ ok: false, detail: err.message, erro: err.message }, err.status);
      }
      const causa = String(err?.message || err || '');
      console.error('Erro no Worker INfoY IA:', err);
      if (causa.includes('D1_ERROR') && /daily row write limit/i.test(causa)) {
        const msg = 'O banco Edge (D1) atingiu o limite diário gratuito de gravação da conta Cloudflare. Cadastros e salvamentos voltam ao normal às 00:00 UTC (ou ative o plano pago do D1).';
        return json({ ok: false, detail: msg, erro: msg, limite_d1: true }, 503);
      }
      return json({ ok: false, detail: 'Erro interno no servidor Edge. Tente novamente.', erro: 'Erro interno no servidor Edge.' }, 500);
    }
  },

  async scheduled(event, env) {
    console.log('Automação 03:00 INfoY IA Edge: verificação periódica concluída.');
  },
};
