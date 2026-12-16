const PESQUISA_CODIGO_RE = /\b(python|javascript|typescript|react|vue|node|html|css|api|sql|git|docker|linux|java|c\+\+|c#|php|erro|bug|função|funcao|código|codigo|programação|programacao|biblioteca|framework)\b/i;
const PESQUISA_CIENCIA_RE = /\b(estudo|estudos|pesquisa|pesquisas|artigo|artigos|paper|ciência|ciencia|científico|cientifico|acadêmico|academico|universidade|saúde|saude|medicina|física|fisica|química|quimica|biologia|história|historia|filosofia|economia|direito|lei|matemática|matematica|astronomia|tecnologia)\b/i;

async function buscarJson(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

async function buscarTexto(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return '';
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return '';
  }
}

async function buscarWikipedia(q, limite) {
  const data = await buscarJson(`https://pt.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=${limite}&srsearch=${encodeURIComponent(q)}`);
  const itens = data?.query?.search || [];
  return itens.slice(0, limite).map((item) => ({
    titulo: item.title || '',
    resumo: String(item.snippet || '').replace(/<[^>]+>/g, '').trim(),
    url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(String(item.title || '').replace(/ /g, '_'))}`,
  }));
}

async function buscarDdg(q) {
  const data = await buscarJson(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`);
  if (!data?.AbstractText) return [];
  return [{
    titulo: data.Heading || 'DuckDuckGo',
    resumo: String(data.AbstractText).slice(0, 280),
    url: data.AbstractURL || 'https://duckduckgo.com',
  }];
}

async function buscarStackOverflow(q, limite) {
  const data = await buscarJson(`https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=${limite}&q=${encodeURIComponent(q)}`);
  return (data?.items || []).slice(0, limite).map((item) => ({
    titulo: String(item.title || '').replace(/<[^>]+>/g, '').trim(),
    resumo: `Pergunta no Stack Overflow com ${Number(item.answer_count || 0)} resposta(s), nota ${Number(item.score || 0)}.`,
    url: item.link || 'https://stackoverflow.com',
  }));
}

async function buscarOpenAlex(q, limite) {
  const data = await buscarJson(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=${limite}`);
  return (data?.results || []).slice(0, limite).map((item) => {
    const inv = item.abstract_inverted_index || {};
    const palavras = [];
    for (const [palavra, posicoes] of Object.entries(inv)) {
      for (const pos of posicoes || []) palavras.push([pos, palavra]);
    }
    palavras.sort((a, b) => a[0] - b[0]);
    const resumo = palavras.map(([, p]) => p).join(' ').slice(0, 280) || `Publicação científica de ${item.publication_year || 'ano não informado'}.`;
    return { titulo: item.title || 'OpenAlex', resumo, url: item.doi || item.id || 'https://openalex.org' };
  });
}

async function buscarArxiv(q, limite) {
  const xml = await buscarTexto(`https://export.arxiv.org/api/query?search_query=${encodeURIComponent(`all:${q}`)}&max_results=${limite}`);
  if (!xml) return [];
  const fontes = [];
  for (const entry of xml.match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    const titulo = (entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const resumo = (entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || '';
    const url = (entry.match(/<id>([\s\S]*?)<\/id>/) || [])[1] || 'https://arxiv.org';
    const limpo = titulo.replace(/\s+/g, ' ').trim();
    if (limpo) fontes.push({ titulo: limpo, resumo: resumo.replace(/\s+/g, ' ').trim().slice(0, 280), url: url.trim() });
  }
  return fontes.slice(0, limite);
}

export async function pesquisarWebReal(consulta) {
  const q = String(consulta || '')
    .replace(/\b(pesquise|pesquisa|busque|buscar|o que é|o que e|quem é|quem e|sobre|me diga|em \d+ frases?|por favor|na web|fontes?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!q) return [];
  const tarefas = [buscarWikipedia(q, 2), buscarDdg(q)];
  if (PESQUISA_CODIGO_RE.test(q)) tarefas.push(buscarStackOverflow(q, 2));
  if (PESQUISA_CIENCIA_RE.test(q)) tarefas.push(buscarOpenAlex(q, 2), buscarArxiv(q, 2));
  const resultados = await Promise.allSettled(tarefas);
  const listas = resultados.filter((r) => r.status === 'fulfilled' && Array.isArray(r.value) && r.value.length).map((r) => r.value);
  const fontes = [];
  for (let i = 0; fontes.length < 4 && listas.some((lista) => i < lista.length); i++) {
    for (const lista of listas) {
      if (i < lista.length && fontes.length < 4) fontes.push(lista[i]);
    }
  }
  return fontes;
}
