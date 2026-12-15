import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function GitTimelineTab({ projetos, onRestoreCode }) {
  const [projetoId, setProjetoId] = useState(projetos[0]?.id || '');
  const [versoes, setVersoes] = useState([]);
  const [funcoes, setFuncoes] = useState([]);
  const [funcaoNome, setFuncaoNome] = useState('');
  const [funcaoCodigo, setFuncaoCodigo] = useState('');
  const [dataDia, setDataDia] = useState('');
  const [hora, setHora] = useState('');
  const [busca, setBusca] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!projetoId && projetos.length > 0) setProjetoId(projetos[0].id);
  }, [projetos, projetoId]);

  async function carregar() {
    if (!projetoId) return;
    const qs = new URLSearchParams();
    if (dataDia) qs.set('data_dia', dataDia);
    if (hora) qs.set('hora', hora);
    if (busca) qs.set('busca', busca);
    const [d, f] = await Promise.all([
      apiFetch(`/api/git/timeline/${projetoId}?${qs.toString()}`),
      apiFetch(`/api/git/funcoes/${projetoId}`),
    ]);
    setVersoes(d.versoes || []);
    const listaFn = f.funcoes || [];
    setFuncoes(listaFn);
    if (listaFn.length > 0 && !funcaoNome) {
      setFuncaoNome(listaFn[0].nome_funcao);
      setFuncaoCodigo(listaFn[0].codigo_funcao);
    }
  }

  useEffect(() => {
    carregar();
  }, [projetoId]);

  async function restaurar(v) {
    const res = await apiFetch(`/api/git/restaurar/${projetoId}/${v.id}`, { method: 'POST' });
    setMsg(`↩️ Restaurado para v${v.numero_versao} (${v.hora_texto}). Nova versão v${res.versao.numero_versao} criada sem apagar o histórico.`);
    const html = v.arquivos?.['index.html'] || '';
    if (html) onRestoreCode(html);
    carregar();
  }

  async function salvarFuncaoModular(e) {
    e.preventDefault();
    if (!projetoId || !funcaoNome.trim() || !funcaoCodigo.trim()) return;
    const res = await apiFetch('/api/git/funcao', {
      method: 'POST',
      body: JSON.stringify({
        projeto_id: Number(projetoId),
        nome_funcao: funcaoNome.trim(),
        codigo_funcao: funcaoCodigo,
        arquivo: 'index.html',
      }),
    });
    setMsg(`🔧 Função ${res.funcao}() atualizada (v${res.versao_funcao}) e salva na linha do tempo v${res.git.numero_versao}!`);
    carregar();
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="glass" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 12px', color: 'var(--orange)' }}>💾 INfoY Git Própria — Linha do Tempo & Edição Modular</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <select className="input-dark" value={projetoId} onChange={(e) => { setProjetoId(e.target.value); setFuncaoNome(''); setFuncaoCodigo(''); }}>
            {projetos.length === 0 && <option value="">Nenhum projeto salvo ainda</option>}
            {projetos.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.id} — {p.nome}
              </option>
            ))}
          </select>
          <input className="input-dark" type="date" value={dataDia} onChange={(e) => setDataDia(e.target.value)} />
          <input className="input-dark" placeholder="Hora (ex: 09 ou 20:30)" value={hora} onChange={(e) => setHora(e.target.value)} />
          <input className="input-dark" placeholder="Buscar modificação..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          <button className="btn-primary" onClick={carregar}>Filtrar Linha do Tempo</button>
        </div>
        {msg && <div style={{ marginTop: 12, color: 'var(--green)', fontSize: 13 }}>{msg}</div>}
      </div>

      {projetoId && (
        <div className="glass" style={{ padding: 18 }}>
          <h4 style={{ margin: '0 0 10px', color: 'var(--purple)' }}>🔧 Edição Modular por Função (atualiza só a função escolhida)</h4>
          <form onSubmit={salvarFuncaoModular} style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select
                className="input-dark"
                style={{ width: 'auto', minWidth: 200 }}
                value={funcaoNome}
                onChange={(e) => {
                  const nome = e.target.value;
                  setFuncaoNome(nome);
                  const achada = funcoes.find((fn) => fn.nome_funcao === nome);
                  if (achada) setFuncaoCodigo(achada.codigo_funcao);
                }}
              >
                <option value="">-- Selecione ou digite uma função --</option>
                {funcoes.map((fn) => (
                  <option key={fn.id} value={fn.nome_funcao}>
                    {fn.nome_funcao}() • v{fn.versao}
                  </option>
                ))}
              </select>
              <input
                className="input-dark"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Nome da função (ex: loop, reset, calcular)"
                value={funcaoNome}
                onChange={(e) => setFuncaoNome(e.target.value)}
                required
              />
              <button className="btn-purple">💾 Salvar Função Modular</button>
            </div>
            <textarea
              className="input-dark"
              rows={5}
              style={{ fontFamily: 'Consolas, monospace', fontSize: 12.5 }}
              placeholder="function minhaFuncao() { ... }"
              value={funcaoCodigo}
              onChange={(e) => setFuncaoCodigo(e.target.value)}
              required
            />
          </form>
        </div>
      )}

      <div style={{ display: 'grid', gap: 10 }}>
        {versoes.map((v) => (
          <div key={v.id} className="glass" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 700 }}>
                <span style={{ color: 'var(--orange)' }}>v{v.numero_versao}</span> • {v.descricao_ia}
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                📅 {v.data_dia} às 🕒 {v.hora_texto} • Autor: {v.autor} • Hash: {v.hash_versao}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-ghost" onClick={() => onRestoreCode(v.arquivos?.['index.html'] || '')}>👁️ Ver Código</button>
              <button className="btn-purple" onClick={() => restaurar(v)}>↩️ Voltar pra Essa</button>
            </div>
          </div>
        ))}
        {versoes.length === 0 && (
          <div className="glass" style={{ padding: 20, color: 'var(--muted)', textAlign: 'center' }}>
            Crie um site ou jogo no Estúdio para gerar versões automáticas na INfoY Git Própria.
          </div>
        )}
      </div>
    </div>
  );
}
