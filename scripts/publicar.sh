#!/usr/bin/env bash
# Publica o commit atual na main. O GitHub Actions faz o deploy sozinho depois.
# Uso: bash scripts/publicar.sh
set -eu
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Ha alteracoes sem commit. Commite antes de publicar:"
  git status --short
  exit 1
fi

# So publica se o repositorio tiver um destino ligado (remote origin).
if ! git remote get-url origin >/dev/null 2>&1; then
  echo "Falta ligar o GitHub: git remote add origin <URL-do-repo>"
  echo "Depois rode este script de novo. O deploy automatico so roda apos o push."
  exit 1
fi

echo "Enviando para a main..."
git push origin main
echo "Pronto. O GitHub Actions vai publicar sozinho em instantes."
echo "Site: https://infoy-ia.gilvan9.workers.dev/health"
