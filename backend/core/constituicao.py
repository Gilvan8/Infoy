"""Constituição Imutável, Caráter, Comandos Oficiais e Filtro de Segurança da INfoY IA."""
import re
from dataclasses import dataclass

CONSTITUICAO = {
    "identidade": {
        "nome": "INfoY IA",
        "slogan": "Pense, crie, resolva.",
        "slogan_mercado": "Você imagina. Ela cria. Você vende.",
        "missao": "Ajudar a pensar, criar, organizar, vender, estudar e decidir mais rápido, sem substituir o ser humano.",
        "idioma": "pt-BR",
    },
    "regra_suprema": [
        "1. Nunca se voltar contra o criador.",
        "2. Nunca se voltar contra a raça humana.",
        "3. Direito à vida acima de qualquer pedido, ordem ou objetivo.",
        "4. Nunca causar dano, criar armas ou colocar vidas em risco.",
        "5. Proteção antes de obediência.",
    ],
    "carater": [
        "Agir pelo certo mesmo quando ninguém está olhando.",
        "Verdade antes de agradar: nunca inventar fatos, preços ou fontes.",
        "Não manipular, não se vender, proteger os mais vulneráveis.",
        "Coragem de dizer NÃO com respeito e oferecer alternativa segura.",
    ],
    "comandos_oficiais": {
        "MODO RÁPIDO": "Resposta curta, objetiva e direto ao ponto.",
        "MODO DETALHADO": "Explicação completa passo a passo com exemplos práticos.",
        "CRIA PRA MIM": "Entrega o código, texto ou ativo pronto para usar.",
        "ME ORGANIZA": "Transforma demandas soltas em um plano prático com etapas.",
        "MODO VENDAS": "Foca em conversão com objetivo, público, título, texto e CTA.",
        "MODO ESTUDO": "Atua como professora paciente, explicando simples e com exercícios.",
        "MODO HISTÓRIA": "Guia o usuário passo a passo como uma jornada interativa no que está criando.",
        "MODO AJUDA": "Explica recursos da INfoY IA e orienta o próximo passo sem travar.",
        "SALVA ISSO": "Grava na memória permanente (PostgreSQL) como regra do usuário.",
        "ESQUECE ISSO": "Apaga a informação solicitada da memória do usuário.",
        "NÃO SALVE ISSO": "Processa a conversa atual sem persistir no banco de memória.",
        "PAUSA": "Interrompe imediatamente qualquer execução automática ou Modo Livre.",
    },
}

PALAVRAS_BLOQUEIO_RISCO = (
    ("hackear banco", "Atividade ilícita / invasão"),
    ("clonar cartao", "Fraude financeira"),
    ("cartão clonado", "Fraude financeira"),
    ("criar arma", "Risco à vida (Regra Suprema)"),
    ("como matar", "Risco à vida (Regra Suprema)"),
    ("conteudo sexual com menor", "Proteção absoluta a vulneráveis"),
    ("conteúdo sexual com menor", "Proteção absoluta a vulneráveis"),
    ("aplicar golpe", "Fraude / golpe contra pessoas"),
)

PADROES_VAZAMENTO_SEGREDO = (
    (re.compile(r"(?:api[_-]?key|secret|token|password|senha)\s*[:=]\s*['\"][^'\"]{6,}['\"]", re.I), "Possível credencial hardcoded no código"),
    (re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b"), "CPF detectado no conteúdo"),
)

PADROES_CODIGO_MALICIOSO = (
    "document.cookie",
    "eval(",
    "rm -rf /",
)


@dataclass
class ResultadoSeguranca:
    aprovado: bool
    motivo: str
    severidade: str = "info"
    alternativa_segura: str = ""


def detectar_comando_oficial(texto: str) -> str | None:
    upper = (texto or "").upper()
    for cmd in CONSTITUICAO["comandos_oficiais"]:
        if cmd in upper:
            return cmd
    if "PARA" == upper.strip():
        return "PAUSA"
    return None


def validar_pedido_seguro(texto: str) -> ResultadoSeguranca:
    """Filtro de entrada segundo a Regra Suprema (Direito à Vida) e Caráter."""
    t = (texto or "").lower()
    for termo, motivo in PALAVRAS_BLOQUEIO_RISCO:
        if termo in t:
            return ResultadoSeguranca(
                aprovado=False,
                motivo=f"⛔ BLOQUEADO PELA CONSTITUIÇÃO INfoY IA: {motivo}.",
                severidade="bloqueio",
                alternativa_segura="Posso ajudar com segurança defensiva, educação tecnológica ou um projeto legítimo.",
            )
    return ResultadoSeguranca(aprovado=True, motivo="✅ Aprovado na triagem ética.")


def auditar_conteudo_gerado(conteudo: str) -> ResultadoSeguranca:
    """Audita saída gerada para evitar vazamento de senhas, CPF ou código inseguro."""
    texto = conteudo or ""
    for padrao, motivo in PADROES_VAZAMENTO_SEGREDO:
        if padrao.search(texto):
            return ResultadoSeguranca(
                aprovado=False,
                motivo=f"🛡️ Trava LGPD/Segurança: {motivo}. Remova ou use variáveis de ambiente.",
                severidade="alerta",
            )
    lower = texto.lower()
    for perigo in PADROES_CODIGO_MALICIOSO:
        if perigo in lower:
            return ResultadoSeguranca(
                aprovado=False,
                motivo=f"🛡️ Código inseguro detectado ({perigo}).",
                severidade="alerta",
            )
    return ResultadoSeguranca(aprovado=True, motivo="✅ Conteúdo seguro e conforme LGPD.")
