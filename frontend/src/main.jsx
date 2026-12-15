import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Medição anônima: conta visitas por dia e por aba. Sem cookie, sem endereço IP, sem usuário.
window.__registrarUso = (caminho) => {
  try {
    fetch('/api/uso/registrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caminho }),
      credentials: 'omit',
      keepalive: true,
    }).catch(() => {});
  } catch {}
};
