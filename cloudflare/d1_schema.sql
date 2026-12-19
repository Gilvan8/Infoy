-- Schema oficial do Cloudflare D1 (SQLite Edge) da INfoY IA
-- Aplicar com: npx wrangler d1 execute infoy-db --remote --file cloudflare/d1_schema.sql

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  celular TEXT,
  email TEXT UNIQUE NOT NULL,
  senha_hash TEXT NOT NULL,
  carteira TEXT UNIQUE NOT NULL,
  saldo_bvc REAL DEFAULT 100,
  codigo_afiliado TEXT UNIQUE NOT NULL,
  indicado_por TEXT,
  nivel TEXT DEFAULT 'usuario',
  profissao_ativa TEXT DEFAULT 'geral',
  preferencias TEXT DEFAULT '{}',
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projetos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT DEFAULT 'site',
  descricao TEXT DEFAULT '',
  arquivos TEXT DEFAULT '{}',
  git_remoto_url TEXT DEFAULT '',
  selo_qualidade TEXT DEFAULT 'PENDENTE',
  nota_qualidade INTEGER DEFAULT 90,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projetos_usuario ON projetos(usuario_id);

CREATE TABLE IF NOT EXISTS versoes_git (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  projeto_id INTEGER NOT NULL,
  usuario_id INTEGER NOT NULL,
  numero_versao INTEGER NOT NULL,
  autor TEXT NOT NULL DEFAULT 'INfoY IA',
  descricao_ia TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL DEFAULT 'codigo',
  arquivos_snapshot TEXT NOT NULL DEFAULT '{}',
  hash_versao TEXT NOT NULL,
  data_dia TEXT NOT NULL,
  hora_texto TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  UNIQUE(projeto_id, numero_versao)
);
CREATE INDEX IF NOT EXISTS idx_versoes_projeto ON versoes_git(projeto_id, numero_versao DESC);

CREATE TABLE IF NOT EXISTS funcoes_codigo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  projeto_id INTEGER NOT NULL,
  nome_funcao TEXT NOT NULL,
  arquivo TEXT NOT NULL DEFAULT 'index.html',
  codigo_funcao TEXT NOT NULL,
  versao INTEGER DEFAULT 1,
  atualizado_em TEXT NOT NULL,
  UNIQUE(projeto_id, arquivo, nome_funcao)
);

CREATE TABLE IF NOT EXISTS memorias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL,
  camada TEXT NOT NULL DEFAULT 'regras',
  conteudo TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memorias_usuario ON memorias(usuario_id);

CREATE TABLE IF NOT EXISTS historico_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  texto TEXT NOT NULL,
  selo TEXT NOT NULL DEFAULT '',
  motor TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_historico_usuario ON historico_chat(usuario_id, id DESC);

CREATE TABLE IF NOT EXISTS transacoes_bvc (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  valor_bvc REAL NOT NULL,
  descricao TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transacoes_usuario ON transacoes_bvc(usuario_id);

CREATE TABLE IF NOT EXISTS afiliados_comissoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  carteira_ganha TEXT NOT NULL,
  carteira_indicado TEXT NOT NULL,
  tipo TEXT NOT NULL,
  bvc REAL NOT NULL,
  nivel INTEGER DEFAULT 1,
  descricao TEXT DEFAULT '',
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplace_produtos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criador_id INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'site',
  preco_bvc REAL NOT NULL,
  nota_qualidade INTEGER DEFAULT 90,
  conteudo TEXT DEFAULT '{}',
  vendas INTEGER DEFAULT 0,
  avaliacao REAL DEFAULT 5.0,
  hash_blockchain TEXT NOT NULL,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT UNIQUE NOT NULL,
  usuario_id INTEGER,
  nome TEXT,
  email TEXT,
  problema TEXT NOT NULL,
  categoria TEXT DEFAULT 'geral',
  status TEXT DEFAULT 'aberto',
  resposta TEXT DEFAULT '',
  criado_em TEXT NOT NULL,
  resolvido_em TEXT
);

CREATE TABLE IF NOT EXISTS auditoria_seguranca (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  evento TEXT NOT NULL,
  severidade TEXT DEFAULT 'info',
  detalhes TEXT DEFAULT '',
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automacao_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tarefa TEXT NOT NULL,
  status TEXT DEFAULT 'concluido',
  detalhes TEXT DEFAULT '',
  criado_em TEXT NOT NULL
);
