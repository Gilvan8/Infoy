import React, { useEffect, useRef } from 'react';

const COMANDOS_RAPIDOS = ['CRIA PRA MIM', 'MODO RÁPIDO', 'MODO DETALHADO', 'MODO VENDAS', 'MODO ESTUDO', 'PAUSA'];

export default function PromptPage({
  mensagens,
  statusStream,
  agentes,
  enviando,
  progressoSegundos,
  progressoTokens,
  codigoAtual,
  statusVoz,
  ouvindo,
  pedido,
  setPedido,
  imagensAnexas,
  setImagensAnexas,
  pedidoInputRef,
  fileInputRef,
  onEnviar,
  onParar,
  onMicrofone,
  onAoColar,
  onArquivo,
  onBaixar,
}) {
  const chatRef = useRef(null);
  const ultimaIa = [...mensagens].reverse().find((m) => m.role === 'ia');

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [mensagens, statusStream]);

  function enviar(e) {
    e?.preventDefault();
    onEnviar();
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="glass" style={{ padding: 16 }}>
        <h3 style={{ margin: '0 0 4px', color: 'var(--orange)' }}>🎯 Prompt INfoY IA</h3>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
          Digite ou fale o que você precisa. Veja ao lado o que a IA está fazendo e o que está produzindo.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
        <div className="glass" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--orange)' }}>💬 Conversa e saída</div>

          <div ref={chatRef} style={{ height: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: 10, background: 'var(--input)', borderRadius: 12 }}>
            {mensagens.map((m, i) => (
              <div
                key={i}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '92%',
                  padding: '10px 14px',
                  borderRadius: 14,
                  background: m.role === 'user' ? 'var(--orange)' : 'var(--bolha-ia)',
                  border: m.role === 'ia' ? '1px solid var(--border)' : 'none',
                  whiteSpace: 'pre-wrap',
                  fontSize: 13.5,
                }}
              >
                {(m.selo || m.motor) && (
                  <div style={{ fontSize: 11, color: 'var(--amarelo)', marginBottom: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {m.selo && <span>{m.selo}</span>}
                    {m.motor && <span style={{ color: 'var(--info)' }}>• {m.motor}</span>}
                  </div>
                )}
                {m.texto || (m.streaming ? '⏳ Pensando...' : '')}
                {m.fontes?.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid var(--border)', fontSize: 11.5, color: 'var(--info)' }}>
                    <b>🔍 Fontes consultadas:</b>
                    {m.fontes.map((f, idx) => (
                      <div key={idx}>
                        <a href={f.url} target="_blank" rel="noreferrer" style={{ color: 'var(--info)' }}>
                          • {f.titulo}
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {statusVoz && (
            <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, background: '#1b162a', color: 'var(--aviso)', border: '1px solid #f59e0b44' }}>
              {statusVoz}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {COMANDOS_RAPIDOS.map((c) => (
              <button key={c} type="button" className="btn-ghost" style={{ fontSize: 11, padding: '4px 9px' }} onClick={() => setPedido((p) => (p ? `${c}: ${p}` : c))}>
                {c}
              </button>
            ))}
          </div>

          {imagensAnexas.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {imagensAnexas.map((img, idx) => (
                <div key={idx} style={{ position: 'relative' }}>
                  <img src={img} alt="Anexo" style={{ height: 54, borderRadius: 8, border: '1px solid var(--orange)' }} />
                  <button
                    type="button"
                    onClick={() => setImagensAnexas((prev) => prev.filter((_, j) => j !== idx))}
                    style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 999, border: 'none', background: '#ef4444', color: 'var(--text)', cursor: 'pointer', fontSize: 11 }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={enviar} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,audio/*,video/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onArquivo(f);
                e.target.value = '';
              }}
            />
            <button type="button" className="btn-ghost" onClick={() => fileInputRef.current?.click()} title="Anexar foto, áudio ou vídeo">
              📎
            </button>
            <button type="button" className={`btn-ghost ${ouvindo ? 'mic-live' : ''}`} onClick={onMicrofone} title="Falar por voz">
              {ouvindo ? '⏹️' : '🎤'}
            </button>
            <textarea
              ref={pedidoInputRef}
              className="input-dark"
              rows={2}
              placeholder="Digite ou fale o que você precisa... (Enter envia, Shift+Enter quebra linha)"
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              onPaste={onAoColar}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onEnviar();
                }
              }}
              style={{ flex: 1, minWidth: 200, resize: 'vertical' }}
            />
            <button className="btn-primary" type="submit" disabled={enviando}>
              {enviando ? '...' : 'Enviar'}
            </button>
            {enviando && (
              <button type="button" className="btn-ghost" onClick={onParar} style={{ borderColor: '#ef4444', color: '#f87171' }}>
                ⏹️ Parar
              </button>
            )}
          </form>
        </div>

        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="glass" style={{ padding: 16, display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--orange)' }}>⚙️ O que está fazendo agora</div>
            <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 8, background: 'var(--surface-2)', color: 'var(--info)', border: '1px solid #3b82f644' }}>
              {statusStream || (enviando ? '⏳ Processando seu pedido...' : 'Aguardando seu pedido.')}
            </div>
            {enviando && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
                  <span>⏳ {progressoTokens > 0 ? 'Gerando resposta...' : 'Conectando ao motor...'}</span>
                  <span>{progressoSegundos}s • ~{Math.max(1, Math.ceil(progressoTokens / 4))} tok</span>
                </div>
                <div style={{ width: '100%', height: 6, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: progressoTokens > 0 ? '70%' : '30%', height: '100%', background: 'linear-gradient(90deg, var(--orange), #ff8a3d)', transition: 'width 0.5s ease' }} />
                </div>
              </div>
            )}
            {agentes.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {agentes.map((a, idx) => (
                  <span key={idx} style={{ fontSize: 11, padding: '4px 8px', borderRadius: 999, background: '#132a1c', color: 'var(--ok-texto)', border: '1px solid #22c55e44' }}>
                    {a.nome}: {a.status}
                  </span>
                ))}
              </div>
            )}
            {ultimaIa && (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Último resultado: {ultimaIa.selo || 'sem selo'} {ultimaIa.motor ? `• ${ultimaIa.motor}` : ''}
              </div>
            )}
          </div>

          <div className="glass" style={{ padding: 16, display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--orange)' }}>🖥️ O que está produzindo</div>
              {codigoAtual && (
                <button type="button" className="btn-ghost" style={{ padding: '5px 10px', fontSize: 12 }} onClick={onBaixar}>
                  ⬇️ Baixar .html
                </button>
              )}
            </div>
            {codigoAtual ? (
              <>
                <iframe
                  title="Criação INfoY IA"
                  srcDoc={codigoAtual}
                  sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
                  referrerPolicy="no-referrer"
                  style={{ width: '100%', height: 320, borderRadius: 12, border: '1px solid var(--border)', background: '#000' }}
                />
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--muted)' }}>Ver código gerado</summary>
                  <textarea
                    className="input-dark"
                    readOnly
                    value={codigoAtual}
                    style={{ marginTop: 8, height: 180, fontFamily: 'Consolas, monospace', fontSize: 12 }}
                  />
                </details>
              </>
            ) : (
              <div style={{ height: 220, display: 'grid', placeItems: 'center', background: 'var(--input)', borderRadius: 12, color: 'var(--muted)', textAlign: 'center', padding: 20 }}>
                Ainda não há criação. Peça um site, jogo ou página no campo ao lado.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
