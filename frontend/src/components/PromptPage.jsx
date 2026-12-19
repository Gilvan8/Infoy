import React from 'react';
import { AvisoVoz, ListaMensagens, ProgressoIA } from './ChatCompartilhado';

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
  onAbrirCriacao,
  ultimaImagem = '',
  filaPerguntas = [],
  onRemoverFila,
  onLimparFila,
}) {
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

          <ListaMensagens mensagens={mensagens} onAbrirCriacao={onAbrirCriacao} />

          <AvisoVoz texto={statusVoz} />

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {COMANDOS_RAPIDOS.map((c) => (
              <button key={c} type="button" className="btn-ghost" style={{ fontSize: 11, padding: '4px 9px' }} onClick={() => setPedido((p) => (p ? `${c}: ${p}` : c))}>
                {c}
              </button>
            ))}
          </div>

          {filaPerguntas.length > 0 && (
            <div style={{ border: '1px dashed var(--orange)', borderRadius: 10, padding: 8, display: 'grid', gap: 6, background: 'var(--painel-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 700, color: 'var(--orange)' }}>
                <span>📋 Fila de perguntas ({filaPerguntas.length}) — a IA responde em ordem</span>
                <button type="button" className="btn-ghost" style={{ padding: '2px 8px', fontSize: 11 }} onClick={onLimparFila}>
                  Limpar
                </button>
              </div>
              {filaPerguntas.map((item, idx) => (
                <div key={item.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5 }}>
                  <span style={{ color: 'var(--muted)' }}>{idx + 1}.</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.imagens?.length ? `🖼️ ${item.texto || 'Imagem anexada'}` : item.texto}
                  </span>
                  <button
                    type="button"
                    className="btn-ghost"
                    title="Remover da fila"
                    style={{ padding: '2px 7px', fontSize: 11 }}
                    onClick={() => onRemoverFila?.(item.id)}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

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
              placeholder={enviando ? 'IA respondendo... Digite a próxima pergunta para enfileirar (Enter enfileira)' : 'Digite ou fale o que você precisa... (Enter envia, Shift+Enter quebra linha)'}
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
            <button className="btn-primary" type="submit">
              {enviando ? '➕ Enfileirar' : 'Enviar'}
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
            <ProgressoIA
              statusStream={statusStream}
              enviando={enviando}
              progressoSegundos={progressoSegundos}
              progressoTokens={progressoTokens}
              agentes={agentes}
            />
          </div>

          <div className="glass" style={{ padding: 16, display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--orange)' }}>
                🖥️ O que está produzindo
                {enviando && <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--info)' }}>● ao vivo</span>}
              </div>
              {codigoAtual && (
                <button type="button" className="btn-ghost" style={{ padding: '5px 10px', fontSize: 12 }} onClick={onBaixar}>
                  ⬇️ Baixar .html
                </button>
              )}
            </div>
            {ultimaImagem && (
              <div style={{ display: 'grid', gap: 6 }}>
                <img
                  src={ultimaImagem}
                  alt="Imagem criada pela INfoY IA"
                  style={{ width: '100%', borderRadius: 12, border: '1px solid var(--border)', display: 'block' }}
                />
                <a href={ultimaImagem} download="infoy-ia-imagem" style={{ fontSize: 12, color: 'var(--info)' }}>
                  ⬇️ Baixar imagem
                </a>
              </div>
            )}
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
                Ainda não há criação. Peça uma imagem, um gráfico, um site ou um jogo no campo ao lado.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
