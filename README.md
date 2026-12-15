# 🧠 INfoY IA — Pense, Crie, Resolva

> *Você imagina. Ela cria. Você vende.* — Ecossistema **Bitverso.pro (BVC)**

## Portas Exclusivas
| Serviço | Endereço Local |
| :--- | :--- |
| Frontend React (PWA + Voz + Preview) | `http://127.0.0.1:43117` |
| Backend Python (FastAPI + Swagger) | `http://127.0.0.1:43129` |
| PostgreSQL 18 (`infoy_db`) | `127.0.0.1:43153` |

## Como Rodar Localmente
1. **PostgreSQL 18 (porta `43153`):**
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\postgres.exe" -D "d:\INfoY IA\banco\pg_data"
   ```
2. **Backend Python (porta `43129`):**
   ```powershell
   & "d:\INfoY IA\backend\.venv\Scripts\python.exe" "d:\INfoY IA\backend\run.py"
   ```
3. **Frontend React (porta `43117`):**
   ```powershell
   cd "d:\INfoY IA\frontend"; npm run dev
   ```
4. **Testes Ponta a Ponta & Backup Criptografado:**
   ```powershell
   & "d:\INfoY IA\backend\.venv\Scripts\python.exe" "d:\INfoY IA\backend\tests\test_e2e.py"
   & "d:\INfoY IA\backend\.venv\Scripts\python.exe" "d:\INfoY IA\backend\scripts\backup_criptografado.py"
   ```

## Deploy no Cloudflare Workers via Git
O `wrangler.toml` já tem os IDs reais do D1 (`infoy-db`) e do KV (`MEMORIA_CURTA`) da conta Cloudflare.
1. Aplique o schema no D1 remoto:
   ```bash
   npx wrangler d1 execute infoy-db --remote --file cloudflare/d1_schema.sql
   ```
2. Configure o segredo de login (obrigatório para `/auth/*`):
   ```bash
   npx wrangler secret put JWT_SECRET
   ```
3. Gere `frontend/dist` e publique:
   ```bash
   npm --prefix frontend run build
   npx wrangler deploy
   ```
4. O Worker atende `/health`, `/reg`, `/auth/*`, `/api/*` (projetos, Git Próprio, stream SSE, memória, BVC, marketplace, suporte) e serve o site de `frontend/dist` para o restante.
