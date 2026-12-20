import React, { useEffect, useRef, useState, Suspense } from 'react';
import { apiFetch, apiStream } from './api';
import { SKILLS, montarTextoSkill } from './skills';
import { gerarCodigoOffline } from './offlineTemplates';
import AuthScreen from './components/AuthScreen';
import PromptPage from './components/PromptPage';
import { AvisoVoz, ListaMensagens, ProgressoIA } from './components/ChatCompartilhado';
const ABAS_LIVRES = new Set(['prompt', 'estudio', 'docs']);
const EvolucaoAdminTab = React.lazy(() => import('./components/EvolucaoAdminTab'));
const GitTimelineTab = React.lazy(() => import('./components/GitTimelineTab'));
const MarketplaceAfiliadoTab = React.lazy(() => import('./components/MarketplaceAfiliadoTab'));
const SuporteLgpdTab = React.lazy(() => import('./components/SuporteLgpdTab'));


const COMANDOS = [
  'CRIA PRA MIM',
  'MODO HISTÓRIA',
  'MODO VENDAS',
  'MODO ESTUDO',
  'MODO RÁPIDO',
  'MODO AJUDA',
  'SALVA ISSO',
  'ESQUECE ISSO',
  'PAUSA',
];


const DOCS_AGENTES = [
  ['💻 Agente Coder', 'Gera sites, jogos HTML5, APIs e edita seu código em tempo real no Preview.'],
  ['🎨 Agente Artista', 'Gera imagens reais (logos, capas, banners, ícones), gráficos SVG, analisa prints e cria direção visual.'],
  ['🎵 Agente Músico', 'Cria letras, ritmo, jingles e estrutura sonora Web Audio API.'],
  ['🔍 Agente Pesquisador', 'Consulta fontes reais na web (Wikipédia, DuckDuckGo, OpenAlex, arXiv e Stack Overflow) sem inventar fatos.'],
  ['🧪 Agente Testador', 'Valida o código gerado e aplica o Selo de Qualidade INfoY.'],
  ['💾 Agente Git Próprio', 'Salva versões automáticas por data, hora, modificação e função.'],
  ['🧠 Agente Memória', 'Organiza Memória Curta, Média, Longa (compressão) e Regras LGPD.'],
  ['🛡️ Agente Segurança', 'Escudo Constitucional: Direito à Vida, Caráter e bloqueio de senhas/CPF.'],
];

const MENSAGEM_INICIAL = [
  {
    role: 'ia',
    ts: new Date().toISOString(),
    texto: 'Fala, Gilvan! Estou rodando com o motor real (Ollama gemma3:4b + Visão + Geração de Imagens e Gráficos + Pesquisa Web + Voz + Git Próprio). Peça para criar uma imagem, um gráfico, um site ou envie um print.',
  },
];

const CHAVE_CRIACAO_LOCAL = 'infoy_ultima_criacao';

function lerCriacaoLocal() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_CRIACAO_LOCAL) || '{}');
    return typeof salvo.codigo === 'string' ? salvo.codigo : '';
  } catch {
    return '';
  }
}

function salvarCriacaoLocal(codigo) {
  if (!codigo) return;
  try {
    localStorage.setItem(CHAVE_CRIACAO_LOCAL, JSON.stringify({ codigo, salvo_em: new Date().toISOString() }));
  } catch {}
}

const CHAVE_HISTORICO_LOCAL = 'infoy_chat_historico';
const MAX_MENSAGENS_HISTORICO = 80;
const MAX_TEXTO_HISTORICO = 20000;
const MAX_IMAGEM_LOCAL = 120000;

function sanitizarMensagemLocal(m) {
  if (!m || typeof m !== 'object') return null;
  let texto = String(m.texto || '').slice(0, MAX_TEXTO_HISTORICO);
  if (m.streaming && !texto) texto = '(resposta interrompida)';
  if (!texto && !m.imagem) return null;
  const item = { role: m.role === 'user' ? 'user' : 'ia', texto };
  if (m.selo) item.selo = String(m.selo).slice(0, 80);
  if (m.motor) item.motor = String(m.motor).slice(0, 60);
  item.ts = m.ts || new Date().toISOString();
  if (Array.isArray(m.fontes) && m.fontes.length) item.fontes = m.fontes.slice(0, 5);
  if (typeof m.imagem === 'string' && m.imagem.length <= MAX_IMAGEM_LOCAL) item.imagem = m.imagem;
  if (m.imagemPrompt) item.imagemPrompt = String(m.imagemPrompt).slice(0, 500);
  if (m.imagemProvedor) item.imagemProvedor = String(m.imagemProvedor).slice(0, 60);
  return item;
}

function lerHistoricoLocal() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_HISTORICO_LOCAL) || 'null');
    if (Array.isArray(salvo) && salvo.length) {
      const lista = salvo.map(sanitizarMensagemLocal).filter(Boolean);
      if (lista.length) return lista;
    }
  } catch {}
  return MENSAGEM_INICIAL;
}

function salvarHistoricoLocal(lista) {
  try {
    const limpa = (lista || [])
      .map(sanitizarMensagemLocal)
      .filter(Boolean)
      .slice(-MAX_MENSAGENS_HISTORICO);
    localStorage.setItem(CHAVE_HISTORICO_LOCAL, JSON.stringify(limpa));
  } catch {}
}

function extrairHtmlParcial(texto) {
  const t = texto || '';
  const cerca = t.match(/```(?:html|htm)\s*\n?([\s\S]*)$/i);
  if (cerca) {
    const bloco = cerca[1].replace(/```\s*$/, '').trim();
    if (bloco.length > 20 && /<[a-z!]/i.test(bloco)) return bloco;
  }
  const idx = t.search(/<!DOCTYPE html|<html[\s>]/i);
  if (idx >= 0) {
    const bloco = t.slice(idx).replace(/```\s*$/, '').trim();
    if (bloco.length > 20 && /<[a-z!]/i.test(bloco)) return bloco;
  }
  return '';
}

function limparCodigoParaFala(texto) {
  return (texto || '')
    .replace(/```[\s\S]*?```/g, ' Código atualizado no preview ao vivo. ')
    .replace(/[#*`]/g, '')
    .trim();
}

export default function App() {
  const [usuario, setUsuario] = useState(null);
  const [mostrarAuth, setMostrarAuth] = useState(false);
  const [tema, setTema] = useState(() => {
    const salvo = localStorage.getItem('infoy_tema');
    if (salvo) return salvo;
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro';
  });
  const [aba, setAba] = useState('prompt');
  const [abaPendente, setAbaPendente] = useState(null);
  const [areas, setAreas] = useState([]);
  const [profissao, setProfissao] = useState(() => {
    const salvo = localStorage.getItem('infoy_profissao');
    return salvo ? salvo : 'geral';
  });

  useEffect(() => {
    localStorage.setItem('infoy_profissao', profissao);
  }, [profissao]);
  const [assistenteNome, setAssistenteNome] = useState('INfoY IA');
  const [modoLlm, setModoLlm] = useState('ollama');
  const [metaChaveConfigurada, setMetaChaveConfigurada] = useState(null);
  const [idiomaVoz, setIdiomaVoz] = useState('pt-BR');
  const [generoVoz, setGeneroVoz] = useState('masculina');
  const [velocidadeVoz, setVelocidadeVoz] = useState(1.0);
  const [modoEconomico, setModoEconomico] = useState(false);
  const [tokensSessao, setTokensSessao] = useState(0);
  const [mensagens, setMensagens] = useState(lerHistoricoLocal);
  const [pedido, setPedido] = useState('');
  const [filaPerguntas, setFilaPerguntas] = useState([]);
  const [previaSkill, setPreviaSkill] = useState('');
  const [nomeSkillAtiva, setNomeSkillAtiva] = useState('');
  const [imagensAnexas, setImagensAnexas] = useState([]);
  const [statusVoz, setStatusVoz] = useState('');
  const [statusStream, setStatusStream] = useState('');
  const [progressoSegundos, setProgressoSegundos] = useState(0);
  const [progressoTokens, setProgressoTokens] = useState(0);
  const [agentes, setAgentes] = useState([]);
  const [codigoAtual, setCodigoAtual] = useState(lerCriacaoLocal);
  const [imagemAtual, setImagemAtual] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [gerandoVideo, setGerandoVideo] = useState(false);
  const [projetoIdAtivo, setProjetoIdAtivo] = useState('');
  const [mostrarNovoProj, setMostrarNovoProj] = useState(false);
  const [novoProjNome, setNovoProjNome] = useState('');
  const [novoProjPasta, setNovoProjPasta] = useState('');
  const [abaDireita, setAbaDireita] = useState('preview');
  const [avisoEditor, setAvisoEditor] = useState('');
  const [projetos, setProjetos] = useState([]);
  const [ouvindo, setOuvindo] = useState(false);
  const [micAtivo, setMicAtivo] = useState(true);
  const [vozAtiva, setVozAtiva] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const abortControllerRef = useRef(new AbortController());
  const [gravandoVozId, setGravandoVozId] = useState(false);
  const [avisoVozId, setAvisoVozId] = useState('');
  const recRef = useRef(null);
  const audioRef = useRef(null);
  const fileInputRef = useRef(null);
  const pedidoInputRef = useRef(null);
  const previaInputRef = useRef(null);
  const filaRef = useRef([]);
  const enviandoRef = useRef(false);

  function exigirLogin() {
    if (usuario) return false;
    setMostrarAuth(true);
    return true;
  }

  function abrirAba(id) {
    if (!usuario && !ABAS_LIVRES.has(id)) {
      setAbaPendente(id);
      exigirLogin();
      return;
    }
    setAba(id);
  }

  async function sair() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (recRef.current) {
      try { recRef.current.stop(); } catch {}
      recRef.current = null;
    }
    try {
      await apiFetch('/auth/logout', { keepalive: true });
    } catch {}
    setUsuario(null);
    setProjetos([]);
    setCodigoAtual('');
    setImagemAtual('');
    setProjetoIdAtivo('');
    setPedido('');
    setFilaPerguntas([]);
    filaRef.current = [];
    enviandoRef.current = false;
    setImagensAnexas([]);
    try { localStorage.removeItem(CHAVE_HISTORICO_LOCAL); } catch {}
    setMensagens(MENSAGEM_INICIAL);
    setEnviando(false);
    setStatusStream('');
    setAgentes([]);
    setProgressoSegundos(0);
    setProgressoTokens(0);
    setStatusVoz('');
    setOuvindo(false);
    setMostrarAuth(false);
    setAbaPendente(null);
    setAba('prompt');
  }

  async function carregarPerfil() {
    try {
      const reg = await apiFetch('/reg');
      setAreas(reg.especialidades?.areas || []);
    } catch {}
    try {
      const [me, proj] = await Promise.all([apiFetch('/auth/me'), apiFetch('/api/projetos')]);
      setUsuario(me.usuario);
      if (me.usuario?.preferencias?.assistente_nome) setAssistenteNome(me.usuario.preferencias.assistente_nome);
      if (me.usuario?.preferencias?.modo_llm) setModoLlm(me.usuario.preferencias.modo_llm);
      setProjetos(proj.projetos || []);
      try {
        const hist = await apiFetch('/api/historico');
        const lista = (hist.mensagens || [])
          .map((h) => sanitizarMensagemLocal({ role: h.role, texto: h.texto, selo: h.selo, motor: h.motor, ts: h.criado_em }))
          .filter(Boolean);
        if (lista.length) setMensagens(lista);
      } catch {}
    } catch {
      setUsuario(null);
    }
  }

  useEffect(() => {
    localStorage.setItem('infoy_tema', tema);
    document.documentElement.setAttribute('data-tema', tema);
  }, [tema]);

  useEffect(() => {
    if (enviando) return;
    salvarHistoricoLocal(mensagens);
  }, [mensagens, enviando]);

  useEffect(() => {
    carregarPerfil();
    window.__registrarUso?.('/');
    (async () => {
      try {
        const r = await fetch('/health');
        if (r.ok) {
          const d = await r.json();
          setMetaChaveConfigurada(Boolean(d?.llm?.meta_chave_configurada));
        } else {
          setMetaChaveConfigurada(false);
        }
      } catch {
        setMetaChaveConfigurada(false);
      }
    })();
  }, []);

  useEffect(() => {
    window.__registrarUso?.(aba);
  }, [aba]);

  useEffect(() => {
    if (!enviando) return;
    const id = setInterval(() => setProgressoSegundos((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [enviando]);

  // Fila e estado de envio são gerenciados via refs (filaRef/enviandoRef) para evitar corridas;
  // o estado filaPerguntas/enviando serve apenas para renderização.

  useEffect(() => {
    function onKey(e) {
      const tag = e.target?.tagName;
      const digitando = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAba('prompt');
        setTimeout(() => pedidoInputRef.current?.focus(), 0);
        return;
      }
      if (e.key === '/' && !digitando) {
        e.preventDefault();
        pedidoInputRef.current?.focus();
        return;
      }
      if (e.key === 'Escape' && enviando) {
        abortControllerRef.current?.abort();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enviando]);

  async function falarTexto(texto) {
    if (!vozAtiva) return;
    const falavel = limparCodigoParaFala(texto);
    if (!falavel) return;

    if (usuario && idiomaVoz === 'pt-BR' && generoVoz === 'masculina') {
      try {
        const resp = await fetch('/api/assistente/falar', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto: falavel.slice(0, 380), assistente_nome: assistenteNome }),
        });
        if (resp.ok) {
          const blob = await resp.blob();
          const url = URL.createObjectURL(blob);
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current = null;
          }
          const audio = new Audio(url);
          audioRef.current = audio;
          audio.playbackRate = velocidadeVoz;
          audio.onended = () => URL.revokeObjectURL(url);
          await audio.play();
          return;
        }
      } catch {
        // Fallback para navegador
      }
    }
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(falavel.slice(0, 280));
    u.lang = idiomaVoz;
    u.rate = velocidadeVoz;
    const vozes = window.speechSynthesis.getVoices();
    const alvo = vozes.find(
      (v) =>
        v.lang.toLowerCase().startsWith(idiomaVoz.slice(0, 2).toLowerCase()) &&
        (generoVoz === 'feminina' ? /maria|luciana|francisca|female|zira|helena/i.test(v.name) : true),
    );
    if (alvo) u.voice = alvo;
    window.speechSynthesis.speak(u);
  }

  async function salvarAssistente(novoNome, novoModo) {
    setAssistenteNome(novoNome);
    setModoLlm(novoModo);
    try {
      await apiFetch('/api/assistente/preferencia', {
        method: 'POST',
        body: JSON.stringify({ assistente_nome: novoNome, modo_llm: novoModo }),
      });
    } catch {}
  }

  function lerArquivoImagem(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagensAnexas((prev) => [...prev.slice(-2), reader.result]);
      }
    };
    reader.readAsDataURL(file);
  }

  function lerArquivoMidia(file) {
    if (!file) return;
    if (file.type.startsWith('image/')) {
      lerArquivoImagem(file);
      return;
    }
    if (file.type.startsWith('video/')) {
      setStatusStream('🎞️ Extraindo quadros do vídeo para análise visual...');
      const url = URL.createObjectURL(file);
      const vid = document.createElement('video');
      vid.src = url;
      vid.muted = true;
      vid.onloadeddata = () => {
        const cap = (tempo) =>
          new Promise((resolve) => {
            vid.currentTime = Math.min(tempo, Math.max(0.1, (vid.duration || 1) - 0.1));
            vid.onseeked = () => {
              const canvas = document.createElement('canvas');
              canvas.width = Math.min(640, vid.videoWidth || 480);
              canvas.height = Math.round((canvas.width / (vid.videoWidth || 480)) * (vid.videoHeight || 270));
              canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
          });
        cap(0.2).then((frame) => {
          setImagensAnexas((prev) => [...prev.slice(-2), frame]);
          setStatusStream('🎞️ Quadro do vídeo anexado! Envie sua pergunta.');
          URL.revokeObjectURL(url);
        });
      };
      return;
    }
    if (file.type.startsWith('audio/')) {
      setStatusStream('🎧 Transcrevendo áudio com FFmpeg + Whisper local...');
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const ext = '.' + (file.name.split('.').pop() || 'mp3');
          const res = await apiFetch('/api/midia/transcrever', {
            method: 'POST',
            body: JSON.stringify({ dados_b64: String(reader.result || ''), extensao: ext }),
          });
          setPedido((p) => (p ? `${p} ${res.texto}` : res.texto || 'Analise este áudio.'));
          setStatusStream(res.texto ? '🎧 Áudio transcrito para a caixa de texto!' : '🎧 Áudio processado.');
        } catch (err) {
          setStatusStream(`⚠️ ${err.message}`);
        }
      };
      reader.readAsDataURL(file);
    }
  }

  async function gravarBiometriaVoz(modo) {
    if (exigirLogin()) return;
    if (gravandoVozId) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setAvisoVozId('⚠️ Navegador sem suporte a gravação de áudio.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const rota = modo === 'cadastrar' ? '/api/voz/cadastrar' : '/api/voz/verificar';
            const res = await apiFetch(rota, {
              method: 'POST',
              body: JSON.stringify({ dados_b64: String(reader.result || ''), extensao: '.webm', frase: 'Bom dia, Sr. Gilvan' }),
            });
            const msg = modo === 'cadastrar' ? res.mensagem : res.saudacao;
            setAvisoVozId(msg);
            if (msg) falarTexto(msg);
          } catch (err) {
            setAvisoVozId(`⚠️ ${err.message}`);
          } finally {
            setGravandoVozId(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      setGravandoVozId(true);
      setAvisoVozId(modo === 'cadastrar' ? '🎙️ Fale por 3s: "Bom dia, Sr. Gilvan"...' : '🎙️ Fale agora para confirmar sua voz...');
      rec.start();
      setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 3200);
    } catch {
      setAvisoVozId('🔒 Libere o microfone no navegador para usar Voz ID.');
    }
  }

  function aoColar(e) {
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) lerArquivoImagem(file);
      }
    }
  }

  async function alternarMicrofone() {
    if (!micAtivo) {
      setStatusVoz('🚫 Microfone desativado. Clique em "Mic OFF" no topo para reativar.');
      return;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusVoz('⚠️ Este navegador não suporta ditado nativo (use Chrome ou Edge). Você pode digitar normalmente.');
      return;
    }
    if (ouvindo && recRef.current) {
      recRef.current.__infoyCancelado = true;
      recRef.current.stop();
      setOuvindo(false);
      setStatusVoz('');
      return;
    }

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        setStatusVoz('🔒 Microfone bloqueado. Clique no cadeado da barra de endereço e libere o microfone.');
        return;
      }
    }

    const rec = new SpeechRec();
    rec.lang = idiomaVoz;
    rec.interimResults = true;
    rec.continuous = false;
    let textoFinal = '';

    rec.onstart = () => {
      setOuvindo(true);
      setStatusVoz(`🎙️ Ouvindo (${idiomaVoz})... fale agora!`);
    };

    rec.onresult = (ev) => {
      let parcial = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const trans = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) textoFinal += trans + ' ';
        else parcial += trans;
      }
      setPedido((textoFinal + parcial).trim());
    };

    rec.onerror = (ev) => {
      setOuvindo(false);
      const mapa = {
        'not-allowed': '🔒 Permissão de microfone negada no navegador.',
        'no-speech': '🔇 Nenhuma fala detectada. Fale mais perto do microfone.',
        network: '🌐 O serviço de transcrição do navegador falhou (erro network). Digite ou tente no Chrome/Edge.',
        'audio-capture': '🎤 Nenhum microfone físico encontrado.',
      };
      setStatusVoz(mapa[ev.error] || `⚠️ Erro de voz: ${ev.error}`);
    };

    rec.onend = () => {
      recRef.current = null;
      setOuvindo(false);
      if (!rec.__infoyCancelado && textoFinal.trim()) {
        setStatusVoz('');
        enfileirarPedido(textoFinal.trim());
      }
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setOuvindo(false);
      setStatusVoz('⚠️ Não foi possível iniciar o microfone. Tente clicar novamente.');
    }
  }

  function alternarMicAtivo() {
    if (micAtivo && recRef.current && ouvindo) {
      recRef.current.__infoyCancelado = true;
      recRef.current.stop();
      setOuvindo(false);
      setStatusVoz('');
    }
    setMicAtivo((m) => !m);
  }

  async function carregarProjetoNoEstudio(pid) {
    setProjetoIdAtivo(pid);
    if (!pid) {
      setMostrarNovoProj(true);
      return;
    }
    setMostrarNovoProj(false);
    try {
      const res = await apiFetch(`/api/projetos/${pid}`);
      const html = res.projeto?.arquivos?.['index.html'] || '';
      if (html) setCodigoAtual(html);
    } catch {}
  }

  function abrirCriacaoNoPreview(m) {
    if (m?.codigo) {
      setCodigoAtual(m.codigo);
      salvarCriacaoLocal(m.codigo);
    }
    if (m?.imagem) setImagemAtual(m.imagem);
    setAbaDireita('preview');
    if (aba !== 'prompt' && aba !== 'estudio') setAba('estudio');
  }

  async function salvarNoGit({ codigo, nome, projetoId, descricao }) {
    const res = await apiFetch('/api/git/salvar', {
      method: 'POST',
      body: JSON.stringify({
        projeto_id: projetoId ? Number(projetoId) : null,
        nome,
        codigo,
        descricao,
      }),
    });
    setProjetoIdAtivo(String(res.projeto_id));
    return res;
  }

  async function aprovarIniciarProjeto(e) {
    e.preventDefault();
    if (!novoProjNome.trim()) return;
    try {
      const res = await apiFetch('/api/projetos/iniciar', {
        method: 'POST',
        body: JSON.stringify({ nome: novoProjNome.trim(), pasta_destino: novoProjPasta.trim() }),
      });
      const codigo = res.projeto.codigo || '';
      setProjetoIdAtivo(res.projeto.id ? String(res.projeto.id) : '');
      setCodigoAtual(codigo);
      salvarCriacaoLocal(codigo);
      setAbaDireita('preview');
      setMostrarNovoProj(false);
      if (!res.projeto.id || !usuario) {
        setAvisoEditor('📁 Prévia criada sem salvar. Faça login para gravar o projeto.');
        return;
      }
      let aviso = `📁 Pasta aprovada e criada: ${res.projeto.pasta}`;
      try {
        const salvo = await salvarNoGit({
          codigo,
          nome: res.projeto.nome,
          projetoId: res.projeto.id,
          descricao: 'Projeto criado no Estúdio',
        });
        aviso += ` • ✅ Versão v${salvo.versao.numero_versao} salva na INfoY Git Própria!`;
      } catch (err) {
        aviso += ` • ⚠️ ${err.message}`;
      }
      setAvisoEditor(aviso);
      try {
        const proj = await apiFetch('/api/projetos');
        setProjetos(proj.projetos || []);
      } catch {}
    } catch (err) {
      setAvisoEditor(`⚠️ ${err.message}`);
    }
  }

  async function salvarCodigoManualNoGit() {
    if (exigirLogin()) return;
    if (!codigoAtual.trim()) return;
    setAvisoEditor('');
    try {
      const res = await salvarNoGit({
        codigo: codigoAtual,
        nome: 'Projeto Estúdio INfoY',
        projetoId: projetoIdAtivo,
        descricao: 'Edição manual salva pelo Estúdio',
      });
      setAvisoEditor(`✅ Versão v${res.versao.numero_versao} salva na INfoY Git Própria!`);
      const proj = await apiFetch('/api/projetos');
      setProjetos(proj.projetos || []);
    } catch (err) {
      setAvisoEditor(`⚠️ ${err.message}`);
    }
  }

  function baixarHtml() {
    if (!codigoAtual) return;
    const blob = new Blob([codigoAtual], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `infoy-projeto-${projetoIdAtivo || 'novo'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function aplicarSkill(skill) {
    const texto = montarTextoSkill(skill, profissao);
    setNomeSkillAtiva(skill.label);
    setPreviaSkill(texto);
    requestAnimationFrame(() => previaInputRef.current?.focus());
  }

  function fecharPreviaSkill() {
    setPreviaSkill('');
    setNomeSkillAtiva('');
    pedidoInputRef.current?.focus();
  }

  function enviarPreviaSkill() {
    const texto = previaSkill.trim();
    if (!texto) return;
    fecharPreviaSkill();
    requestAnimationFrame(() => enfileirarPedido(texto));
  }

  function enfileirarPedido(textoManual) {
    const texto = (textoManual ?? pedido).trim();
    const imgs = [...imagensAnexas];
    if (!texto && imgs.length === 0) return;
    setPedido('');
    setImagensAnexas([]);
    const item = { id: `${Date.now()}-${Math.random()}`, texto, imagens: imgs };
    if (enviandoRef.current) {
      const novo = [...filaRef.current, item];
      filaRef.current = novo;
      setFilaPerguntas(novo);
      return;
    }
    // Não está enviando: enfileira e já dispara o primeiro item (FIFO),
    // evitando que itens enfileirados travem quando a fila não está vazia.
    const comNovo = [...filaRef.current, item];
    const [proxima, ...resto] = comNovo;
    filaRef.current = resto;
    setFilaPerguntas(resto);
    enviarPedido(proxima.texto, proxima.imagens);
  }

  function removerDaFila(id) {
    setFilaPerguntas((f) => {
      const novo = f.filter((item) => item.id !== id);
      filaRef.current = novo;
      return novo;
    });
  }

  function limparFila() {
    filaRef.current = [];
    setFilaPerguntas([]);
  }

  function pararTudo() {
    abortControllerRef.current?.abort();
    filaRef.current = [];
    setFilaPerguntas([]);
  }

  async function enviarPedido(textoManual, imagensManual) {
    const texto = (textoManual ?? pedido).trim();
    const imgsEnviar = imagensManual ?? [...imagensAnexas];
    if ((!texto && imgsEnviar.length === 0) || enviandoRef.current) return;

    const promptFinal = texto || 'Analise esta imagem em detalhes e diga o que vê e o próximo passo.';
    if (promptFinal.toUpperCase().includes('PAUSA') && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    const historicoRecente = mensagens.slice(-8).map((m) => ({ role: m.role, texto: m.texto }));
    const idxIa = mensagens.length + 1;

    const agora = new Date().toISOString();
    setMensagens((m) => [
      ...m,
      { role: 'user', texto: promptFinal, imagens: imgsEnviar, ts: agora },
      { role: 'ia', texto: '', streaming: true, ts: agora },
    ]);
    if (usuario) {
      apiFetch('/api/historico', {
        method: 'POST',
        body: { role: 'user', texto: promptFinal.slice(0, 8000) },
      }).catch(() => {});
    }
    enviandoRef.current = true;
    setEnviando(true);
    setProgressoSegundos(0);
    setProgressoTokens(0);
    setStatusStream('Conectando ao motor...');

    let textoFinal = '';
    let ultimoCodigoAoVivo = '';
    let ultimoPreviewTs = 0;
    try {
      await apiStream(
        '/api/criar/stream',
        {
          pedido: promptFinal,
          projeto_id: projetoIdAtivo ? Number(projetoIdAtivo) : null,
          profissao,
          assistente_nome: assistenteNome,
          modo_llm: modoLlm,
          historico: historicoRecente,
          imagens: imgsEnviar,
          codigo_atual: codigoAtual || null,
          modo_economico: modoEconomico,
        },
        (ev) => {
          if (ev.tipo === 'status') {
            setStatusStream(ev.mensagem || '');
          } else if (ev.tipo === 'token') {
            textoFinal += ev.texto || '';
            setProgressoTokens((t) => t + (ev.texto || '').length);
            const parcial = extrairHtmlParcial(textoFinal);
            if (parcial && parcial !== ultimoCodigoAoVivo && Date.now() - ultimoPreviewTs > 300) {
              ultimoCodigoAoVivo = parcial;
              ultimoPreviewTs = Date.now();
              setCodigoAtual(parcial);
            }
            setMensagens((prev) =>
              prev.map((item, idx) => (idx === idxIa ? { ...item, texto: textoFinal, motor: ev.motor_usado } : item)),
            );
          } else if (ev.tipo === 'imagem') {
            setStatusStream('🎨 Imagem pronta!');
            setImagemAtual(ev.imagem);
            setMensagens((prev) =>
              prev.map((item, idx) =>
                idx === idxIa
                  ? { ...item, imagem: ev.imagem, imagemPrompt: ev.prompt, imagemProvedor: ev.provedor }
                  : item,
              ),
            );
          } else if (ev.tipo === 'fim') {
            setStatusStream('');
            const respostaCompleta = ev.resposta || textoFinal;
            setMensagens((prev) =>
              prev.map((item, idx) =>
                idx === idxIa
                  ? {
                      ...item,
                      texto: respostaCompleta,
                      selo: ev.selo,
                      motor: ev.motor_usado,
                      fontes: ev.fontes_web || [],
                      ...(ev.codigo ? { codigo: ev.codigo } : {}),
                      ...(ev.imagem ? { imagem: ev.imagem, imagemPrompt: ev.imagem_prompt, imagemProvedor: ev.imagem_provedor } : {}),
                      streaming: false,
                    }
                  : item,
              ),
            );
            setAgentes(ev.agentes || []);
            if (ev.imagem) setImagemAtual(ev.imagem);
            if (ev.codigo) {
              setCodigoAtual(ev.codigo);
              salvarCriacaoLocal(ev.codigo);
              setAbaDireita('preview');
            }
            if (ev.projeto_id) setProjetoIdAtivo(String(ev.projeto_id));
            if (typeof ev.tokens_usados === 'number') setTokensSessao((t) => t + ev.tokens_usados);
            if (typeof ev.saldo_bvc === 'number') {
              setUsuario((u) => (u ? { ...u, saldo_bvc: ev.saldo_bvc } : u));
            }
            if (usuario) {
              apiFetch('/api/historico', {
                method: 'POST',
                body: {
                  role: 'ia',
                  texto: String(respostaCompleta || '').slice(0, 8000),
                  selo: ev.selo || '',
                  motor: ev.motor_usado || '',
                },
              }).catch(() => {});
            }
            if (!ev.pausado) falarTexto(respostaCompleta);
          }
        },
        abortControllerRef.current.signal,
      );
      if (usuario) {
        try {
          const proj = await apiFetch('/api/projetos');
          setProjetos(proj.projetos || []);
        } catch {}
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setStatusStream('');
        const semAcesso = err.message === 'Sem ligação com o servidor. Verifique a internet.' || /faça login/i.test(err.message);
        if (!textoFinal && semAcesso) {
          const codigoOffline = gerarCodigoOffline(promptFinal);
          const avisoOffline = '⚠️ IA indisponível agora. Criei uma prévia local no Preview.';
          setMensagens((prev) =>
            prev.map((item, idx) =>
              idx === idxIa
                ? { ...item, texto: avisoOffline, selo: '✅ SELO LOCAL INfoY', motor: 'offline-local', streaming: false }
                : item,
            ),
          );
          setAgentes([]);
          setCodigoAtual(codigoOffline);
          salvarCriacaoLocal(codigoOffline);
          setAbaDireita('preview');
          falarTexto(avisoOffline);
        } else {
          setMensagens((prev) =>
            prev.map((item, idx) => (idx === idxIa ? { ...item, texto: `⚠️ ${err.message}`, streaming: false } : item)),
          );
        }
      }
    } finally {
      abortControllerRef.current = new AbortController();
      enviandoRef.current = false;
      setEnviando(false);
      setProgressoSegundos(0);
      setProgressoTokens(0);
      // Drena o próximo item da fila (ref-based) sem depender de efeito.
      const fila = filaRef.current;
      if (fila && fila.length > 0) {
        const [proxima, ...resto] = fila;
        filaRef.current = resto;
        setFilaPerguntas(resto);
        enviarPedido(proxima.texto, proxima.imagens);
      }
    }
  }

  async function gerarVideo() {
    const prompt = pedido.trim();
    if (!prompt || gerandoVideo) return;
    if (!usuario) { setMostrarAuth(true); return; }
    setGerandoVideo(true);
    setVideoUrl('');
    try {
      const r = await apiFetch('/api/video/gerar', {
        method: 'POST',
        body: { prompt, duration_s: 5, resolution: '720p' },
      });
      if (r?.ok && r.url) {
        setVideoUrl(r.url);
      } else {
        alert(r?.detail || r?.status || 'Não foi possível gerar o vídeo.');
      }
    } catch (e) {
      alert(`Erro: ${e?.message || e}`);
    } finally {
      setGerandoVideo(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: 'var(--painel)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 21 }}>
            {assistenteNome === 'INfoY IA' ? (
              <>INfoY <span style={{ color: 'var(--orange)' }}>IA</span></>
            ) : (
              <>{assistenteNome} <span style={{ color: 'var(--orange)', fontSize: 13 }}>• INfoY</span></>
            )}
          </b>
          <span style={{ fontSize: 11, padding: '4px 10px', borderRadius: 999, background: '#112a1d', color: 'var(--ok-texto)', border: '1px solid #22c55e55' }}>
            🛡️ Escudo: Direito à Vida Preservado
          </span>
          {usuario ? (
            <span style={{ fontSize: 12, padding: '4px 10px', borderRadius: 999, background: 'var(--surface-2)', color: 'var(--roxo-texto)' }}>
              🪙 {usuario.saldo_bvc} BVC
            </span>
          ) : (
            <button className="btn-primary" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => setMostrarAuth(true)}>
              Entrar / Cadastrar
            </button>
          )}
          <select className="input-dark" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={assistenteNome} onChange={(e) => salvarAssistente(e.target.value, modoLlm)}>
            <option value="INfoY IA">Assistente: INfoY IA</option>
            <option value="João">Assistente: João</option>
            <option value="José">Assistente: José</option>
          </select>
          <select className="input-dark" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={modoLlm} onChange={(e) => salvarAssistente(assistenteNome, e.target.value)}>
            <option value="ollama">🧠 IA Real Local (Ollama)</option>
            <option value="bonsai">🌲 Bonsai 27B (local, alta qualidade)</option>
            <option value="groq">☁️ Groq (Nuvem)</option>
            <option value="meta">✨ Meta Muse (Nuvem)</option>
            <option value="local">⚡ Modo Template Offline</option>
          </select>
          {modoLlm === 'meta' && (
            <span style={{ fontSize: 11, padding: '4px 8px', borderRadius: 999, background: metaChaveConfigurada ? '#112a1d' : '#2a1111', color: metaChaveConfigurada ? 'var(--ok-texto)' : 'var(--err-texto, #f87171)', border: `1px solid ${metaChaveConfigurada ? '#22c55e55' : '#ef444455'}` }}>
              {metaChaveConfigurada === null ? '⏳ Verificando chave...' : metaChaveConfigurada ? '✅ META_API_KEY configurada' : '⚠️ META_API_KEY ausente no .env'}
            </span>
          )}
          <select className="input-dark" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={generoVoz} onChange={(e) => setGeneroVoz(e.target.value)}>
            <option value="masculina">🗣️ Voz Masculina</option>
            <option value="feminina">🗣️ Voz Feminina</option>
          </select>
          <select className="input-dark" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={idiomaVoz} onChange={(e) => setIdiomaVoz(e.target.value)}>
            <option value="pt-BR">🇧🇷 PT-BR</option>
            <option value="en-US">🇺🇸 EN-US</option>
          </select>
          <select className="input-dark" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={velocidadeVoz} onChange={(e) => setVelocidadeVoz(Number(e.target.value))} title="Velocidade da fala até 3x">
            <option value={0.75}>🐢 0.75x</option>
            <option value={1}>🔊 1x</option>
            <option value={1.25}>⚡ 1.25x</option>
            <option value={1.5}>⚡ 1.5x</option>
            <option value={2}>🚀 2x</option>
            <option value={3}>🚀 3x</option>
          </select>
          <span style={{ fontSize: 11.5, padding: '4px 9px', borderRadius: 999, background: 'var(--surface-2)', color: 'var(--info)' }} title="Tokens usados nesta sessão">
            🔢 {tokensSessao} tok
          </span>
        </div>

        <nav style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            ['prompt', '🎯 Prompt'],
            ['estudio', '🧠 Estúdio'],
            ['evolucao', '📊 Evolução & Admin'],
            ['git', '💾 Git Próprio'],
            ['loja', '🏪 Loja & BVC'],
            ['docs', '📚 Central Docs'],
            ['suporte', '🆘 Ajuda & LGPD'],
          ].map(([id, label]) => (
            <button key={id} className={aba === id ? 'btn-primary' : 'btn-ghost'} onClick={() => abrirAba(id)}>
              {label}
            </button>
          ))}
          <button className="btn-ghost" onClick={() => setTema((t) => (t === 'claro' ? 'escuro' : 'claro'))} title="Alternar tema claro e escuro" style={{ padding: '5px 10px', fontSize: 12 }}>
            {tema === 'claro' ? '🌙 Escuro' : '☀️ Claro'}
          </button>
          <button className="btn-ghost" onClick={() => gravarBiometriaVoz('cadastrar')} disabled={gravandoVozId} title="Cadastrar sua voz no PostgreSQL">
            🎙️ Cadastrar Voz
          </button>
          <button className="btn-ghost" onClick={() => gravarBiometriaVoz('verificar')} disabled={gravandoVozId} title="Testar reconhecimento vocal">
            🔐 Voz ID
          </button>
          <button className="btn-ghost" onClick={alternarMicAtivo}>
            {micAtivo ? '🎤 Mic ON' : '🚫 Mic OFF'}
          </button>
          <button
            className="btn-ghost"
            onClick={() => {
              setVozAtiva((v) => {
                if (v) {
                  if (window.speechSynthesis) window.speechSynthesis.cancel();
                  if (audioRef.current) {
                    audioRef.current.pause();
                    audioRef.current = null;
                  }
                }
                return !v;
              });
            }}
          >
            {vozAtiva ? '🔊 Som ON' : '🔇 Som OFF'}
          </button>
          {usuario && <button className="btn-ghost" onClick={sair}>Sair</button>}
        </nav>
      </header>
      {avisoVozId && (
        <div style={{ padding: '8px 20px', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)', fontSize: 13, color: 'var(--aviso)' }}>
          {avisoVozId}
        </div>
      )}

      <main style={{ flex: 1, padding: 16, maxWidth: 1440, width: '100%', margin: '0 auto' }}>
        {aba === 'prompt' && (
          <PromptPage
            mensagens={mensagens}
            statusStream={statusStream}
            agentes={agentes}
            enviando={enviando}
            progressoSegundos={progressoSegundos}
            progressoTokens={progressoTokens}
            codigoAtual={codigoAtual}
            statusVoz={statusVoz}
            ouvindo={ouvindo}
            pedido={pedido}
            setPedido={setPedido}
            imagensAnexas={imagensAnexas}
            setImagensAnexas={setImagensAnexas}
            pedidoInputRef={pedidoInputRef}
            fileInputRef={fileInputRef}
            onEnviar={() => enfileirarPedido()}
            onParar={pararTudo}
            onMicrofone={alternarMicrofone}
            onAoColar={aoColar}
            onArquivo={lerArquivoMidia}
            onBaixar={baixarHtml}
            onAbrirCriacao={abrirCriacaoNoPreview}
            ultimaImagem={imagemAtual}
            filaPerguntas={filaPerguntas}
            onRemoverFila={removerDaFila}
            onLimparFila={limparFila}
          />
        )}

        {aba === 'estudio' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
            <div className="glass" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--orange)' }}>⚡ 7 Cérebros • Visão • Pesquisa • Streaming</span>
                <select className="input-dark" style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} value={profissao} onChange={(e) => setProfissao(e.target.value)}>
                  <option value="geral">Modo Geral</option>
                  {areas.map((a) => (
                    <optgroup key={a.id} label={a.area}>
                      {a.profissoes.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {COMANDOS.map((c) => (
                  <button key={c} className="btn-ghost" style={{ fontSize: 11, padding: '4px 9px' }} onClick={() => setPedido((p) => (p ? `${c}: ${p}` : c))}>
                    {c}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--orange)' }}>✨ Skills prontas:</span>
                {SKILLS.map((s) => (
                  <button key={s.label} type="button" className="btn-ghost" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => aplicarSkill(s)}>
                    {s.label}
                  </button>
                ))}
                <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Toque numa skill: veja o pedido completo abaixo, corrija se quiser e toque em Enviar.</span>
              </div>

              {previaSkill && (
                <div style={{ border: '1px solid var(--orange)', borderRadius: 12, padding: 12, display: 'grid', gap: 8, background: 'var(--painel-2)' }}>
                  <label htmlFor="previa-skill" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--orange)' }}>
                    ✏️ Prévia da skill {nomeSkillAtiva} — corrija antes de enviar
                  </label>
                  <textarea
                    id="previa-skill"
                    ref={previaInputRef}
                    className="input-dark"
                    value={previaSkill}
                    onChange={(e) => setPreviaSkill(e.target.value)}
                    rows={4}
                    style={{ resize: 'vertical', fontSize: 13, lineHeight: 1.45 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') fecharPreviaSkill();
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) enviarPreviaSkill();
                    }}
                  />
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Ctrl+Enter envia. Esc volta ao campo de pedido.</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn-primary" style={{ padding: '7px 14px', fontSize: 12 }} onClick={enviarPreviaSkill} disabled={!previaSkill.trim() || enviando}>
                      Enviar pedido da skill
                    </button>
                    <button type="button" className="btn-ghost" style={{ padding: '7px 14px', fontSize: 12 }} onClick={fecharPreviaSkill}>
                      Fechar prévia
                    </button>
                  </div>
                </div>
              )}

              <ListaMensagens mensagens={mensagens} altura={340} maxWidth="90%" onAbrirCriacao={abrirCriacaoNoPreview} />

              <ProgressoIA
                statusStream={statusStream}
                enviando={enviando}
                progressoSegundos={progressoSegundos}
                progressoTokens={progressoTokens}
                agentes={agentes}
                vazio={null}
              />

              <AvisoVoz texto={statusVoz} />

              {imagensAnexas.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {imagensAnexas.map((img, idx) => (
                    <div key={idx} style={{ position: 'relative' }}>
                      <img src={img} alt="Preview anexo" style={{ height: 54, borderRadius: 8, border: '1px solid var(--orange)' }} />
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

              {filaPerguntas.length > 0 && (
                <div style={{ fontSize: 12, color: 'var(--orange)' }}>
                  📋 Fila ({filaPerguntas.length}): {filaPerguntas.map((f) => f.texto || 'imagem').join(' • ')}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,audio/*,video/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) lerArquivoMidia(f);
                    e.target.value = '';
                  }}
                />
                <button type="button" className="btn-ghost" onClick={() => fileInputRef.current?.click()} title="Importar Foto, Áudio ou Vídeo">
                  📎
                </button>
                <button type="button" className={`btn-ghost ${ouvindo ? 'mic-live' : ''}`} onClick={alternarMicrofone} title="Falar por voz">
                  {ouvindo ? '⏹️' : '🎤'}
                </button>
                <input
                  ref={pedidoInputRef}
                  className="input-dark"
                  placeholder="Converse, peça um app/jogo ou cole um print (Ctrl+V)...  [ / foca, Esc cancela, Ctrl+K foca ]"
                  value={pedido}
                  onChange={(e) => setPedido(e.target.value)}
                  onPaste={aoColar}
                  onKeyDown={(e) => e.key === 'Enter' && enfileirarPedido()}
                />
                <button className="btn-primary" onClick={() => enfileirarPedido()}>
                  {enviando ? '➕ Enfileirar' : 'Enviar'}
                </button>
                <button type="button" className="btn-ghost" onClick={gerarVideo} disabled={gerandoVideo} title="Gerar vídeo com Pika Labs (requer login e PIKA_API_KEY)">
                  {gerandoVideo ? '⏳ Gerando...' : '🎬 Vídeo'}
                </button>
                {enviando && (
                  <button
                    className="btn-ghost"
                    onClick={pararTudo}
                    title="Cancelar stream e limpar a fila"
                    style={{ padding: '5px 10px', fontSize: 12, marginLeft: 8, borderColor: '#ef4444', color: '#f87171' }}
                  >
                    ⏹️ Parar
                  </button>
                )}
              </div>
              {videoUrl && (
                <div style={{ marginTop: 8 }}>
                  <video src={videoUrl} controls autoPlay style={{ width: '100%', maxHeight: 360, borderRadius: 8 }} />
                </div>
              )}
            </div>

            <div className="glass" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button className={abaDireita === 'preview' ? 'btn-purple' : 'btn-ghost'} style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setAbaDireita('preview')}>
                    🖥️ Preview
                  </button>
                  <button className={abaDireita === 'codigo' ? 'btn-purple' : 'btn-ghost'} style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setAbaDireita('codigo')}>
                    💻 Código Fonte
                  </button>
                  <button className="btn-ghost" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setMostrarNovoProj((v) => !v)}>
                    📁 Novo Projeto
                  </button>
                </div>
                <select className="input-dark" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={projetoIdAtivo} onChange={(e) => carregarProjetoNoEstudio(e.target.value)}>
                  <option value="">✨ Novo Projeto</option>
                  {projetos.map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.id} — {p.nome}
                    </option>
                  ))}
                </select>
              </div>

              {mostrarNovoProj && (
                <form onSubmit={aprovarIniciarProjeto} style={{ background: 'var(--painel-2)', border: '1px solid var(--orange)', borderRadius: 12, padding: 12, display: 'grid', gap: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--orange)' }}>📁 Aprovar Nome e Pasta do Novo Projeto</div>
                  <input className="input-dark" placeholder="Nome do projeto (ex: Loja Bitverso)" value={novoProjNome} onChange={(e) => setNovoProjNome(e.target.value)} required />
                  <input className="input-dark" placeholder="Pasta local (opcional, padrão: Documentos\\INfoY_Projetos\\...)" value={novoProjPasta} onChange={(e) => setNovoProjPasta(e.target.value)} />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn-primary" style={{ padding: '6px 14px', fontSize: 12 }}>✅ Aprovar e Iniciar</button>
                    <button type="button" className="btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setMostrarNovoProj(false)}>Cancelar</button>
                  </div>
                </form>
              )}

              {abaDireita === 'preview' ? (
                imagemAtual || codigoAtual ? (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {enviando && <div style={{ fontSize: 11.5, color: 'var(--info)' }}>● Atualizando o preview ao vivo...</div>}
                    {imagemAtual && (
                      <div style={{ display: 'grid', gap: 6 }}>
                        <img
                          src={imagemAtual}
                          alt="Imagem criada pela INfoY IA"
                          style={{ width: '100%', borderRadius: 12, border: '1px solid var(--border)', display: 'block' }}
                        />
                        <a href={imagemAtual} download="infoy-ia-imagem" style={{ fontSize: 12, color: 'var(--info)' }}>
                          ⬇️ Baixar imagem
                        </a>
                      </div>
                    )}
                    {codigoAtual && (
                      <iframe
                        title="Preview INfoY IA"
                        srcDoc={codigoAtual}
                        sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
                        referrerPolicy="no-referrer"
                        style={{ width: '100%', height: 420, borderRadius: 12, border: '1px solid var(--border)', background: '#000' }}
                      />
                    )}
                  </div>
                ) : (
                  <div style={{ height: 420, display: 'grid', placeItems: 'center', background: 'var(--input)', borderRadius: 12, color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                    Peça uma imagem, um gráfico ou "Crie uma calculadora financeira moderna" para ver a criação rodar ao vivo aqui!
                  </div>
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <textarea
                    className="input-dark"
                    value={codigoAtual}
                    onChange={(e) => setCodigoAtual(e.target.value)}
                    placeholder="O código HTML/CSS/JS gerado aparece aqui para você editar manualmente..."
                    style={{ height: 375, fontFamily: 'Consolas, monospace', fontSize: 12.5, lineHeight: 1.45, resize: 'vertical' }}
                  />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button className="btn-primary" style={{ padding: '7px 14px', fontSize: 12 }} onClick={salvarCodigoManualNoGit}>
                      💾 Salvar no Git Próprio
                    </button>
                    <button className="btn-ghost" style={{ padding: '7px 14px', fontSize: 12 }} onClick={baixarHtml} disabled={!codigoAtual}>
                      ⬇️ Baixar .html
                    </button>
                    {avisoEditor && <span style={{ fontSize: 12, color: 'var(--green)' }}>{avisoEditor}</span>}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {aba === 'evolucao' && (
      <Suspense fallback={<div style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>Carregando Evolução & Admin...</div>}>
        <EvolucaoAdminTab />
      </Suspense>)}

        {aba === 'git' && (
      <Suspense fallback={<div style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>Carregando Git Próprio...</div>}>
        <GitTimelineTab
          projetos={projetos}
          onRestoreCode={(html) => {
            setCodigoAtual(html);
            setAbaDireita('preview');
            setAba('estudio');
          }}
        />
      </Suspense>)}

        {aba === 'loja' && (
      <Suspense fallback={<div style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>Carregando Loja & Afiliados...</div>}>
        <MarketplaceAfiliadoTab usuario={usuario} lastCode={codigoAtual} onRefreshUser={carregarPerfil} />
      </Suspense>)}

        {aba === 'docs' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="glass" style={{ padding: 18 }}>
              <h3 style={{ margin: '0 0 8px', color: 'var(--orange)' }}>📚 Central de Documentação — Arquitetura & Agentes</h3>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>
                Tudo o que você cria passa pelo Orquestrador → 7 Cérebros (Ollama gemma3:4b + Visão + Pesquisa Web) → Escudo Constitucional (Direito à Vida & LGPD) → INfoY Git Própria (PostgreSQL `43153`), pronto para subir ao Git e publicar no Cloudflare Workers.
              </p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
              {DOCS_AGENTES.map(([titulo, desc]) => (
                <div key={titulo} className="glass" style={{ padding: 14 }}>
                  <div style={{ fontWeight: 700, marginBottom: 6 }}>{titulo}</div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>{desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {aba === 'suporte' && (
      <Suspense fallback={<div style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>Carregando Ajuda & LGPD...</div>}>
        <SuporteLgpdTab usuario={usuario} onLogout={sair} />
      </Suspense>)}
      </main>
      {mostrarAuth && !usuario && (
        <AuthScreen
          onClose={() => {
            setMostrarAuth(false);
            setAbaPendente(null);
          }}
          onSuccess={(u) => {
            setUsuario(u);
            setMostrarAuth(false);
            carregarPerfil();
            if (abaPendente) {
              setAba(abaPendente);
              setAbaPendente(null);
            }
          }}
        />
      )}
    </div>
  );
}
