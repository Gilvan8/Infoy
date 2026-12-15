import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function MarketplaceAfiliadoTab({ usuario, lastCode, onRefreshUser }) {
  const [produtos, setProdutos] = useState([]);
  const [afiliado, setAfiliado] = useState(null);
  const [extrato, setExtrato] = useState([]);
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [preco, setPreco] = useState(15);
  const [aviso, setAviso] = useState('');

  async function carregar() {
    const [mkt, af, ext] = await Promise.all([
      apiFetch('/api/marketplace'),
      apiFetch('/api/afiliado/meu'),
      apiFetch('/api/bvc/extrato'),
    ]);
    setProdutos(mkt.produtos || []);
    setAfiliado(af);
    setExtrato(ext.extrato || []);
  }

  async function recarregarPix(pacote) {
    const res = await apiFetch(`/api/bvc/pix-simular?pacote=${pacote}`, { method: 'POST' });
    setAviso(`🪙 +${res.bvc_creditado} BVC creditados via Pix (Tx: ${res.tx_hash})`);
    carregar();
    onRefreshUser();
  }

  useEffect(() => {
    carregar();
  }, []);

  async function publicar(e) {
    e.preventDefault();
    setAviso('');
    const res = await apiFetch('/api/marketplace/publicar', {
      method: 'POST',
      body: JSON.stringify({
        titulo,
        descricao,
        tipo: 'site',
        preco_bvc: Number(preco),
        conteudo: { html: lastCode || '<h1>Produto INfoY IA</h1>' },
        nota_qualidade: 92,
      }),
    });
    if (res.ok) {
      setAviso(`✅ Publicado na Loja! Hash Blockchain: ${res.produto.hash_blockchain}`);
      setTitulo('');
      setDescricao('');
      carregar();
    }
  }

  async function comprar(id) {
    const res = await apiFetch(`/api/marketplace/comprar/${id}`, { method: 'POST' });
    setAviso(res.ok ? `🪙 ${res.mensagem} (Tx: ${res.tx_hash})` : `❌ ${res.erro}`);
    carregar();
    onRefreshUser();
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
      <div className="glass" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 10px', color: 'var(--orange)' }}>🏪 Publicar no Marketplace (80% Criador / 20% Fábrica)</h3>
        <form onSubmit={publicar} style={{ display: 'grid', gap: 10 }}>
          <input className="input-dark" placeholder="Título do seu jogo, site ou sistema" value={titulo} onChange={(e) => setTitulo(e.target.value)} required />
          <textarea className="input-dark" rows={3} placeholder="Descrição e benefícios..." value={descricao} onChange={(e) => setDescricao(e.target.value)} required />
          <input className="input-dark" type="number" min="1" value={preco} onChange={(e) => setPreco(e.target.value)} />
          <button className="btn-primary">🚀 Publicar com Selo INfoY</button>
        </form>
        {aviso && <div style={{ marginTop: 10, fontSize: 13, color: 'var(--green)' }}>{aviso}</div>}

        <h4 style={{ marginTop: 18, marginBottom: 8 }}>Produtos na Loja</h4>
        <div style={{ display: 'grid', gap: 8 }}>
          {produtos.map((p) => (
            <div key={p.id} style={{ background: 'var(--painel-2)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <b>{p.titulo}</b> <span style={{ color: 'var(--orange)', fontSize: 12 }}>({p.preco_bvc} BVC)</span>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Por {p.criador} • {p.vendas} vendas • ⭐ {p.avaliacao}</div>
              </div>
              <button className="btn-purple" onClick={() => comprar(p.id)}>Comprar</button>
            </div>
          ))}
          {produtos.length === 0 && <div style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhum produto publicado ainda. Seja o primeiro!</div>}
        </div>
      </div>

      <div className="glass" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 10px', color: 'var(--green)' }}>🎁 Carteira BVC & Afiliado Bitverso.pro</h3>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 0 }}>
          Carteira: <code>{usuario?.carteira}</code>
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button type="button" className="btn-primary" onClick={() => recarregarPix('basico')}>+100 BVC (Pix R$10)</button>
          <button type="button" className="btn-purple" onClick={() => recarregarPix('popular')}>+550 BVC (Pix R$40)</button>
        </div>
        {afiliado && (
          <>
            <div style={{ background: 'var(--painel-2)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Seu link oficial:</div>
              <div style={{ wordBreak: 'break-all', fontWeight: 700, marginTop: 4 }}>{afiliado.link}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div style={{ background: 'var(--painel-2)', padding: 12, borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--green)' }}>{afiliado.total_indicados}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Indicados</div>
              </div>
              <div style={{ background: 'var(--painel-2)', padding: 12, borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--orange)' }}>{afiliado.total_ganho_bvc} BVC</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Ganho em Comissões</div>
              </div>
            </div>
            <h4 style={{ margin: '0 0 8px' }}>🏆 Ranking Top Afiliados</h4>
            {afiliado.ranking?.length ? (
              afiliado.ranking.map((r, i) => (
                <div key={r.codigo} style={{ fontSize: 13, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  {i + 1}. <b>{r.nome}</b> — {r.bvc} BVC ({r.comissoes} comissões)
                </div>
              ))
            ) : (
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>Compartilhe seu link para inaugurar o ranking!</div>
            )}
            <h4 style={{ margin: '14px 0 8px' }}>🧾 Extrato Blockchain BVC</h4>
            <div style={{ display: 'grid', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
              {extrato.map((tx) => (
                <div key={tx.id} style={{ fontSize: 12, background: 'var(--painel-2)', padding: 8, borderRadius: 8, display: 'flex', justifyContent: 'space-between' }}>
                  <span>{tx.descricao}</span>
                  <b style={{ color: tx.valor_bvc >= 0 ? 'var(--green)' : 'var(--orange)' }}>{tx.valor_bvc >= 0 ? `+${tx.valor_bvc}` : tx.valor_bvc} BVC</b>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
