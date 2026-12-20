"""Fork Soberano do Assistente (João / José / INfoY IA) 100% Local, sem dependência de Cloud."""
import asyncio
import json
import subprocess
import tempfile
from pathlib import Path
from . import config

NOMES_VALIDOS = {
    "infoy": "INfoY IA",
    "joao": "João",
    "jose": "José",
}

PIPER_EXE = Path(r"C:\Users\infoy\JARVIS\system\piper\piper.exe")
PIPER_VOICES_DIR = Path(r"C:\Users\infoy\JARVIS\system\piper\voices")
VOZ_POR_ASSISTENTE = {
    "João": "pt_BR-cadu-medium.onnx",
    "José": "pt_BR-faber-medium.onnx",
    "INfoY IA": "pt_BR-edresson-low.onnx",
}


def normalizar_persona(nome: str) -> str:
    chave = (nome or "infoy").strip().lower().replace("ã", "a").replace("é", "e")
    if "joao" in chave:
        return "João"
    if "jose" in chave:
        return "José"
    return NOMES_VALIDOS.get(chave, "INfoY IA")


def prompt_persona_soberana(nome_assistente: str, modo_local: bool = True) -> str:
    nome = normalizar_persona(nome_assistente)
    origem = "100% local (sem nuvem externa)" if modo_local else "híbrido (local + nuvem configurada)"
    return (
        f"Você é {nome}, assistente pessoal e braço direito do criador na plataforma INfoY IA ({origem}). "
        "Fale em português do Brasil direto, humano, calmo e prático — sem frases robóticas nem enrolação. "
        "Chame o criador de senhor ou pelo nome, confirme o que executou em poucas palavras, "
        "antecipe o próximo passo útil e respeite sempre a Constituição INfoY IA (Direito à Vida, Caráter e LGPD)."
    )


async def salvar_preferencia_assistente(usuario_id: int, nome_assistente: str, modo_llm: str = "ollama") -> dict:
    nome = normalizar_persona(nome_assistente)
    modo = modo_llm if modo_llm in ("ollama", "local", "groq", "bonsai", "openai", "meta") else "ollama"
    assert config.db_pool is not None
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE usuarios
                SET preferencias = COALESCE(preferencias, '{}'::jsonb) || %s::jsonb,
                    atualizado_em = NOW()
                WHERE id = %s
                RETURNING preferencias
                """,
                (json.dumps({"assistente_nome": nome, "modo_llm": modo}), usuario_id),
            )
            prefs = (await cur.fetchone())[0]
            await conn.commit()
    return {"ok": True, "assistente_nome": nome, "modo_llm": modo, "preferencias": prefs}


async def sintetizar_voz_piper(texto: str, nome_assistente: str = "INfoY IA") -> bytes | None:
    """Sintetiza fala em português 100% offline usando Piper TTS quando disponível no disco."""
    nome = normalizar_persona(nome_assistente)
    modelo = PIPER_VOICES_DIR / VOZ_POR_ASSISTENTE.get(nome, "pt_BR-cadu-medium.onnx")
    if not PIPER_EXE.exists() or not modelo.exists():
        return None
    limpo = " ".join((texto or "").replace("*", "").replace("#", "").split())[:450]
    if not limpo:
        return None

    def _run() -> bytes | None:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            wav_path = Path(tmp.name)
        try:
            proc = subprocess.run(
                [str(PIPER_EXE), "--model", str(modelo), "--output_file", str(wav_path)],
                input=limpo.encode("utf-8"),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=15,
            )
            if proc.returncode == 0 and wav_path.exists():
                return wav_path.read_bytes()
            return None
        finally:
            if wav_path.exists():
                wav_path.unlink(missing_ok=True)

    return await asyncio.to_thread(_run)
