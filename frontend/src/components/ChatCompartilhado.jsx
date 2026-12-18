import React, { useEffect, useRef } from 'react';

export function ListaMensagens({ mensagens, altura = 360, maxWidth = '92%' }) {
  const listaRef = useRef(null);

  useEffect(() => {
    if (listaRef.current) listaRef.current.scrollTop = listaRef.current.scrollHeight;
  }, [mensagens]);

  return (
    <div
      ref={listaRef}
      style={{ height: altura, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: 10, background: 'var(--input)', borderRadius: 12 }}
    >
      {mensagens.map((m, i) => (
        <div
          key={i}
          style={{
            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth,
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
          {m.imagens?.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
              {m.imagens.map((img, idx) => (
                <img key={idx} src={img} alt="Anexo" style={{ maxHeight: 90, borderRadius: 8, border: '1px solid var(--border)' }} />
              ))}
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
  );
}

export function AvisoVoz({ texto }) {
  if (!texto) return null;
  return (
    <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, background: '#1b162a', color: 'var(--aviso)', border: '1px solid #f59e0b44' }}>
      {texto}
    </div>
  );
}

export function ProgressoIA({
  statusStream,
  enviando,
  progressoSegundos,
  progressoTokens,
  agentes = [],
  vazio = 'Aguardando seu pedido.',
}) {
  const textoStatus = statusStream || (enviando ? '⏳ Processando seu pedido...' : vazio);
  const tokensEstimados = Math.ceil(progressoTokens / 4);

  return (
    <>
      {textoStatus && (
        <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 8, background: 'var(--surface-2)', color: 'var(--info)', border: '1px solid #3b82f644' }}>
          {textoStatus}
        </div>
      )}
      {enviando && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
            <span>⏳ {progressoTokens > 0 ? 'Gerando resposta...' : 'Conectando ao motor...'}</span>
            <span>{progressoSegundos}s{tokensEstimados > 0 ? ` • ~${tokensEstimados} tok` : ''}</span>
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
    </>
  );
}
