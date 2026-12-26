from legendas import config, estilos, pipeline
from testes.base import CasoComPasta, precisa_ffmpeg, quadro_rgb, trilhas, video_teste


@precisa_ffmpeg
class LegendaQueimada(CasoComPasta):
    def test_queima_e_salva_os_arquivos(self):
        video = video_teste(self.pasta / "fala.mp4", 3)
        falas = [{"inicio": 0.5, "fim": 2.5, "texto": "Teste de legenda queimada"}]
        saidas = pipeline.finalizar(video, falas, config.SAIDA_CPU, estilos.ESTILO_PADRAO,
                                    lambda m: None, lambda f, t=None: None, lambda: False,
                                    arquivos=["srt", "txt"], destino=str(self.pasta / "saida"))
        nomes = {s.suffix for s in saidas}
        self.assertTrue({".srt", ".txt", ".mp4"} <= nomes, nomes)
        mp4 = next(s for s in saidas if s.suffix == ".mp4")
        self.assertAlmostEqual(trilhas(mp4)["video"], 3.0, delta=0.1)
        # com a legenda na tela, a imagem muda bastante em relação ao original (no mesmo instante)
        a, b = quadro_rgb(video, 1.5, 640, 360), quadro_rgb(mp4, 1.5, 640, 360)
        mudou = sum(1 for i in range(0, len(a), 3) if abs(a[i] - b[i]) > 60) / (len(a) / 3)
        self.assertGreater(mudou, 0.005, "a legenda não apareceu no vídeo")
        srt = next(s for s in saidas if s.suffix == ".srt").read_text(encoding="utf-8")
        self.assertIn("Teste de legenda queimada", srt)

    def test_webm_sai_em_mp4_e_srt_anterior_vira_bak(self):
        from testes.base import rodar
        video = self.pasta / "clipe.webm"
        rodar(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:d=2:r=25", "-f", "lavfi", "-i", "sine=d=2",
               "-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-c:a", "libvorbis", "-shortest", str(video)])
        destino = self.pasta / "saida"
        args = dict(arquivos=["srt"], destino=str(destino))
        um = [{"inicio": 0.2, "fim": 1.5, "texto": "Primeira versão"}]
        saidas = pipeline.finalizar(video, um, config.SAIDA_CPU, estilos.ESTILO_PADRAO, lambda m: None,
                                    lambda f, t=None: None, lambda: False, **args)
        mp4 = next(s for s in saidas if s.name.endswith("_legendado.mp4"))
        t = trilhas(mp4)
        self.assertIn("audio", t)
        self.assertAlmostEqual(t["video"], 2.0, delta=0.15)
        srt = next(s for s in saidas if s.suffix == ".srt")
        dois = [{"inicio": 0.2, "fim": 1.5, "texto": "Segunda versão"}]
        pipeline.finalizar(video, dois, config.SAIDA_SRT, estilos.ESTILO_PADRAO, lambda m: None,
                           lambda f, t=None: None, lambda: False, **args)
        self.assertIn("Segunda versão", srt.read_text(encoding="utf-8"))
        self.assertIn("Primeira versão", srt.with_name(srt.name + ".bak").read_text(encoding="utf-8"))
        self.assertFalse(list(destino.glob("*.parcial*")), "sobrou arquivo .parcial")
