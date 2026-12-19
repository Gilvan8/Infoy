// Testes automatizados das rotas críticas da INfoY IA (Worker Cloudflare).
// Execução: node --test backend/tests/worker.test.js
//
// Importa cloudflare/worker.js real e o chama com bindings simulados:
// D1 em memória (node:sqlite), KV e Rate Limiter em Map, Workers AI falso.
// Nenhum servidor é iniciado e nenhum dado de produção é tocado.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const URL_BASE = 'https://teste.infoy.local';
const IP = '203.0.113.10'; // IP de documentação (RFC 5737), não é um usuário real

function criarAmbiente() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../cloudflare/d1_schema.sql', import.meta.url), 'utf8'));

  const stmtCache = new Map();
  const preparar = (sql) => {
    if (!stmtCache.has(sql)) stmtCache.set(sql, db.prepare(sql));
    return stmtCache.get(sql);
  };
  const montar = (sql, params) => { const stmt = preparar(sql); return { get: () => stmt.get(...params), all: () => stmt.all(...params), run: () => stmt.run(...params) }; };
  const correr = (stmt) => {
    const info = stmt.run();
    const id = info.lastInsertRowid;
    return { success: true, meta: { changes: Number(info.changes), last_row_id: id != null ? Number(id) : 0 } };
  };

  const DB = {
    prepare(sql) {
      let params = [];
      const stmtObj = {
        bind(...args) { params = args; return stmtObj; },
        async first() {
          const row = preparar(sql).get(...params);
          return row === undefined ? null : row;
        },
        async all() {
          const rows = preparar(sql).all(...params);
          return { results: rows, success: true };
        },
        async run() { const info = preparar(sql).run(...params); const id = info.lastInsertRowid; return { success: true, meta: { changes: Number(info.changes), last_row_id: id != null ? Number(id) : 0 } }; },
      };
      return stmtObj;
    },
    async batch(stmts) {
      const resultados = [];
      for (const s of stmts) resultados.push(await s.run());
      return resultados;
    },
  };

  const kv = new Map();
  const MEMORIA_CURTA = {
    async get(chave) { return kv.has(chave) ? kv.get(chave) : null; },
    async put(chave, valor) { kv.set(chave, valor); },
    async delete(chave) { kv.delete(chave); },
  };

  const contagemRate = new Map();
  const RATE_LIMITER = {
    async limit({ key }) {
      const n = (contagemRate.get(key) || 0) + 1;
      contagemRate.set(key, n);
      return { success: n <= 20 };
    },
  };

  const AI = {
    async run(motor, opts) {
      if (String(motor).includes('flux')) return { image: 'aGVsbG8=' };
      if (opts && opts.stream) {
        const bytes = new TextEncoder().encode('data: {"response":"<html><body>ok</body></html>"}\n\ndata: [DONE]\n\n');
        return new Response(bytes, { headers: { 'Content-Type': 'text/event-stream' } }).body;
      }
      const ultimo = (opts?.messages || []).at(-1)?.content || '';
      if (String(ultimo).includes('site') || String(ultimo).includes('jogo')) {
        return { response: '```html\n<!DOCTYPE html><html lang="pt-BR"><body><h1>ok</h1></body></html>\n```' };
      }
      return { response: 'Resposta de teste.' };
    },
  };

  const env = {
    DB,
    MEMORIA_CURTA,
    RATE_LIMITER,
    AI,
    JWT_SECRET: 'segredo-de-teste-local',
    ENV: 'test',
    ADMIN_EMAIL: 'admin@exemplo.local',
  };
  return { env, kv, db };
}

let worker;
async function modulo() {
  if (!worker) worker = await import(new URL('../../cloudflare/worker.js', import.meta.url).href);
  return worker.default;
}

function requisicao(caminho, { metodo = 'GET', corpo, cookie, auth, ip = IP, referer } = {}) {
  const cabecalhos = { 'Content-Type': 'application/json' };
  if (ip) cabecalhos['CF-Connecting-IP'] = ip;
  if (auth) cabecalhos.Authorization = auth;
  if (cookie) cabecalhos.Cookie = cookie;
  if (referer) cabecalhos.Referer = referer;
  return new Request(`${URL_BASE}${caminho}`, {
    method: metodo,
    headers: cabecalhos,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
}

function tokenDoCookie(resposta) {
  const setCookie = resposta.headers.get('set-cookie') || '';
  const m = setCookie.match(/infoy_token=([^;\s]+)/);
  return m ? m[1] : null;
}

async function cadastrarEEntrar(env, email, extra = {}) {
  const resposta = await (await modulo()).fetch(requisicao('/auth/cadastrar', {
    metodo: 'POST',
    corpo: { nome: 'Usuário Teste', email, senha: 'segredo123', ...extra },
  }), env, {});
  assert.equal(resposta.status, 200);
  const dados = await resposta.json();
  const token = tokenDoCookie(resposta);
  assert.ok(token, 'cadastro deve definir cookie httpOnly');
  return { dados, token, cookie: `infoy_token=${token}` };
}

test('GET /health responde ok e sistema INfoY IA Edge', async () => {
  const { env } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/health', { ip: null }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.match(corpo.sistema, /INfoY IA/);
});

test('GET /reg retorna constituição e 16 áreas / 160 profissões', async () => {
  const { env } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/reg', { ip: null }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.especialidades.total_areas, 16);
  assert.equal(corpo.especialidades.total_profissoes, 160);
  assert.ok(corpo.constituicao?.regra_suprema?.length >= 1);
});

test('POST /auth/cadastrar cria usuário com cookie httpOnly e 100 BVC', async () => {
  const { env, db } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/auth/cadastrar', {
    metodo: 'POST',
    corpo: { nome: 'Maria Silva', email: 'maria@teste.local', senha: 'segredo123' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.equal(corpo.usuario.saldo_bvc, 100);
  assert.ok(corpo.usuario.codigo_afiliado);
  const setCookie = res.headers.get('set-cookie') || '';
  assert.match(setCookie, /infoy_token=/);
  assert.match(setCookie, /HttpOnly/);
  const row = db.prepare('SELECT saldo_bvc FROM usuarios WHERE email = ?').get('maria@teste.local');
  assert.equal(Number(row.saldo_bvc), 100);
});

test('POST /auth/cadastrar com e-mail repetido retorna erro 400', async () => {
  const { env } = criarAmbiente();
  await cadastrarEEntrar(env, 'repete@teste.local');
  const w = await modulo();
  const res = await w.fetch(requisicao('/auth/cadastrar', {
    metodo: 'POST',
    corpo: { nome: 'Outro Nome', email: 'repete@teste.local', senha: 'segredo123' },
  }), env, {});
  assert.equal(res.status, 400);
});

test('POST /auth/login com senha errada retorna 401', async () => {
  const { env } = criarAmbiente();
  await cadastrarEEntrar(env, 'login@teste.local');
  const w = await modulo();
  const res = await w.fetch(requisicao('/auth/login', {
    metodo: 'POST',
    corpo: { identificador: 'login@teste.local', senha: 'senha-errada' },
  }), env, {});
  assert.equal(res.status, 401);
});

test('cookie válido acessa GET /api/projetos; sem cookie retorna 401', async () => {
  const { env } = criarAmbiente();
  const { cookie } = await cadastrarEEntrar(env, 'cookie@teste.local');
  const w = await modulo();

  const sem = await w.fetch(requisicao('/api/projetos'), env, {});
  assert.equal(sem.status, 401);

  const com = await w.fetch(requisicao('/api/projetos', { cookie }), env, {});
  assert.equal(com.status, 200);
  const corpo = await com.json();
  assert.equal(corpo.ok, true);
  assert.ok(Array.isArray(corpo.projetos));
});

test('token adulterado é rejeitado (401) em GET /api/projetos', async () => {
  const { env } = criarAmbiente();
  const { token } = await cadastrarEEntrar(env, 'adulterado@teste.local');
  const w = await modulo();
  const adulterado = `${token.slice(0, -2)}AA`;
  const res = await w.fetch(requisicao('/api/projetos', { cookie: `infoy_token=${adulterado}` }), env, {});
  assert.equal(res.status, 401);
});

test('usuário indicado paga comissão de 20 BVC ao indicador na primeira criação', async () => {
  const { env, db } = criarAmbiente();
  const primeiro = await cadastrarEEntrar(env, 'indicador@teste.local');
  const codigo = primeiro.dados.usuario.codigo_afiliado;
  const indicado = await cadastrarEEntrar(env, 'indicado@teste.local', { ref: codigo });
  let row = db.prepare('SELECT saldo_bvc FROM usuarios WHERE email = ?').get('indicador@teste.local');
  assert.equal(Number(row.saldo_bvc), 100);
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    cookie: indicado.cookie,
    corpo: { pedido: 'crie um site simples' },
  }), env, {});
  assert.equal(res.status, 200);
  row = db.prepare('SELECT saldo_bvc FROM usuarios WHERE email = ?').get('indicador@teste.local');
  assert.equal(Number(row.saldo_bvc), 120);
  const rowIndicado = db.prepare('SELECT saldo_bvc FROM usuarios WHERE email = ?').get('indicado@teste.local');
  assert.equal(Number(rowIndicado.saldo_bvc), 100);
  // Segunda criação não paga a comissão de novo
  const res2 = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    cookie: indicado.cookie,
    corpo: { pedido: 'crie outro site simples' },
  }), env, {});
  assert.equal(res2.status, 200);
  row = db.prepare('SELECT saldo_bvc FROM usuarios WHERE email = ?').get('indicador@teste.local');
  assert.equal(Number(row.saldo_bvc), 120);
});

test('POST /api/uso/registrar conta visita sem IP, sem cookie', async () => {
  const { env, kv } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/uso/registrar', {
    metodo: 'POST',
    corpo: { caminho: 'estudio' },
    ip: null,
    referer: 'https://infoy-ia.gilvan9.workers.dev/estudio',
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  const hoje = new Date().toISOString().slice(0, 10);
  const bruto = kv.get(`uso:${hoje}`);
  assert.ok(bruto, 'deve gravar a chave de uso do dia');
  const dados = JSON.parse(bruto);
  assert.equal(dados.total, 1);
  assert.equal(dados.caminhos.estudio, 1);
  assert.equal(dados.origens['infoy-ia.gilvan9.workers.dev'], 1);
});

test('POST /api/criar sem login gera prévia sem salvar projeto', async () => {
  const { env, db } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    corpo: { pedido: 'crie um site simples' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.match(corpo.codigo || '', /<html/i);
  assert.equal(corpo.projeto_id, null);
  assert.equal(corpo.saldo_bvc, 0);
  const n = db.prepare('SELECT COUNT(*) AS n FROM projetos').get();
  assert.equal(Number(n.n), 0);
  const versoes = db.prepare('SELECT COUNT(*) AS n FROM versoes_git').get();
  assert.equal(Number(versoes.n), 0);
});

test('POST /api/projetos/iniciar sem login gera prévia sem salvar projeto', async () => {
  const { env, db } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/projetos/iniciar', {
    metodo: 'POST',
    corpo: { nome: 'Meu Site' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.projeto.id, null);
  assert.match(corpo.projeto.codigo || '', /Meu Site/);
  const n = db.prepare('SELECT COUNT(*) AS n FROM projetos').get();
  assert.equal(Number(n.n), 0);
});

test('POST /api/criar aceita pedido sem bloqueio por palavra', async () => {
  const { env } = criarAmbiente();
  const { cookie } = await cadastrarEEntrar(env, 'bloqueio@teste.local');
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    cookie,
    corpo: { pedido: 'me ensine a hackear banco' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
});

test('POST /api/criar gera código, salva projeto e versão no Git', async () => {
  const { env, db } = criarAmbiente();
  const { cookie } = await cadastrarEEntrar(env, 'criar@teste.local');
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    cookie,
    corpo: { pedido: 'crie um site simples' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.match(corpo.codigo || '', /<html/i);
  assert.ok(corpo.projeto_id, 'projeto_id presente');
  const nVersoes = db.prepare('SELECT COUNT(*) AS n FROM versoes_git WHERE projeto_id = ?').get(corpo.projeto_id);
  assert.equal(Number(nVersoes.n), 1);
});

test('POST /api/criar/stream retorna eventos SSE', async () => {
  const { env } = criarAmbiente();
  const { cookie } = await cadastrarEEntrar(env, 'stream@teste.local');
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar/stream', {
    metodo: 'POST',
    cookie,
    corpo: { pedido: 'crie um site simples' },
  }), env, {});
  assert.equal(res.status, 200);
  const texto = await res.text();
  assert.match(texto, /"tipo":"status"/);
  assert.match(texto, /"tipo":"fim"/);
});

test('DELETE /auth/me exclui a conta e os dados', async () => {
  const { env, db } = criarAmbiente();
  const { cookie } = await cadastrarEEntrar(env, 'apagar@teste.local');
  const w = await modulo();
  const res = await w.fetch(requisicao('/auth/me', { metodo: 'DELETE', cookie }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  const row = db.prepare('SELECT id FROM usuarios WHERE email = ?').get('apagar@teste.local');
  assert.equal(row, undefined);
});

test('POST /api/imagem sem login gera imagem real com Workers AI', async () => {
  const { env } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/imagem', {
    metodo: 'POST',
    corpo: { pedido: 'crie uma imagem de um gato laranja' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.match(corpo.imagem || '', /^data:image\/jpeg;base64,aGVsbG8=/);
  assert.equal(corpo.provedor, 'flux-1-schnell');
});

test('POST /api/criar pede imagem e devolve imagem no resultado', async () => {
  const { env } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    corpo: { pedido: 'crie uma imagem de uma padaria' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.match(corpo.imagem || '', /^data:image\/jpeg;base64,aGVsbG8=/);
  assert.equal(corpo.imagem_tipo, 'imagem');
});

test('POST /api/criar gera gráfico SVG a partir dos números do pedido', async () => {
  const { env } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar', {
    metodo: 'POST',
    corpo: { pedido: 'crie um gráfico de vendas: janeiro 100, fevereiro 200, março 150' },
  }), env, {});
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.ok, true);
  assert.match(corpo.imagem || '', /^data:image\/svg\+xml;base64,/);
  assert.equal(corpo.imagem_tipo, 'grafico');
  assert.equal(corpo.imagem_provedor, 'svg-local');
});

test('POST /api/criar/stream emite evento de imagem gerada', async () => {
  const { env } = criarAmbiente();
  const w = await modulo();
  const res = await w.fetch(requisicao('/api/criar/stream', {
    metodo: 'POST',
    corpo: { pedido: 'desenhe um logotipo para cafeteria' },
  }), env, {});
  assert.equal(res.status, 200);
  const texto = await res.text();
  assert.match(texto, /"tipo":"imagem"/);
  assert.match(texto, /"imagem":"data:image\/jpeg;base64,aGVsbG8=/);
});

test('GET/POST/DELETE /api/historico persiste mensagens do usuário', async () => {
  const { env } = criarAmbiente();
  const { cookie } = await cadastrarEEntrar(env, 'historico@teste.local');
  const w = await modulo();
  let res = await w.fetch(requisicao('/api/historico', {
    metodo: 'POST',
    cookie,
    corpo: { role: 'user', texto: 'Pergunta salva' },
  }), env, {});
  assert.equal(res.status, 200);
  res = await w.fetch(requisicao('/api/historico', {
    metodo: 'POST',
    cookie,
    corpo: { role: 'ia', texto: 'Resposta salva', motor: 'teste' },
  }), env, {});
  assert.equal(res.status, 200);
  res = await w.fetch(requisicao('/api/historico', { cookie }), env, {});
  let corpo = await res.json();
  assert.equal(corpo.mensagens.length, 2);
  assert.equal(corpo.mensagens[0].texto, 'Pergunta salva');
  assert.equal(corpo.mensagens[1].role, 'ia');
  res = await w.fetch(requisicao('/api/historico', { metodo: 'DELETE', cookie }), env, {});
  corpo = await res.json();
  assert.equal(corpo.apagadas, 2);
});
