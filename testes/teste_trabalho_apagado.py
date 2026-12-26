"""Trabalho apagado da pasta: o ateliê de Vídeo percebe, não recria o projeto e não oferece o rascunho dele."""
import sys
from pathlib import Path
from unittest import mock

from legendas import modelos, projeto
from testes.base import CasoComPasta, ponte_de_teste, precisa_ffmpeg, video_teste


@precisa_ffmpeg
class TrabalhoApagado(CasoComPasta):
    def setUp(self):
        super().setUp()
        for alvo, nome in ((projeto, "RASCUNHO"), (projeto, "PASTA_VERSOES"), (modelos, "ARQUIVO_PREFS")):
            m = mock.patch.object(alvo, nome, self.pasta / "app" / nome.lower())
            m.start()
            self.addCleanup(m.stop)
        (self.pasta / "app").mkdir(exist_ok=True)
        self.projetos = self.pasta / "projetos"
        m = mock.patch.object(projeto, "pasta_autosalvar_padrao", lambda: self.projetos)
        m.start()
        self.addCleanup(m.stop)
        self.p, _ = ponte_de_teste()
        self.video = video_teste(self.pasta / "trabalho.mp4", 1)
        self.p._janela.escolha = [str(self.video)]
        self.fid = self.p.edicao_abrir()["id"]
        self.tela = {"v1": [{"fonte": self.fid, "ini": 0, "fim": 1}]}
        self.arquivo = Path(self.p.edicao_autosalvar(self.tela)["caminho"])

    def test_percebe_e_nao_recria(self):
        self.assertFalse(self.p.edicao_situacao()["apagado"])
        self.arquivo.unlink()
        self.assertTrue(self.p.edicao_situacao()["apagado"])
        self.assertTrue(self.p.edicao_autosalvar(self.tela)["apagado"])
        self.assertFalse(self.arquivo.exists())
        self.assertEqual(self.p.edicao_salvar(self.tela)["nome"], self.arquivo.name)      # Salvar, você mandou: grava
        self.assertTrue(self.arquivo.exists())

    def test_pasta_inteira_apagada(self):
        self.arquivo.unlink()
        self.projetos.rmdir()
        self.assertTrue(self.p.edicao_situacao()["apagado"])

    def test_disco_desligado_nao_e_apagado(self):
        # no Windows, uma letra de unidade que não existe; no Linux, um pendrive que não está montado
        livre = next((c for c in "QRSTUVWXYZ" if not Path(f"{c}:\\").exists()), "Q")
        fora = Path(f"{livre}:\\videos\\x.ggtic") if sys.platform == "win32" else Path("/media/pendrive-que-nao-existe/x.ggtic")
        self.assertFalse(projeto.apagado(fora))

    def test_rascunho_do_projeto_apagado_nao_volta(self):
        self.assertTrue(self.p.edicao_rascunho(self.tela))
        self.assertTrue(self.p.edicao_rascunho_info())
        self.arquivo.unlink()
        self.assertIsNone(self.p.edicao_rascunho_info())

    def test_fechar_nao_toca_em_arquivo(self):
        self.p.edicao_fechar()
        self.assertIsNone(self.p.edicao_situacao())
        self.assertIsNone(self.p.edicao_autosalvar(self.tela))
        self.assertTrue(self.arquivo.exists() and self.video.exists())
