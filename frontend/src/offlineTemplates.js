function escaparHtml(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function gerarCodigoOffline(pedido) {
  const p = pedido.toLowerCase();
  const titulo = escaparHtml(pedido.slice(0, 60));
  const base = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">';
  if (p.includes('jogo') || p.includes('game')) {
    return `${base}<title>Jogo HTML</title><style>body{font-family:system-ui,sans-serif;background:#090910;color:#fff;text-align:center;padding:24px}canvas{background:#1a1a2e;border-radius:12px;max-width:100%}</style></head><body><h1>Jogo HTML</h1><p>Clique na área para pontuar.</p><canvas id="jogo" width="360" height="240"></canvas><p>Pontos: <b id="pts">0</b></p><script>let n=0;const c=document.getElementById('jogo'),x=c.getContext('2d');function desenhar(){x.fillStyle='#1a1a2e';x.fillRect(0,0,c.width,c.height);x.fillStyle='#ff6b35';x.beginPath();x.arc(60+Math.random()*240,60+Math.random()*120,20,0,7);x.fill()}c.onclick=()=>{n++;document.getElementById('pts').textContent=n;desenhar()};desenhar()</script></body></html>`;
  }
  if (p.includes('formul')) {
    return `${base}<title>Formulário</title><style>body{font-family:system-ui,sans-serif;background:#090910;color:#fff;padding:32px}input,textarea{width:100%;padding:10px;margin:6px 0 14px;border-radius:8px;border:1px solid #333;background:#1a1a2e;color:#fff}button{padding:12px 22px;background:#ff6b35;color:#fff;border:none;border-radius:8px}</style></head><body><h1>${titulo}</h1><form onsubmit="event.preventDefault();alert('Enviado!')"><label>Nome</label><input required><label>E-mail</label><input type="email" required><label>Mensagem</label><textarea rows="4"></textarea><button>Enviar</button></form></body></html>`;
  }
  if (p.includes('venda') || p.includes('landing')) {
    return `${base}<title>Landing Page</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}h1{font-size:30px}.cta{display:inline-block;padding:12px 24px;background:#ff6b35;color:#fff;text-decoration:none;border-radius:8px;margin-top:18px}</style></head><body><h1>${titulo}</h1><p>Oferta clara, prova social e chamada para ação.</p><a class="cta" href="https://wa.me">Falar no WhatsApp</a></body></html>`;
  }
  if (p.includes('portf')) {
    return `${base}<title>Portfólio</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}.card{margin:16px 0;padding:16px;background:#1a1a2e;border-radius:12px}</style></head><body><h1>${titulo}</h1><div class="card"><h2>Projeto 1</h2><p>Descrição do projeto.</p></div><div class="card"><h2>Projeto 2</h2><p>Outra descrição.</p></div></body></html>`;
  }
  return `${base}<title>${titulo}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:40px;background:#090910;color:#fff}</style></head><body><h1>${titulo}</h1><p>Criação local gerada pela INfoY IA.</p></body></html>`;
}
