import React, { useEffect, useRef, useState, Suspense } from 'react';
import { apiFetch, apiStream } from './api';
import { SKILLS, montarTextoSkill } from './skills';
import { gerarCodigoOffline } from './offlineTemplates';
import AuthScreen from './components/AuthScreen';
import PromptPage from './components/PromptPage';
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
  ['🎨 Agente Artista', 'Analisa imagens/prints enviados (Visão) e cria direção visual e capas.'],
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
    texto: 'Fala, Gilvan! Estou rodando com o motor real (Ollama gemma3:4b + Visão + Pesquisa Web + Voz + Git Próprio). Peça para criar algo, envie um print ou converse comigo direto.',
  },
];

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
  const [idiomaVoz, setIdiomaVoz] = useState('pt-BR');
  const [generoVoz, setGeneroVoz] = useState('masculina');
  const [velocidadeVoz, setVelocidadeVoz] = useState(1.0);
  const [modoEconomico, setModoEconomico] = useState(false);
  const [tokensSessao, setTokensSessao] = useState(0);
  const [mensagens, setMensagens] = useState(MENSAGEM_INICIAL);
  const [pedido, setPedido] = useState('');
  const [previaSkill, setPreviaSkill] = useState('');
  const [nomeSkillAtiva, setNomeSkillAtiva] = useState('');
  const [imagensAnexas, setImagensAnexas] = useState([]);
  const [statusVoz, setStatusVoz] = useState('');
  const [statusStream, setStatusStream] = useState('');
  const [progressoSegundos, setProgressoSegundos] = useState(0);
  const [progressoTokens, setProgressoTokens] = useState(0);
  const [agentes, setAgentes] = useState([]);
  const [codigoAtual, setCodigoAtual] = useState('');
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
  const chatScrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const pedidoInputRef = useRef(null);
  const previaInputRef = useRef(null);

  function exigirLogin() {
    if (usuario) return false;
    setMostrarAuth(true);
    return true;
  }

  function abrirAba(id) {
    if (id !== 'estudio' && id !== 'docs' && id !== 'prompt' && exigirLogin()) return;
    setAba(id);
  }

  function sair() {
    setUsuario(null);
    setProjetos([]);
    setCodigoAtual('');
    setProjetoIdAtivo('');
    setPedido('');
    setImagensAnexas([]);
    setMensagens(MENSAGEM_INICIAL);
    setAba('prompt');
  }

  async function carregarPerfil() {
    // Token agora vem via cookie httpOnly; credentials: 'include' envia automaticamente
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
    } catch {
      setUsuario(null);
    }
  }

  useEffect(() => {
    localStorage.setItem('infoy_tema', tema);
    document.documentElement.setAttribute('data-tema', tema);
  }, [tema]);

  useEffect(() => {
    carregarPerfil();
    window.__registrarUso?.('/');
  }, []);

  useEffect(() => {
    window.__registrarUso?.(aba);
  }, [aba]);

  useEffect(() => {
    if (!enviando) return;
    const id = setInterval(() => setProgressoSegundos((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [enviando]);

  useEffect(() => {
    function onKey(e) {
      const tag = e.target?.tagName;
      const digitando = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        pedidoInputRef.current?.focus();
        setAba('prompt');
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

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [mensagens, statusStream]);

  async function falarTexto(texto) {
    if (!vozAtiva) return;
    const falavel = limparCodigoParaFala(texto);
    if (!falavel) return;

    if (idiomaVoz === 'pt-BR' && generoVoz === 'masculina') {
      try {
        // Token agora disponível via request.headers.cookie automaticamente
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
        Promise.all([cap(0.2)]).then((frames) => {
          setImagensAnexas((prev) => [...prev.slice(-2), ...frames]);
          setStatusStream('🎞️ Quadro do vídeo anexado! Envie sua pergunta.');
          URL.revokeObjectURL(url);
        });
      };
      return;
    }
    if (file.type.startsWith('audio/')) {
      if (exigirLogin()) return;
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
      setOuvindo(false);
      if (textoFinal.trim()) {
        setStatusVoz('');
        enviarPedido(textoFinal.trim());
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

  async function aprovarIniciarProjeto(e) {
    e.preventDefault();
    if (exigirLogin()) return;
    if (!novoProjNome.trim()) return;
    try {
      const res = await apiFetch('/api/projetos/iniciar', {
        method: 'POST',
        body: JSON.stringify({ nome: novoProjNome.trim(), pasta_destino: novoProjPasta.trim() }),
      });
      setProjetoIdAtivo(String(res.projeto.id));
      setCodigoAtual(res.projeto.codigo);
      setMostrarNovoProj(false);
      setAvisoEditor(`📁 Pasta aprovada e criada: ${res.projeto.pasta}`);
      const proj = await apiFetch('/api/projetos');
      setProjetos(proj.projetos || []);
    } catch (err) {
      setAvisoEditor(`⚠️ ${err.message}`);
    }
  }

  async function salvarCodigoManualNoGit() {
    if (exigirLogin()) return;
    if (!codigoAtual.trim()) return;
    setAvisoEditor('');
    try {
      const res = await apiFetch('/api/git/salvar', {
        method: 'POST',
        body: JSON.stringify({
          projeto_id: projetoIdAtivo ? Number(projetoIdAtivo) : null,
          nome: 'Projeto Estúdio INfoY',
          codigo: codigoAtual,
          descricao: 'Edição manual salva pelo Estúdio',
        }),
      });
      setProjetoIdAtivo(String(res.projeto_id));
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
    if (!texto || enviando) return;
    fecharPreviaSkill();
    requestAnimationFrame(() => enviarPedido(texto));
  }

  async function enviarPedido(textoManual) {
    const texto = (textoManual ?? pedido).trim();
    if ((!texto && imagensAnexas.length === 0) || enviando) return;

    const promptFinal = texto || 'Analise esta imagem em detalhes e diga o que vê e o próximo passo.';
    if (promptFinal.toUpperCase().includes('PAUSA') && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    if (!usuario) {
      const imgsEnviar = [...imagensAnexas];
      const codigo = gerarCodigoOffline(promptFinal);
      setMensagens((m) => [
        ...m,
        { role: 'user', texto: promptFinal, imagens: imgsEnviar },
        {
          role: 'ia',
          texto: '💻 [Modo offline] Criei uma prévia local no Preview. Faça login para usar a IA real e salvar na INfoY Git Própria.',
          selo: '✅ SELO LOCAL INfoY',
          motor: 'offline-local',
        },
      ]);
      setPedido('');
      setImagensAnexas([]);
      setCodigoAtual(codigo);
      setAbaDireita('preview');
      return;
    }

    const historicoRecente = mensagens.slice(-8).map((m) => ({ role: m.role, texto: m.texto }));
    const imgsEnviar = [...imagensAnexas];
    const idxIa = mensagens.length + 1;

    setMensagens((m) => [
      ...m,
      { role: 'user', texto: promptFinal, imagens: imgsEnviar },
      { role: 'ia', texto: '', streaming: true },
    ]);
    setPedido('');
    setImagensAnexas([]);
    setEnviando(true);
    setProgressoSegundos(0);
    setProgressoTokens(0);
    setStatusStream('Conectando ao motor...');

    try {
      let textoFinal = '';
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
            setMensagens((prev) =>
              prev.map((item, idx) => (idx === idxIa ? { ...item, texto: textoFinal, motor: ev.motor_usado } : item)),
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
                      streaming: false,
                    }
                  : item,
              ),
            );
            setAgentes(ev.agentes || []);
            if (ev.codigo) {
              setCodigoAtual(ev.codigo);
              setAbaDireita('preview');
            }
            if (ev.projeto_id) setProjetoIdAtivo(String(ev.projeto_id));
            if (typeof ev.tokens_usados === 'number') setTokensSessao((t) => t + ev.tokens_usados);
            if (typeof ev.saldo_bvc === 'number') {
              setUsuario((u) => (u ? { ...u, saldo_bvc: ev.saldo_bvc } : u));
            }
            if (!ev.pausado) falarTexto(respostaCompleta);
          }
        },
        abortControllerRef.current.signal,
      );
      const proj = await apiFetch('/api/projetos');
      setProjetos(proj.projetos || []);
    } catch (err) {
      if (err.name !== 'AbortError') {
        setStatusStream('');
        setMensagens((prev) =>
          prev.map((item, idx) => (idx === idxIa ? { ...item, texto: `⚠️ ${err.message}`, streaming: false } : item)),
        );
      }
    } finally {
      abortControllerRef.current = new AbortController();
      setEnviando(false);
      setProgressoSegundos(0);
      setProgressoTokens(0);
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
            <option value="groq">☁️ Groq (Nuvem)</option>
            <option value="local">⚡ Modo Template Offline</option>
          </select>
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
          <button
            className="btn-ghost"
            onClick={() => {
              setMicAtivo((m) => {
                if (m && recRef.current && ouvindo) recRef.current.stop();
                return !m;
              });
            }}
          >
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
            onEnviar={() => enviarPedido()}
            onParar={() => abortControllerRef.current?.abort()}
            onMicrofone={alternarMicrofone}
            onAoColar={aoColar}
            onArquivo={lerArquivoMidia}
            onBaixar={baixarHtml}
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

              <div ref={chatScrollRef} style={{ height: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: 10, background: 'var(--input)', borderRadius: 12 }}>
                {mensagens.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      maxWidth: '90%',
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
                          <img key={idx} src={img} alt="Anexo" style={{ maxHeight: 90, borderRadius: 8, border: '1px solid var(--text)fff33' }} />
                        ))}
                      </div>
                    )}
                    {m.texto || (m.streaming ? '⏳ Pensando...' : '')}
                    {m.fontes?.length > 0 && (
                      <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid var(--text)fff1a', fontSize: 11.5, color: 'var(--info)' }}>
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

              {statusStream && (
                <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, background: 'var(--surface-2)', color: 'var(--info)', border: '1px solid #3b82f644' }}>
                  {statusStream}
                </div>
              )}

              {enviando && (
                <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
                    <span>⏳ {progressoTokens > 0 ? 'Gerando resposta...' : 'Conectando ao motor...'}</span>
                    <span>{progressoSegundos}s • ~{Math.max(1, Math.ceil(progressoTokens / 4))} tok</span>
                  </div>
                  <div style={{ width: '100%', height: 6, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
                    <div style={{
                      width: progressoTokens > 0 ? '70%' : '30%',
                      height: '100%',
                      background: 'linear-gradient(90deg, var(--orange), #ff8a3d)',
                      transition: 'width 0.5s ease',
                    }} />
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

              {statusVoz && (
                <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, background: '#1b162a', color: 'var(--aviso)', border: '1px solid #f59e0b44' }}>
                  {statusVoz}
                </div>
              )}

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
                  onKeyDown={(e) => e.key === 'Enter' && enviarPedido()}
                />
                <button className="btn-primary" onClick={() => enviarPedido()} disabled={enviando}>
                  {enviando ? '...' : 'Enviar'}
                </button>
                {enviando && (
                  <button
                    className="btn-ghost"
                    onClick={() => abortControllerRef.current?.abort()}
                    title="Cancelar stream"
                    style={{ padding: '5px 10px', fontSize: 12, marginLeft: 8, borderColor: '#ef4444', color: '#f87171' }}
                  >
                    ⏹️ Parar
                  </button>
                )}
              </div>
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
                codigoAtual ? (
                  <iframe
                    title="Preview INfoY IA"
                    srcDoc={codigoAtual}
                    sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
                    referrerPolicy="no-referrer"
                    style={{ width: '100%', height: 420, borderRadius: 12, border: '1px solid var(--border)', background: '#000' }}
                  />
                ) : (
                  <div style={{ height: 420, display: 'grid', placeItems: 'center', background: 'var(--input)', borderRadius: 12, color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                    Peça "Crie uma calculadora financeira moderna" ou "Crie um jogo de nave" para ver a IA gerar código real e rodar ao vivo aqui!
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
          onClose={() => setMostrarAuth(false)}
          onSuccess={(u) => {
            setUsuario(u);
            setMostrarAuth(false);
            carregarPerfil();
          }}
        />
      )}
    </div>
  );
}
