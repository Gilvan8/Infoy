// Token is stored in httpOnly cookie; browser sends it automatically on same-site requests.
// Frontend does NOT store the token in localStorage.

function textoServidor(data) {
  for (const campo of ['detail', 'erro', 'message', 'mensagem']) {
    const valor = data?.[campo];
    if (typeof valor === 'string' && valor.trim()) return valor.trim();
  }
  return '';
}

function mensagemErro(data, status) {
  // Causa real do servidor tem prioridade. O limite do D1 chega longo; mostre curto.
  if (data?.limite_d1) {
    return 'Banco cheio hoje (limite D1). Tente após 00:00 UTC.';
  }
  const servidor = textoServidor(data);
  if (servidor) {
    // Mantém textos curtos em pt-BR, sem cortar a causa no meio da frase se possível.
    const curto = servidor.replace(/\s+/g, ' ').trim();
    return curto.length > 180 ? `${curto.slice(0, 177).trimEnd()}...` : curto;
  }
  // Só usa o texto por código quando o servidor não mandou causa.
  switch (status) {
    case 400: return 'Dados inválidos. Verifique os campos.';
    case 401: return 'Faça login para continuar.';
    case 403: return 'Acesso negado.';
    case 404: return 'Não encontrado.';
    case 429: return 'Muitas tentativas. Aguarde 1 minuto.';
    case 500: return 'Erro no servidor. Tente de novo.';
    case 503: return 'Serviço indisponível. Tente mais tarde.';
    default: return `Erro ${status}. Tente de novo.`;
  }
}

function corpoParaEnvio(corpo) {
  if (corpo === undefined || corpo === null || corpo === '') return undefined;
  // Chamadores antigos já passam JSON.stringify(...). Evita duplo JSON (que gerava 400).
  return typeof corpo === 'string' ? corpo : JSON.stringify(corpo);
}

export async function apiFetch(path, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      body: corpoParaEnvio(options.body),
      credentials: 'include',
      keepalive: options.keepalive === true,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error('Sem ligação com o servidor. Verifique a internet.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(mensagemErro(data, res.status));
  }
  return data;
}

export async function apiStream(path, body, onEvento, signal) {
  // Cookie é enviado automaticamente pelo navegador; corpo aceita objeto ou JSON pronto.
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: corpoParaEnvio(body),
      signal,
      credentials: 'include',
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error('Sem ligação com o servidor. Verifique a internet.');
  }
  if (!res.ok || !res.body) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(mensagemErro(errData, res.status));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (signal && signal.aborted) {
      reader.cancel();
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const partes = buffer.split('\n\n');
    buffer = partes.pop() || '';
    for (const bloco of partes) {
      const linha = bloco.split('\n').find((l) => l.startsWith('data: '));
      if (!linha) continue;
      try {
        onEvento(JSON.parse(linha.slice(6)));
      } catch {
        // Ignora evento parcial malformado
      }
    }
  }
}
