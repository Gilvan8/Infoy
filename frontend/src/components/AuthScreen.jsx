import React, { useState } from 'react';
import { apiFetch } from '../api';

export default function AuthScreen({ onSuccess, onClose }) {
  const [tab, setTab] = useState('login');
  const [nome, setNome] = useState('');
  const [celular, setCelular] = useState('');
  const [email, setEmail] = useState('');
  const [identificador, setIdentificador] = useState('');
  const [senha, setSenha] = useState('');
  const [refCode, setRefCode] = useState(() => new URLSearchParams(location.search).get('ref') || '');
  const [aceiteLgpd, setAceiteLgpd] = useState(true);
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErro('');
    if (tab === 'cad' && !aceiteLgpd) {
      setErro('Marque o aceite dos Termos e Privacidade (LGPD) para cadastrar.');
      return;
    }
    setLoading(true);
    try {
      const data =
        tab === 'login'
          ? await apiFetch('/auth/login', {
              method: 'POST',
              body: JSON.stringify({ identificador, senha }),
            })
          : await apiFetch('/auth/cadastrar', {
              method: 'POST',
              body: JSON.stringify({ nome, email, senha, celular, ref: refCode }),
            });
      // O token httpOnly é definido pelo Worker via Set-Cookie.
      // O dado.usuario já vem no JSON; só precisamos chamar onSuccess.
      onSuccess(data.usuario);
    } catch (err) {
      setErro(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(0, 0, 0, 0.72)', overflowY: 'auto' }}>
      <div className="glass" style={{ width: '100%', maxWidth: 440, padding: 28 }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 30, fontWeight: 900 }}>
            INfoY <span style={{ color: 'var(--orange)' }}>IA</span>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 13 }}>
            Pense, crie, resolva. • PostgreSQL + Python + Edge
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: 'var(--input)', padding: 4, borderRadius: 999, marginBottom: 18 }}>
          <button type="button" className={tab === 'login' ? 'btn-primary' : 'btn-ghost'} style={{ border: 'none', borderRadius: 999 }} onClick={() => setTab('login')}>
            Entrar
          </button>
          <button type="button" className={tab === 'cad' ? 'btn-primary' : 'btn-ghost'} style={{ border: 'none', borderRadius: 999 }} onClick={() => setTab('cad')}>
            Cadastrar (+100 BVC)
          </button>
        </div>

        <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
          {tab === 'cad' ? (
            <>
              <input className="input-dark" placeholder="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} required />
              <input className="input-dark" placeholder="Celular WhatsApp (61) 99999-9999" value={celular} onChange={(e) => setCelular(e.target.value)} />
              <input className="input-dark" type="email" placeholder="Seu melhor e-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <input className="input-dark" placeholder="Código de indicação (opcional)" value={refCode} onChange={(e) => setRefCode(e.target.value)} />
            </>
          ) : (
            <input className="input-dark" placeholder="E-mail ou celular" value={identificador} onChange={(e) => setIdentificador(e.target.value)} required />
          )}
          <input className="input-dark" type="password" placeholder="Senha (mínimo 6 caracteres)" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          {tab === 'cad' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={aceiteLgpd} onChange={(e) => setAceiteLgpd(e.target.checked)} />
              Concordo com os Termos e LGPD (seus dados são isolados e você pode apagar quando quiser).
            </label>
          )}
          {erro && <div style={{ color: '#f87171', fontSize: 13 }}>{erro}</div>}
          <button className="btn-primary" disabled={loading} style={{ padding: 13, fontSize: 15 }}>
            {loading ? 'Processando...' : tab === 'login' ? 'Entrar na Fábrica →' : 'Criar Conta Grátis →'}
          </button>
        </form>
        <button type="button" className="btn-ghost" onClick={onClose} style={{ width: '100%', marginTop: 10, padding: 10 }}>
          Continuar sem login
        </button>
      </div>
    </div>
  );
}
