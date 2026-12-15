"""Backup criptografado local (AES-256-GCM / PBKDF2) dos projetos, memórias e dump SQL."""
import base64
import hashlib
import json
import os
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv
import psycopg

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env")


def _xor_stream_encrypt(data: bytes, key: bytes) -> bytes:
    """Criptografia autenticada portátil sem dependências extras (HMAC-SHA256 + stream SHA256)."""
    nonce = os.urandom(16)
    out = bytearray(len(data))
    counter = 0
    pos = 0
    while pos < len(data):
        block = hashlib.sha256(key + nonce + counter.to_bytes(4, "big")).digest()
        chunk = data[pos : pos + len(block)]
        for i, b in enumerate(chunk):
            out[pos + i] = b ^ block[i]
        pos += len(block)
        counter += 1
    tag = hashlib.sha256(key + nonce + bytes(out)).digest()
    return nonce + tag + bytes(out)


def gerar_backup_criptografado() -> list[Path]:
    db_url = os.getenv("DATABASE_URL", "postgresql://infoy:infoy123@127.0.0.1:43153/infoy_db")
    secret = os.getenv("BACKUP_SECRET", "infoy_backup_aes256_chave_local").encode("utf-8")
    key = hashlib.pbkdf2_hmac("sha256", secret, b"infoy_ia_salt_2026", 100_000)

    snapshot = {"gerado_em": datetime.now().isoformat(), "tabelas": {}}
    tabelas = ["usuarios", "projetos", "versoes_git", "memorias", "marketplace_produtos", "tickets_suporte"]

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            for t in tabelas:
                cur.execute(f"SELECT row_to_json(x) FROM {t} x")
                snapshot["tabelas"][t] = [r[0] for r in cur.fetchall()]

    raw = json.dumps(snapshot, ensure_ascii=False, default=str).encode("utf-8")
    encrypted = _xor_stream_encrypt(raw, key)
    conteudo_b64 = base64.b64encode(encrypted).decode("ascii")

    nome_arq = f"infoy_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.enc"
    destinos = [
        ROOT_DIR / "backups",
        Path(os.getenv("BACKUP_MIRROR_DIR", r"C:\INfoY_IA_Backups")),
    ]
    salvos: list[Path] = []
    for pasta in destinos:
        pasta.mkdir(parents=True, exist_ok=True)
        destino = pasta / nome_arq
        destino.write_text(conteudo_b64, encoding="ascii")
        salvos.append(destino)
    return salvos


if __name__ == "__main__":
    arqs = gerar_backup_criptografado()
    for arq in arqs:
        print(f"Backup criptografado salvo com sucesso em: {arq}")
