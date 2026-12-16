// Cliente de linha de comando para conversar com a INfoY IA.
// Uso:
//   node scripts/chat_infoy.mjs "crie uma landing page de vendas"
//   echo "pesquise sobre python" | node scripts/chat_infoy.mjs
// Variáveis opcionais:
//   INFOY_URL   (padrão: http://127.0.0.1:43129)
//   INFOY_EMAIL, INFOY_SENHA (padrão local: gilvan9@gmail.com / 123456)
//   INFOY_OUT   arquivo de saída do HTML gerado (padrão: tmp/infoy-output.html)

import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
let outPath = process.env.INFOY_OUT || 'tmp/infoy-output.html';
let baseUrl = (process.env.INFOY_URL || 'http://127.0.0.1:43129').replace(/\/$/, '');
const pedacosPrompt = [];

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--out' && args[i + 1]) {
    outPath = args[++i];
  } else if (a.startsWith('--out=')) {
    outPath = a.slice(6);
  } else if (a === '--url' && args[i + 1]) {
    baseUrl = args[++i].replace(/\/$/, '');
  } else if (a.startsWith('--url=')) {
    baseUrl = a.slice(6).replace(/\/$/, '');
  } else {
    pedacosPrompt.push(a);
  }
}

let prompt = pedacosPrompt.join(' ').trim();
if (!prompt && !process.stdin.isTTY) {
  prompt = fs.readFileSync(0, 'utf8').trim();
}
if (!prompt) {
  console.error('Uso: node scripts/chat_infoy.mjs "seu pedido" [--out caminho.html] [--url URL]');
  process.exit(1);
}

const isLocal = /^(http:\/\/)?(127\.0\.0\.1|localhost)(:|\/|$)/.test(baseUrl);
const email = process.env.INFOY_EMAIL || (isLocal ? 'gilvan9@gmail.com' : '');
const senha = process.env.INFOY_SENHA || (isLocal ? '123456' : '');
if (!email || !senha) {
  console.error('Defina INFOY_EMAIL e INFOY_SENHA para usar o servidor remoto.');
  process.exit(1);
}

async function login() {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identificador: email, senha }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.erro || data.detail || `Falha no login (${res.status})`);
  const cookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean);
  const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('Login sem cookie de sessão.');
  return { cookie, usuario: data.usuario };
}

async function perguntar(cookie, texto) {
  const res = await fetch(`${baseUrl}/api/criar/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ pedido: texto }),
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.erro || err.detail || `Falha ao pedir (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resposta = '';
  let codigo = null;
  let fontes = [];
  let selo = '';
  let motor = '';
  let projetoId = null;

  const processar = (evento) => {
    if (evento.tipo === 'status' && evento.mensagem) {
      console.error(`• ${evento.mensagem}`);
    } else if (evento.tipo === 'token') {
      resposta += evento.texto || '';
    } else if (evento.tipo === 'fim') {
      resposta = evento.resposta || resposta;
      codigo = evento.codigo || null;
      fontes = evento.fontes_web || [];
      selo = evento.selo || '';
      motor = evento.motor_usado || '';
      projetoId = evento.projeto_id || null;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocos = buffer.split('\n\n');
    buffer = blocos.pop() || '';
    for (const bloco of blocos) {
      const linha = bloco.split('\n').find((l) => l.startsWith('data: '));
      if (!linha) continue;
      try {
        processar(JSON.parse(linha.slice(6)));
      } catch {
        // Ignora evento incompleto
      }
    }
  }
  return { resposta, codigo, fontes, selo, motor, projetoId };
}

try {
  const { cookie } = await login();
  const r = await perguntar(cookie, prompt);
  console.log(r.resposta || '(sem resposta)');
  if (r.selo || r.motor) console.log(`\n[${r.selo || 'sem selo'}${r.motor ? ` • ${r.motor}` : ''}]`);
  if (r.fontes.length) {
    console.log('\nFontes:');
    for (const f of r.fontes) console.log(`- ${f.titulo}: ${f.url}`);
  }
  if (r.codigo) {
    const destino = path.resolve(outPath);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, r.codigo, 'utf8');
    console.log(`\nCódigo salvo em: ${destino}`);
  }
  if (r.projetoId) console.log(`Projeto: ${r.projetoId}`);
} catch (err) {
  console.error(`Erro: ${err.message}`);
  process.exit(1);
}
