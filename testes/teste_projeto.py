from testes.base import CasoComPasta, ponte_de_teste, precisa_ffmpeg, video_teste


@precisa_ffmpeg
class SalvarAbrirProjeto(CasoComPasta):
    def test_salvar_e_abrir_de_novo(self):
        p, _ev = ponte_de_teste()
        video = video_teste(self.pasta / "fonte.mp4", 3)
        p._janela.escolha = [str(video)]
        fid = p.edicao_abrir()["id"]
        tela = {"v1": [{"id": "c1", "fonte": fid, "ini": 0.5, "fim": 2.5, "transicao": None}], "v2": [], "tx": [],
                "a2": [], "marcadores": [{"t": 1.0}], "formato": "original", "transCentro": True, "nomeSaida": "Final"}
        destino = self.pasta / "meu projeto.ggtic"
        p._janela.escolha = [str(destino)]
        r = p.edicao_salvar(tela, como=True)
        self.assertTrue(r and not r.get("problema"), r)
        self.assertTrue(destino.is_file())

        p2, _ = ponte_de_teste()
        p2._janela.escolha = [str(destino)]
        aberto = p2.edicao_abrir_projeto()
        self.assertFalse(aberto.get("problema"), aberto)
        self.assertEqual(aberto["tela"]["v1"][0]["ini"], 0.5)
        self.assertEqual(aberto["tela"]["nomeSaida"], "Final")
        self.assertFalse(aberto.get("faltando"))

    def test_arquivo_que_nao_e_projeto_da_erro_amigavel(self):
        p, _ = ponte_de_teste()
        falso = self.pasta / "falso.ggtic"
        falso.write_text("isto não é json", encoding="utf-8")
        p._janela.escolha = [str(falso)]
        self.assertIn("problema", p.edicao_abrir_projeto())


@precisa_ffmpeg
class ArquivoQueSumiu(CasoComPasta):
    def test_fonte_ausente_continua_no_projeto_ao_salvar_de_novo(self):
        import json
        p, _ = ponte_de_teste()
        video = video_teste(self.pasta / "fonte.mp4", 2)
        p._janela.escolha = [str(video)]
        fid = p.edicao_abrir()["id"]
        sumido = self.pasta / "sumido.mp4"
        dados = {"app": "GG-TIC", "tipo": "projeto de vídeo", "versao": "x", "principal": fid,
                 "fontes": {fid: {"caminho": str(video)}, "f9": {"caminho": str(sumido), "nome": "sumido.mp4"}, "f7": None},
                 "tela": {"v1": [{"id": "c1", "fonte": fid, "ini": 0, "fim": 1}], "offline": [{"faixa": "v1", "pos": 1, "c": {"id": "c2", "fonte": "f9", "ini": 0, "fim": 1}}]}}
        arq = self.pasta / "p.ggtic"
        arq.write_text(json.dumps(dados), encoding="utf-8")
        p2, _ = ponte_de_teste()
        p2._janela.escolha = [str(arq)]
        aberto = p2.edicao_abrir_projeto()                 # f7 = null não pode derrubar a abertura
        self.assertFalse(aberto.get("problema"), aberto)
        self.assertEqual([f["id"] for f in aberto["faltando"]], ["f9"])
        p2._janela.escolha = [str(self.pasta / "p2.ggtic")]
        p2.edicao_salvar(aberto["tela"], como=True)
        salvo = json.loads((self.pasta / "p2.ggtic").read_text(encoding="utf-8"))
        self.assertEqual(salvo["fontes"]["f9"]["caminho"], str(sumido))
        self.assertEqual(salvo["tela"]["offline"][0]["c"]["id"], "c2")
