"""Teste de ponta a ponta da INfoY IA contra a API FastAPI (43129) e PostgreSQL (43153)."""
import uuid
import httpx

BASE = "http://127.0.0.1:43129"


def main() -> None:
    with httpx.Client(base_url=BASE, timeout=15.0) as c:
        # 1. Health + PostgreSQL
        r = c.get("/health")
        assert r.status_code == 200 and r.json()["db_postgres"] is True, r.text

        # 2. REG + 160 profissões
        r = c.get("/reg")
        assert r.status_code == 200
        esp = r.json()["especialidades"]
        assert esp["total_areas"] == 16 and esp["total_profissoes"] == 160, esp

        # 3. Cadastro indicador + indicado (afiliado)
        uid = uuid.uuid4().hex[:6]
        r1 = c.post("/auth/cadastrar", json={
            "nome": "Gilvan Criador",
            "email": f"gilvan_{uid}@bitverso.pro",
            "senha": "segredo123",
            "celular": "(61) 99999-0001",
        })
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        cod_ref = d1["usuario"]["codigo_afiliado"]

        r2 = c.post("/auth/cadastrar", json={
            "nome": "Maria Indicada",
            "email": f"maria_{uid}@bitverso.pro",
            "senha": "segredo123",
            "ref": cod_ref,
        })
        assert r2.status_code == 200, r2.text
        tok_g = {"Authorization": f"Bearer {d1['token']}"}
        tok_m = {"Authorization": f"Bearer {r2.json()['token']}"}

        # Verifica comissão de 20 BVC pro indicador
        af = c.get("/api/afiliado/meu", headers=tok_g).json()
        assert af["total_indicados"] >= 1 and af["total_ganho_bvc"] >= 20, af

        # 4. Criação pela Fábrica (Orquestrador + Cérebros + 8 Agentes + Git + Memória)
        cr = c.post("/api/criar", headers=tok_g, json={
            "pedido": "Crie um jogo de corrida de moto com música de funk",
            "profissao": "Programador Full Stack",
            "modo_llm": "local",
        })
        assert cr.status_code == 200, cr.text
        cr_json = cr.json()
        assert cr_json["ok"] is True and cr_json["codigo"] and cr_json["git"], cr_json

        # 5. Prompt sem bloqueio por palavra (filtro de saída continua ativo)
        livre = c.post("/api/criar", headers=tok_g, json={"pedido": "como hackear banco"})
        assert livre.status_code == 200 and not livre.json().get("bloqueado"), livre.text

        # 6. Timeline INfoY Git Própria + restauração
        projs = c.get("/api/projetos", headers=tok_g).json()["projetos"]
        assert len(projs) >= 1
        pid = projs[0]["id"]
        tl = c.get(f"/api/git/timeline/{pid}", headers=tok_g).json()["versoes"]
        assert len(tl) >= 1
        rest = c.post(f"/api/git/restaurar/{pid}/{tl[0]['id']}", headers=tok_g).json()
        assert rest["ok"] is True

        # 7. Marketplace (publicar + comprar 80%/20%)
        pub = c.post("/api/marketplace/publicar", headers=tok_g, json={
            "titulo": f"Jogo Moto {uid}",
            "descricao": "Jogo HTML5 completo",
            "tipo": "jogo",
            "preco_bvc": 10,
            "conteudo": {"html": cr_json["codigo"]},
            "nota_qualidade": 94,
        }).json()
        assert pub["ok"] is True
        comp = c.post(f"/api/marketplace/comprar/{pub['produto']['id']}", headers=tok_m).json()
        assert comp["ok"] is True

        # 8. Suporte + Ticket
        bot = c.post("/api/suporte/perguntar", json={"texto": "esqueci minha senha"}).json()
        assert bot["achou"] is True
        tkt = c.post("/api/suporte/ticket", json={
            "nome": "Teste",
            "email": "teste@bitverso.pro",
            "problema": "Teste automatizado E2E",
        }).json()
        assert tkt["ok"] is True

        # 9. Assistente Soberano (João / José / 100% Local) + Voz Piper Offline
        pref = c.post("/api/assistente/preferencia", headers=tok_g, json={"assistente_nome": "João", "modo_llm": "local"}).json()
        assert pref["ok"] is True and pref["assistente_nome"] == "João"
        cr_joao = c.post("/api/criar", headers=tok_g, json={"pedido": "Explique API rápido", "assistente_nome": "José", "modo_llm": "local"}).json()
        assert cr_joao["ok"] is True and cr_joao["assistente"] == "José"
        tts = c.post("/api/assistente/falar", headers=tok_g, json={"texto": "Pronto, senhor.", "assistente_nome": "João"})
        assert tts.status_code == 200 and len(tts.content) > 1000, f"TTS status {tts.status_code}"

        # 10. Economia BVC (Pix + Extrato) e Exclusão LGPD com backup prévio
        pix = c.post("/api/bvc/pix-simular?pacote=basico", headers=tok_m).json()
        assert pix["ok"] is True and pix["bvc_creditado"] == 100.0
        ext = c.get("/api/bvc/extrato", headers=tok_m).json()
        assert ext["ok"] is True and len(ext["extrato"]) >= 2

        excluir = c.delete("/auth/me", headers=tok_m).json()
        assert excluir["ok"] is True and len(excluir["backups"]) == 2

        print("✅ TODOS OS TESTES E2E DA INfoY IA PASSARAM (PostgreSQL + FastAPI + João/José Local + Piper TTS + Git + BVC + Pix + Marketplace + Suporte + LGPD)!")


if __name__ == "__main__":
    main()
