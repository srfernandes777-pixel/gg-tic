from testes.base import CasoComPasta, esperar_evento, lufs, ponte_de_teste, precisa_ffmpeg, rodar, trilhas, video_teste


@precisa_ffmpeg
class Exportar(CasoComPasta):
    def setUp(self):
        super().setUp()
        self.p, self.ev = ponte_de_teste()

    def _abrir(self, video):
        self.p._janela.escolha = [str(video)]
        return self.p.edicao_abrir()["id"]

    def _exportar(self, projeto: dict, nome: str):
        self.ev.clear()
        projeto.setdefault("exportar", {"qualidade": "rapida"})
        self.assertTrue(self.p.edicao_exportar(projeto, str(self.pasta), None, nome))
        fim = esperar_evento(self.ev, "edicao_fim", 300)
        self.assertTrue(fim.get("ok"), fim)
        return fim

    def test_cortes_e_transicao_no_meio_nao_encurtam(self):
        fid = self._abrir(video_teste(self.pasta / "fonte.mp4", 8))
        fim = self._exportar({"transicao_centro": True, "v1": [
            {"fonte": fid, "ini": 1, "fim": 4},
            {"fonte": fid, "ini": 5, "fim": 7, "transicao": {"tipo": "fade", "dur": 1}}]}, "corte")
        t = trilhas(self.pasta / fim["nome"])
        self.assertAlmostEqual(t["video"], 5.0, delta=0.07)
        self.assertAlmostEqual(t["audio"], 5.0, delta=0.07)

    def test_nome_escolhido_e_nunca_sobrescreve(self):
        fid = self._abrir(video_teste(self.pasta / "fonte.mp4", 2))
        proj = {"v1": [{"fonte": fid, "ini": 0, "fim": 1}]}
        self.assertEqual(self._exportar(dict(proj), "Meu corte: final?.mp4")["nome"], "Meu corte final.mp4")
        self.assertEqual(self._exportar(dict(proj), "Meu corte final")["nome"], "Meu corte final 2.mp4")

    def test_video_sem_som_sai_com_trilha_de_silencio(self):
        fid = self._abrir(video_teste(self.pasta / "mudo.mp4", 3, som=False))
        t = trilhas(self.pasta / self._exportar({"v1": [{"fonte": fid, "ini": 0, "fim": 3}]}, "mudo")["nome"])
        self.assertIn("audio", t)
        self.assertAlmostEqual(t["audio"], 3.0, delta=0.07)

    def test_voz_mais_clara_nao_abaixa_narracao_forte(self):
        from legendas import edicao
        forte = self.pasta / "forte.wav"
        rodar(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
               "anoisesrc=c=pink:a=0.9:d=6,lowpass=f=4000,volume='0.6+0.4*sin(2*PI*3*t)':eval=frame,volume=12dB,alimiter=limit=0.95:level=0",
               "-ar", "48000", "-ac", "1", str(forte)])
        filtro = edicao.filtro_limpeza({"voz": True})
        antes, depois = lufs(forte), lufs(forte, filtro)
        self.assertGreaterEqual(depois, antes - 0.5, f"a voz forte caiu de {antes} para {depois} LUFS")

    def test_erro_so_ao_fechar_aproveita_o_video_pronto(self):
        import subprocess
        from unittest.mock import patch
        from legendas import ffmpeg_utils
        fid = self._abrir(video_teste(self.pasta / "fonte.mp4", 3))
        real, chamadas = ffmpeg_utils.rodar_com_progresso, []

        def cai_no_fim(cmd, *a, **k):                    # o que a placa fez: vídeo pronto, FFmpeg cai ao sair
            if "-filter_complex" not in cmd:
                return real(cmd, *a, **k)
            chamadas.append(cmd)
            r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
            raise subprocess.CalledProcessError(3221225477, cmd, stderr=r.stderr)
        with patch.object(ffmpeg_utils, "rodar_com_progresso", cai_no_fim):
            fim = self._exportar({"v1": [{"fonte": fid, "ini": 0, "fim": 2}]}, "quase")
        self.assertEqual(len(chamadas), 1)
        self.assertAlmostEqual(trilhas(self.pasta / fim["nome"])["video"], 2.0, delta=0.07)

    def test_video_pela_metade_nunca_e_aproveitado(self):
        from legendas import edicao
        v = video_teste(self.pasta / "metade.mp4", 2)
        self.assertFalse(edicao._terminou_inteiro(v, 4.0, "muxing overhead: 0.2%"))
        self.assertFalse(edicao._terminou_inteiro(v, 2.0, "Conversion failed!"))
        self.assertTrue(edicao._terminou_inteiro(v, 2.0, "muxing overhead: 0.2%"))

    def test_som_separado_da_imagem_nas_transicoes(self):
        """Som e imagem na mesma entrada faziam o FFmpeg guardar os próximos clipes inteiros na memória (6 GB)."""
        import re
        from legendas import edicao, ffmpeg_utils
        v = video_teste(self.pasta / "v.mp4", 6)
        fontes = {"f1": (v, ffmpeg_utils.obter_info(v))}
        p = edicao.normalizar({"transicao_centro": True, "v1": [
            {"fonte": "f1", "ini": 0, "fim": 2}, {"fonte": "f1", "ini": 3, "fim": 5, "transicao": {"tipo": "fade", "dur": 0.6}}]}, fontes)
        cmd = edicao.montar_comando(p, fontes, self.pasta / "s.mp4", ["-c:v", "libx264"])
        filtro = cmd[cmd.index("-filter_complex") + 1]
        self.assertFalse(set(re.findall(r"\[(\d+):v:", filtro)) & set(re.findall(r"\[(\d+):a:", filtro)))

    def test_comando_longo_vai_por_arquivo(self):
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        from legendas import ffmpeg_utils
        fid = self._abrir(video_teste(self.pasta / "fonte.mp4", 4))
        antes = set(Path(tempfile.gettempdir()).glob("ggtic_filtro_*"))
        with patch.object(ffmpeg_utils, "LIMITE_COMANDO", 200):
            fim = self._exportar({"v1": [{"fonte": fid, "ini": 0, "fim": 1}, {"fonte": fid, "ini": 2, "fim": 3}]}, "longo")
        self.assertAlmostEqual(trilhas(self.pasta / fim["nome"])["video"], 2.0, delta=0.07)
        self.assertEqual(set(Path(tempfile.gettempdir()).glob("ggtic_filtro_*")), antes)      # não deixa sobra
