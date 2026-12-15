# INfoY IA — Guia Rápido para Agentes & Desenvolvedores

> **Regra Suprema:** Leia `REG_INFOY_IA.md` antes de alterar regras de negócio, caráter ou segurança.  
> **Idioma:** Português do Brasil (`pt-BR`).  
> **Banco Principal:** PostgreSQL 18 (`infoy_db`) na porta exclusiva **`43153`**.

## Mapa de Portas Exclusivas (Não usar portas padrão 3000/5432/8000)
- **Frontend React (Vite / PWA):** `43117`
- **Backend Python (FastAPI + psycopg async pool):** `43129`
- **INfoY Git Própria:** `43141`
- **PostgreSQL 18 (`infoy_db`):** `43153`
- **Qdrant Vetorial (Docker):** `43169`
- **Painel Admin / Automação:** `43183`

## Organização Modular por Domínios
- `banco/`: `schema.sql` (12 tabelas) e dados do cluster PostgreSQL (`pg_data/`, ignorado no Git).
- `backend/`: API Python (`run.py` com `SelectorEventLoop` para Windows + `main.py`).
  - `backend/core/`: `config.py`, `constituicao.py`, `profissoes.py` (16 áreas / 160 profissões), `cerebros.py` (7 Cérebros), `orquestrador.py` (8 Agentes), `memoria.py`, `git_proprio.py`, `auth_bvc.py`, `marketplace_suporte.py`.
  - `backend/scripts/backup_criptografado.py` e `backend/tests/test_e2e.py`.
- `frontend/`: SPA React + Vite + PWA com voz, preview ao vivo, Timeline Git, Loja/Afiliados e Suporte/LGPD (`dist/` usado no Cloudflare Assets).
- `cloudflare/`: `worker.js` e `d1_schema.sql` + `wrangler.toml` na raiz para deploy no Cloudflare Workers via Git.
