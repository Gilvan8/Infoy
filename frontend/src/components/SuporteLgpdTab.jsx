import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function SuporteLgpdTab({ usuario, onLogout }) {
  const [memorias, setMemorias] = useState([]);
  const [pergunta, setPergunta] = useState('');
  const [botResp, setBotResp] = useState(null);
  const [problema, setProblema] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');

  async function carregarMemorias() {
    const d = await apiFetch('/api/memoria');
    setMemorias(d.memorias || []);
  }

  useEffect(() => {
    carregarMemorias();
  }, []);

  async function limparMemorias() {
    const d = await apiFetch('/api/memoria', { method: 'DELETE' });
    setTicketMsg(`🧹 LGPD: ${d.apagadas} registro(s) de memória removidos do PostgreSQL.`);
    carregarMemorias();
  }

  async function excluirContaDefinitivo() {
    if (!confirm('Isso gera um backup criptografado local (discos D e C) e exclui sua conta definitivamente. Confirmar?')) return;
    const d = await apiFetch('/auth/me', { method: 'DELETE' });
    alert(d.mensagem);
    onLogout();
  }

  async function perguntarBot(e) {
    e.preventDefault();
    const d = await apiFetch('/api/suporte/perguntar', { method: 'POST', body: JSON.stringify({ texto: pergunta }) });
    setBotResp(d);
  }

  async function enviarTicket(e) {
    e.preventDefault();
    const d = await apiFetch('/api/suporte/ticket', {
      method: 'POST',
      body: JSON.stringify({ nome: usuario.nome, email: usuario.email, problema, categoria: 'app' }),
    });
    setTicketMsg(`🎫 Ticket ${d.codigo} aberto e salvo no PostgreSQL!`);
    setProblema('');
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
      <div className="glass" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, color: 'var(--purple)' }}>🧠 Memória Expansível & LGPD</h3>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-ghost" onClick={limparMemorias} style={{ borderColor: '#f59e0b', color: 'var(--aviso)' }}>
              🗑️ Esquecer Memória
            </button>
            <button className="btn-ghost" onClick={excluirContaDefinitivo} style={{ borderColor: '#ef4444', color: '#fca5a5' }}>
              ⚠️ Backup & Excluir Conta
            </button>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
          {memorias.map((m) => (
            <div key={m.id} style={{ background: 'var(--painel-2)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, fontSize: 13 }}>
              <span style={{ color: 'var(--orange)', fontWeight: 700 }}>[{m.camada.toUpperCase()}]</span> {m.conteudo}
            </div>
          ))}
          {memorias.length === 0 && <div style={{ color: 'var(--muted)', fontSize: 13 }}>Sua memória está limpa.</div>}
        </div>
      </div>

      <div className="glass" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 10px', color: 'var(--orange)' }}>🆘 Bot INfoY Ajuda & Tickets</h3>
        <form onSubmit={perguntarBot} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input className="input-dark" placeholder="Ex: Voz não funciona, Como voltar no Git?" value={pergunta} onChange={(e) => setPergunta(e.target.value)} />
          <button className="btn-primary">Perguntar</button>
        </form>
        {botResp && (
          <div style={{ background: 'var(--painel-2)', border: '1px solid var(--purple)', borderRadius: 12, padding: 12, marginBottom: 14, fontSize: 13 }}>
            <b>{botResp.titulo}</b>
            <p style={{ margin: '6px 0 0', color: 'var(--muted)' }}>{botResp.resposta}</p>
          </div>
        )}
        <form onSubmit={enviarTicket} style={{ display: 'grid', gap: 8 }}>
          <textarea className="input-dark" rows={3} placeholder="Não resolveu? Descreva o problema para abrir um ticket..." value={problema} onChange={(e) => setProblema(e.target.value)} required />
          <button className="btn-purple">🎫 Abrir Ticket de Suporte</button>
        </form>
        {ticketMsg && <div style={{ marginTop: 10, color: 'var(--green)', fontSize: 13 }}>{ticketMsg}</div>}
      </div>
    </div>
  );
}
