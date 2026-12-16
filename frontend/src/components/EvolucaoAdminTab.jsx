import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const CORES = ['#22c55e', '#ff6a00', '#3b82f6', '#8b5cf6', '#eab308', '#ec4899', '#14b8a6', '#6366f1'];

export default function EvolucaoAdminTab() {
  const [evolucao, setEvolucao] = useState(null);
  const [adminDados, setAdminDados] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [aviso, setAviso] = useState('');

  async function carregar() {
    try {
      const ev = await apiFetch('/api/evolucao');
      setEvolucao(ev);
    } catch {}
    try {
      const adm = await apiFetch('/api/admin/resumo');
      setAdminDados(adm);
    } catch {
      setAdminDados(null);
    }
  }

  useEffect(() => {
    carregar();
    const id = setInterval(carregar, 6000);
    return () => clearInterval(id);
  }, []);

  async function rodarManutencao() {
    setAviso('⏳ Executando compressão de memória e backup criptografado...');
    try {
      const res = await apiFetch('/api/admin/manutencao', { method: 'POST' });
      setAviso(`✅ ${res.compressao} | Backups: ${res.backups.length} arquivo(s) salvos.`);
      carregar();
    } catch (err) {
      setAviso(`⚠️ ${err.message}`);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="glass" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, color: 'var(--orange)' }}>📊 Evolução em Tempo Real das 8 Camadas</h3>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
              Cor sólida = base já pronta • Segmento mais claro animado = o que avançou/está andando agora (passe o mouse para ver as porcentagens)
            </div>
          </div>
          {evolucao && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 800, padding: '6px 12px', borderRadius: 999, background: 'var(--surface-2)', color: 'var(--ok-texto)' }}>
                Total Geral: {evolucao.total_pct}%
              </span>
              <button className="btn-ghost" onClick={carregar}>🔄 Atualizar</button>
            </div>
          )}
        </div>

        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 12, background: 'var(--painel-2)', border: `1px solid ${hovered ? 'var(--orange)' : 'var(--border)'}`, fontSize: 13, minHeight: 58 }}>
          {hovered ? (
            <>
              <b>{hovered.nome}</b> — Base pronta: <b style={{ color: 'var(--green)' }}>{hovered.base}%</b> • Avançou agora: <b style={{ color: 'var(--aviso)' }}>+{hovered.avanco}%</b> • Total: <b>{hovered.base + hovered.avanco}%</b>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>{hovered.detalhe}</div>
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Passe o mouse sobre uma camada para ver base pronta, avanço e total.</div>
          )}
        </div>

        <div style={{ display: 'grid', gap: 12 }}>
          {(evolucao?.camadas || []).map((c, idx) => {
            const cor = CORES[idx % CORES.length];
            const total = Math.min(100, c.base + c.avanco);
            return (
              <div
                key={c.nome}
                onMouseEnter={() => setHovered(c)}
                onMouseLeave={() => setHovered(null)}
                title={`${c.nome}: Pronto ${c.base}% + Em evolução +${c.avanco}% = ${total}% (${c.detalhe})`}
                style={{ cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>{c.nome}</span>
                  <span style={{ fontFamily: 'monospace', color: 'var(--muted)' }}>
                    {c.base}% {c.avanco > 0 ? <span style={{ color: 'var(--aviso)' }}>+{c.avanco}%</span> : ''} = <b style={{ color: 'var(--text)' }}>{total}%</b>
                  </span>
                </div>
                <div style={{ width: '100%', height: 12, borderRadius: 999, background: 'var(--painel-2)', border: '1px solid var(--border)', display: 'flex', overflow: 'hidden' }}>
                  <div style={{ width: `${c.base}%`, background: cor, transition: 'width 0.4s ease' }} />
                  {c.avanco > 0 && (
                    <div
                      style={{
                        width: `${Math.min(100 - c.base, c.avanco)}%`,
                        background: cor,
                        opacity: 0.4,
                        animation: 'pulseBar 1.4s ease-in-out infinite',
                        transition: 'width 0.4s ease',
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {adminDados && (
        <div className="glass" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <h3 style={{ margin: 0, color: 'var(--purple)' }}>⚙️ Painel Admin & Automação 24h (Porta 43183)</h3>
            <button className="btn-primary" onClick={rodarManutencao}>🧹 Rodar Compressão + Backup Criptografado</button>
          </div>
          {aviso && <div style={{ marginBottom: 10, fontSize: 13, color: 'var(--green)' }}>{aviso}</div>}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 14 }}>
            {Object.entries(adminDados.contagens || {}).map(([k, v]) => (
              <div key={k} style={{ background: 'var(--painel-2)', border: '1px solid var(--border)', borderRadius: 12, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--orange)' }}>{v}</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{k}</div>
              </div>
            ))}
          </div>

          {adminDados.uso && (
            <div style={{ marginBottom: 14, padding: 12, background: 'var(--painel-2)', border: '1px solid var(--border)', borderRadius: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
                📈 Uso anônimo — últimos 7 dias: <span style={{ color: 'var(--orange)' }}>{adminDados.uso.total_7d}</span> visitas
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>Sem nome, sem endereço IP, sem cookie. Só conta visitas por dia e por aba.</div>
              <div style={{ display: 'grid', gap: 4, fontSize: 12.5 }}>
                {(adminDados.uso.dias || []).map((d) => {
                  const rotulos = { '': 'Abertura', '/': 'Abertura', estudio: 'Estúdio', evolucao: 'Evolução & Admin', git: 'Git Próprio', loja: 'Loja & BVC', docs: 'Docs', suporte: 'Ajuda & LGPD', outra: 'Outra tela' };
                  const detalhe = Object.entries(d.caminhos || {}).filter(([, n]) => n > 0).map(([c, n]) => `${rotulos[c] || c}: ${n}`).join(' • ');
                  const origens = Object.entries(d.origens || {}).filter(([, n]) => n > 0).map(([h, n]) => `${h}: ${n}`).join(' • ');
                  return (
                    <div key={d.data} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'monospace' }}>{d.data}</span>
                      <span><b>{d.total}</b>{detalhe ? <span style={{ color: 'var(--muted)' }}> — {detalhe}</span> : null}{origens ? <span style={{ color: 'var(--muted)' }}> — Origem: {origens}</span> : null}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            <div>
              <h4 style={{ margin: '0 0 8px' }}>🛡️ Auditoria Constitucional</h4>
              {(adminDados.auditorias || []).map((a, i) => (
                <div key={i} style={{ fontSize: 12, background: 'var(--painel-2)', padding: 8, borderRadius: 8, marginBottom: 6 }}>
                  <b>[{a.severidade}]</b> {a.evento}: {a.detalhes}
                </div>
              ))}
            </div>
            <div>
              <h4 style={{ margin: '0 0 8px' }}>🤖 Logs de Automação</h4>
              {(adminDados.automacoes || []).length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Clique no botão acima para registrar a primeira manutenção automática.</div>
              )}
              {(adminDados.automacoes || []).map((a, i) => (
                <div key={i} style={{ fontSize: 12, background: 'var(--painel-2)', padding: 8, borderRadius: 8, marginBottom: 6 }}>
                  <b>{a.tarefa}</b> ({a.status}) — {a.detalhes}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
