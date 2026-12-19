-- ============================================================================
-- INfoY IA - Schema Oficial PostgreSQL 18
-- Banco: infoy_db | Porta exclusiva: 43153
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Usuários, Carteira Bitverso/BVC e Afiliados
CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT gen_random_uuid() UNIQUE NOT NULL,
    nome TEXT NOT NULL,
    celular TEXT,
    email TEXT UNIQUE NOT NULL,
    senha_hash TEXT NOT NULL,
    nivel TEXT NOT NULL DEFAULT 'iniciante', -- iniciante | dev | especialista | admin
    profissao_ativa TEXT DEFAULT 'geral',
    carteira TEXT UNIQUE NOT NULL,
    saldo_bvc NUMERIC(18, 4) NOT NULL DEFAULT 100.0000,
    codigo_afiliado TEXT UNIQUE NOT NULL,
    indicado_por TEXT,
    preferencias JSONB NOT NULL DEFAULT '{}'::jsonb,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usuarios_email ON usuarios(email);
CREATE INDEX IF NOT EXISTS idx_usuarios_codigo_afiliado ON usuarios(codigo_afiliado);
CREATE INDEX IF NOT EXISTS idx_usuarios_indicado_por ON usuarios(indicado_por);

-- 2. Projetos do Usuário (Editor estilo Cursor + INfoY Git Própria)
CREATE TABLE IF NOT EXISTS projetos (
    id SERIAL PRIMARY KEY,
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'site', -- site | jogo | programa | video | musica | texto
    descricao TEXT DEFAULT '',
    arquivos JSONB NOT NULL DEFAULT '{}'::jsonb,
    git_remoto_url TEXT DEFAULT '',
    auto_push BOOLEAN NOT NULL DEFAULT TRUE,
    selo_qualidade TEXT DEFAULT 'PENDENTE',
    nota_qualidade INT DEFAULT 0,
    hash_blockchain TEXT DEFAULT '',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projetos_usuario ON projetos(usuario_id);

-- 3. INfoY Git Própria: Linha do Tempo por Data, Hora, Modificação e Versão
CREATE TABLE IF NOT EXISTS versoes_git (
    id SERIAL PRIMARY KEY,
    projeto_id INT NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    numero_versao INT NOT NULL,
    autor TEXT NOT NULL DEFAULT 'Você', -- Você | INfoY IA
    descricao_ia TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'codigo',
    arquivos_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    diff_resumo TEXT DEFAULT '',
    hash_versao TEXT NOT NULL,
    data_dia DATE NOT NULL DEFAULT CURRENT_DATE,
    hora_texto TEXT NOT NULL DEFAULT to_char(NOW(), 'HH24:MI:SS'),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_versoes_projeto_data ON versoes_git(projeto_id, data_dia, criado_em DESC);

-- 4. Atualização Modular por Função (INfoY Git por Função)
CREATE TABLE IF NOT EXISTS funcoes_codigo (
    id SERIAL PRIMARY KEY,
    projeto_id INT NOT NULL REFERENCES projetos(id) ON DELETE CASCADE,
    nome_funcao TEXT NOT NULL,
    arquivo TEXT NOT NULL DEFAULT 'index.html',
    codigo_funcao TEXT NOT NULL,
    versao INT NOT NULL DEFAULT 1,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(projeto_id, arquivo, nome_funcao)
);

-- 5. Memória Expansível (Curta, Média, Longa e Regras Permanentes)
CREATE TABLE IF NOT EXISTS memorias (
    id SERIAL PRIMARY KEY,
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    camada TEXT NOT NULL DEFAULT 'curta', -- curta | media | longa | regra
    categoria TEXT NOT NULL DEFAULT 'conversa',
    conteudo TEXT NOT NULL,
    resumo TEXT DEFAULT '',
    fonte TEXT DEFAULT 'chat',
    comprimida BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memorias_usuario_camada ON memorias(usuario_id, camada, criado_em DESC);

-- 5b. Histórico persistente do chat (por usuário)
CREATE TABLE IF NOT EXISTS historico_chat (
    id SERIAL PRIMARY KEY,
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'user', -- user | ia
    texto TEXT NOT NULL,
    selo TEXT NOT NULL DEFAULT '',
    motor TEXT NOT NULL DEFAULT '',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_historico_usuario ON historico_chat(usuario_id, criado_em DESC);

-- 6. Memória do Mundo & Pesquisa Multi-Fonte (Anônima e Compartilhada)
CREATE TABLE IF NOT EXISTS conhecimento_mundo (
    id SERIAL PRIMARY KEY,
    topico TEXT NOT NULL,
    padrao_aprendido TEXT NOT NULL,
    fontes JSONB NOT NULL DEFAULT '[]'::jsonb,
    frequencia INT NOT NULL DEFAULT 1,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Marketplace (Loja da Fábrica) & Transações BVC
CREATE TABLE IF NOT EXISTS marketplace_produtos (
    id SERIAL PRIMARY KEY,
    projeto_id INT REFERENCES projetos(id) ON DELETE SET NULL,
    criador_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    titulo TEXT NOT NULL,
    descricao TEXT NOT NULL,
    tipo TEXT NOT NULL,
    preco_bvc NUMERIC(18, 4) NOT NULL,
    nota_qualidade INT NOT NULL DEFAULT 85,
    vendas INT NOT NULL DEFAULT 0,
    avaliacao NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
    conteudo JSONB NOT NULL DEFAULT '{}'::jsonb,
    hash_blockchain TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transacoes_bvc (
    id SERIAL PRIMARY KEY,
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, -- bonus_cadastro | criacao | cashback | compra_loja | venda_loja | afiliado | pix
    valor_bvc NUMERIC(18, 4) NOT NULL,
    descricao TEXT NOT NULL,
    tx_hash TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Afiliados 2 Níveis (Comissões Auditáveis)
CREATE TABLE IF NOT EXISTS afiliados_comissoes (
    id SERIAL PRIMARY KEY,
    carteira_ganha TEXT NOT NULL,
    carteira_indicado TEXT NOT NULL,
    tipo TEXT NOT NULL,
    bvc NUMERIC(18, 4) NOT NULL,
    nivel INT NOT NULL DEFAULT 1,
    descricao TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Suporte (Tickets & Base de Ajuda)
CREATE TABLE IF NOT EXISTS tickets_suporte (
    id SERIAL PRIMARY KEY,
    codigo TEXT UNIQUE NOT NULL,
    usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
    nome TEXT NOT NULL,
    email TEXT NOT NULL,
    categoria TEXT NOT NULL DEFAULT 'geral',
    problema TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'aberto', -- aberto | resolvido
    resposta TEXT DEFAULT '',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolvido_em TIMESTAMPTZ
);

-- 10. Auditoria de Segurança, LGPD, Bloqueios & Automação 24h
CREATE TABLE IF NOT EXISTS auditoria_seguranca (
    id SERIAL PRIMARY KEY,
    usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
    evento TEXT NOT NULL,
    severidade TEXT NOT NULL DEFAULT 'info', -- info | alerta | bloqueio
    detalhes TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automacao_logs (
    id SERIAL PRIMARY KEY,
    tarefa TEXT NOT NULL,
    status TEXT NOT NULL,
    detalhes TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
