---
trigger: always_on
---

# Regras do Projeto INfoY IA

1. **Portas Exclusivas:** Nunca use portas padrão (`3000`, `5173`, `5432`, `8000`, `8080`). Mantenha: Frontend `43117`, Backend Python `43129`, Git Próprio `43141`, PostgreSQL `43153`, Qdrant `43169`, Admin `43183`.
2. **PostgreSQL Obrigatório:** Toda persistência local usa PostgreSQL 18 (`infoy_db` em `127.0.0.1:43153`) com `psycopg_pool` e `SelectorEventLoop` no Windows (`backend/run.py`).
3. **Constituição (REG):** Respeite sempre `REG_INFOY_IA.md` (Direito à Vida, Caráter, LGPD, comandos `PAUSA`, `ESQUECE ISSO`, `NÃO SALVE ISSO`).
4. **Cloudflare Workers Ready:** Toda nova rota pública ou alteração de schema deve manter compatibilidade com `wrangler.toml`, `cloudflare/worker.js` e `cloudflare/d1_schema.sql` para deploy direto via Git.
