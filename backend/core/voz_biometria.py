"""Biometria Vocal (Impressão de Voz) + Transcrição Local via FFmpeg e Whisper."""
import asyncio
import json
import math
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path
from . import config
from .memoria_vetorial import similaridade_cosseno

WHISPER_EXE = Path(r"C:\Users\infoy\AppData\Local\Programs\Python\Python311\Scripts\whisper.exe")


def _encontrar_ffmpeg() -> str | None:
    return shutil.which("ffmpeg")


def _converter_para_wav_16k(entrada: Path, saida: Path) -> bool:
    ffmpeg = _encontrar_ffmpeg()
    if not ffmpeg:
        return False
    proc = subprocess.run(
        [ffmpeg, "-y", "-i", str(entrada), "-ac", "1", "-ar", "16000", "-f", "wav", str(saida)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=25,
    )
    return proc.returncode == 0 and saida.exists()


def extrair_voiceprint_wav(wav_bytes: bytes) -> list[float]:
    """Calcula assinatura acústica L2-normalizada (energia espectral, ZCR e cadência) de WAV 16kHz."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp.write(wav_bytes)
        wav_path = Path(tmp.name)
    try:
        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.readframes(min(wf.getnframes(), 16000 * 6))
        if len(frames) < 640:
            return []
        amostras = struct.unpack(f"<{len(frames) // 2}h", frames)
        pico = max(abs(x) for x in amostras) or 1
        norm = [x / pico for x in amostras]

        # 20 bandas de energia + ZCR em janelas de 512 amostras
        bandas = [0.0] * 20
        zcr_total = 0.0
        janelas = 0
        passo = 512
        for off in range(0, len(norm) - passo, passo):
            bloco = norm[off : off + passo]
            janelas += 1
            zcr_total += sum(1 for i in range(1, passo) if (bloco[i] >= 0) != (bloco[i - 1] >= 0)) / passo
            for k in range(20):
                freq = (k + 1) * 1.5
                re_p = sum(bloco[n] * math.cos(2 * math.pi * freq * n / passo) for n in range(0, passo, 4))
                im_p = sum(bloco[n] * math.sin(2 * math.pi * freq * n / passo) for n in range(0, passo, 4))
                bandas[k] += math.sqrt(re_p * re_p + im_p * im_p)

        if janelas == 0:
            return []
        vetor = [b / janelas for b in bandas] + [zcr_total / janelas, len(norm) / 16000.0]
        mag = math.sqrt(sum(v * v for v in vetor)) or 1.0
        return [round(v / mag, 6) for v in vetor]
    finally:
        wav_path.unlink(missing_ok=True)


async def processar_audio_e_transcrever(audio_bytes: bytes, extensao: str = ".webm", transcrever: bool = True) -> dict:
    """Converte áudio/vídeo para WAV 16kHz, extrai voiceprint e transcreve via Whisper quando disponível."""
    def _executar() -> dict:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_dir = Path(tmpdir)
            ext = extensao if extensao.startswith(".") else f".{extensao}"
            arq_in = tmp_dir / f"entrada{ext}"
            arq_wav = tmp_dir / "audio_16k.wav"
            arq_in.write_bytes(audio_bytes)

            if ext.lower() == ".wav" and not _encontrar_ffmpeg():
                arq_wav.write_bytes(audio_bytes)
            elif not _converter_para_wav_16k(arq_in, arq_wav):
                if ext.lower() == ".wav":
                    arq_wav.write_bytes(audio_bytes)
                else:
                    return {"ok": False, "erro": "FFmpeg indisponível para converter este áudio."}

            wav_data = arq_wav.read_bytes()
            vp = extrair_voiceprint_wav(wav_data)
            texto = ""
            if transcrever and WHISPER_EXE.exists():
                proc = subprocess.run(
                    [
                        str(WHISPER_EXE),
                        str(arq_wav),
                        "--model",
                        "tiny",
                        "--language",
                        "pt",
                        "--output_format",
                        "txt",
                        "--output_dir",
                        str(tmp_dir),
                        "--fp16",
                        "False",
                    ],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=45,
                )
                txt_path = tmp_dir / "audio_16k.txt"
                if proc.returncode == 0 and txt_path.exists():
                    texto = txt_path.read_text(encoding="utf-8", errors="ignore").strip()

            return {"ok": True, "voiceprint": vp, "texto": texto}

    return await asyncio.to_thread(_executar)


async def salvar_voiceprint_usuario(usuario_id: int, audio_bytes: bytes, extensao: str, frase_esperada: str) -> dict:
    res = await processar_audio_e_transcrever(audio_bytes, extensao, transcrever=True)
    if not res["ok"] or not res["voiceprint"]:
        return {"ok": False, "erro": res.get("erro") or "Áudio curto ou silencioso demais. Fale por 2 a 4 segundos."}

    assert config.db_pool is not None
    payload = {"voiceprint": res["voiceprint"], "frase_voz": frase_esperada}
    async with config.db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE usuarios
                SET preferencias = COALESCE(preferencias, '{}'::jsonb) || %s::jsonb,
                    atualizado_em = NOW()
                WHERE id = %s
                """,
                (json.dumps(payload), usuario_id),
            )
            await conn.commit()
    return {"ok": True, "transcricao": res["texto"], "mensagem": "Impressão vocal cadastrada com sucesso no PostgreSQL."}


async def verificar_voiceprint_usuario(usuario: dict, audio_bytes: bytes, extensao: str) -> dict:
    prefs = usuario.get("preferencias") or {}
    vp_salvo = prefs.get("voiceprint")
    if not vp_salvo:
        return {"ok": False, "reconhecido": False, "erro": "Cadastre sua voz primeiro clicando em 'Cadastrar Voz'."}

    res = await processar_audio_e_transcrever(audio_bytes, extensao, transcrever=True)
    if not res["ok"] or not res["voiceprint"]:
        return {"ok": False, "reconhecido": False, "erro": res.get("erro") or "Não foi possível captar sua voz."}

    sim = similaridade_cosseno(vp_salvo, res["voiceprint"])
    reconhecido = sim >= 0.86
    primeiro_nome = (usuario.get("nome") or "Criador").split()[0]
    saudacao = (
        f"Bom dia, Sr. {primeiro_nome}! Voz reconhecida ({round(sim * 100, 1)}%). Como está hoje? Como foi o seu dia?"
        if reconhecido
        else f"Voz não confirmada ({round(sim * 100, 1)}%). Tente falar a frase em ambiente silencioso."
    )
    return {
        "ok": True,
        "reconhecido": reconhecido,
        "similaridade": round(sim, 4),
        "transcricao": res["texto"],
        "saudacao": saudacao,
    }
