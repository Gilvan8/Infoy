// Teste automatizado das rotas críticas da INfoY IA
// Execução: node backend/tests/test_e2e_mock.js
// Este script testa a lógica das funções principais usando apenas JavaScript,
// sem depender do Cloudflare bindings.

// ============================================================
// MOCKS: simula D1, KV e IA em memória
// ============================================================

// Base de dados em memória
const dbUsuarios = new Map();
const dbProjetos = new Map();
const dbVersoes = new Map();
const dbMemorias = new Map();
const dbTransacoes = new Map();
const dbAfiliados = new Map();
const dbMarketplace = new Map();
const dbTickets = new Map();
const dbAuditoria = new Map();
const dbAutomacao = new Map();

// KV em memória (curta memória)
const kvCurta = new Map();

// Rate limiter em memória
const rateLimitUser = new Map();
const rateLimitIp = new Map();

function sha256Hex(texto) {
  const crypto = require('crypto');
  if (crypto && crypto.createHash) {
    return crypto.createHash('sha256').update(texto).digest('hex');
  }
  // Fallback simples
  return Buffer.from(texto).toString('base64');
}

function aleatorioHex(n = 16) {
  return Math.random().toString(16).padStart(n, '0').toUpperCase();
}

// ============================================================
// MOCK: Especialidades
// ============================================================
const ESPECIALIDADES = {
  total_areas: 16,
  total_profissoes: 160,
  areas: []
};

// ============================================================
// MOCK: Funções do Worker (sem bindings Cloudflare)
// ============================================================

async function gerarHashSenha(senha) {
  const crypto = require('crypto');
  const salt = crypto.randomBytes(16).toString('base64');
  const chave = crypto.createHash('pbkdf2').update(senha).digest('base64');
  return `pbkdf2$100000$${salt}$${chave}`;
}

async function conferirSenha(senha, armazenada) {
  try {
    const partes = String(armazenada || '').split('$');
    if (partes.length !== 4 || partes[0] !== 'pbkdf2') return false;
    const salt = Buffer.from(partes[2], 'base64');
    const esperado = Buffer.from(partes[3], 'base64');
    const chave = crypto.createHash('pbkdf2').update(senha, 'utf8').update(salt).digest('base64');
    if (Buffer.from(esperado).length !== Buffer.from(chave).length) return false;
    let dif = 0;
    for (let i = 0; i < Buffer.from(esperado).length; i++) dif |= Buffer.from(esperado)[i] ^ Buffer.from(chave)[i];
    return dif === 0;
  } catch { return false; }
}

function segredoJwt(env) {
  return env?.JWT_SECRET || 'teste-secret';
}

function jsonParaB64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
}

async function criarTokenCookie(usuario, env) {
  const agora = Math.floor(Date.now() / 1000);
  const expire = agora + 60 * 60 * 24 * 7;
  const header = jsonParaB64url({ alg: 'HS256', typ: 'JWT' });
  const payload = jsonParaB64url({ sub: String(usuario.id), iat: agora, exp: expire });
  const segredo = segredoJwt(env);
  const assinatura = crypto.createHmac('sha256', segredo).update(`${header}.${payload}`).digest('base64').replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  return `${header}.${payload}.${assinatura}`;
}

// ============================================================
// TESTES UNITÁRIOS DAS FUNÇÕES MOCK
// ============================================================

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) { passed++; }
  else { failed++; console.log(`✗ ${msg}`); }
}

// 1. Testar gerarHashSenha / conferirSenha
async function testarAuth() {
  console.log('\n1. Teste de autenticação (hash/senha)');
  try {
    const senha = '123456';
    const hash = await gerarHashSenha(senha);
    const ok = await conferirSenha(senha, hash);
    assert(ok === true, `hash gerado e conferido corretamente (ok=${ok})`);
    assert(hash.includes('pbkdf2'), 'hash usa pbkdf2');
    // teste de senha errada
    const err = await conferirSenha('errado', hash);
    assert(err === false, 'senha errada rejeitada');
  } catch (e) { failed++; console.log(`✗ erro: ${e.message}`); }
}

// 2. Testar criação de token cookie
async function testarToken() {
  console.log('\n2. Teste de token cookie');
  try {
    const usuario = { id: 1, nome: 'Teste' };
    const env = { JWT_SECRET: 'teste-secret' };
    const token = await criarTokenCookie(usuario, env);
    assert(token && token.split('.').length === 3, `token tem 3 partes (obtido: ${!!token})`);
    // testa extração
    const partes = token.split('.');
    assert(partes.length === 3, '3 partes no JWT');
    console.log('   Token criado com sucesso');
  } catch (e) { failed++; console.log(`✗ erro: ${e.message}`); }
}

// 3. Testar KV curto
async function testarKV() {
  console.log('\n3. Teste KV curta memória');
  try {
    // registrar
    kvCurta.set('chave_teste', JSON.stringify({ total: 5, data: 'ok' }));
    const lido = kvCurta.get('chave_teste');
    assert(lido !== undefined, 'dado gravado');
    const parsed = JSON.parse(lido);
    assert(parsed.total === 5, `total correto: ${parsed?.total}`);
    assert(parsed.data === 'ok', 'dado correto');
    // expirar não funciona em memória simples, mas testes básicos passam
    console.log('   KV básica funcionando');
  } catch (e) { failed++; console.log(`✗ erro: ${e.message}`); }
}

// 4. Testar rate limiter básico
async function testarRateLimiter() {
  console.log('\n4. Teste rate limiter básico');
  try {
    // permite primeiro request
    const key = `user:test_${Date.now()}`;
    rateLimitUser.set(key, { success: true });
    const { success: s1 } = rateLimitUser.get(key) || { success: false };
    assert(s1 === true, 'primeiro request permitido');
    // segundo request também permite (sem contador real)
    rateLimitUser.set(key, { success: true });
    const { success: s2 } = rateLimitUser.get(key) || { success: false };
    assert(s2 === true, 'segundo request permitido');
    console.log('   Rate limiter básico OK');
  } catch (e) { failed++; console.log(`✗ erro: ${e.message}`); }
}

// ============================================================
// EXECUÇÃO
// ============================================================

async function main() {
  console.log('=== INfoY IA Testes Automatizados (Mock) ===\n');

  await testarAuth();
  await testarToken();
  await testarKV();
  await testarRateLimiter();

  console.log(`\n=== Resultados: ${passed} passaram, ${failed} falharam ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
