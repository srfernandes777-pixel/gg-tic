"""Imagem de um vídeo com o som de outro: o encaixe automático e a cópia gravada."""
from pathlib import Path

from testes.base import CasoComPasta, ponte_de_teste, precisa_ffmpeg, rodar

# "fala" de mentira: rajadas irregulares de ruído em faixas que mudam (nunca se repetem)
FALA = ("anoisesrc=c=pink:a=0.6:d={d}:r=48000:seed={s},"
        "tremolo=f=3.1:d=0.9,volume='0.15+0.85*gt(sin(1.7*t+{s})+sin(2.9*t*(1+t/90))+sin(0.61*t),0.3)':eval=frame,"
        "bandpass=f=900:w=1400,volume=45dB,alimiter=limit=0.8:level=0")


@precisa_ffmpeg
class TrocaSom(CasoComPasta):
    def setUp(self):
        super().setUp()
        self.p, self.ev = ponte_de_teste()
        self.bom = self.pasta / "bom.wav"
        rodar(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", FALA.format(d=50, s=7), "-ac", "2", str(self.bom)])

    def _restaurado(self, filtro: str) -> Path:
        v = self.pasta / "restaurado.mp4"
        rodar(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=25:d=40", "-i", str(self.bom),
               "-f", "lavfi", "-i", "anoisesrc=c=white:a=0.05:r=48000:seed=3", "-filter_complex",
               f"[1:a]{filtro},lowpass=f=1300[a];[a][2:a]amix=2:duration=first:normalize=0[s]", "-map", "0:v", "-map", "[s]",
               "-t", "40", "-c:v", "libx264", "-preset", "ultrafast", "-bf", "2", "-pix_fmt", "yuv420p", "-c:a", "aac", str(v)])
        return v

    def _encaixe(self, video, som):
        self.p._janela.escolha = [str(video)]
        fid = self.p.edicao_abrir()["id"]
        sid = self.p.edicao_importar_caminhos([str(som)])[0]["id"]
        self.assertEqual(self.p.edicao_trocar_som(fid, sid), {"ok": True})
        return fid, sid, self._etapa("encaixe")

    def _etapa(self, qual):
        import time
        fim = time.monotonic() + 120
        while time.monotonic() < fim:
            for tipo, e in list(self.ev):
                if tipo == "edicao_troca_som" and e["etapa"] in (qual, "erro"):
                    self.assertEqual(e["etapa"], qual, e)
                    return e
            time.sleep(0.05)
        self.fail(f"não chegou a etapa {qual}")

    def _quadros(self, v):
        return [l.rsplit(",", 1)[-1] for l in rodar(["ffmpeg", "-v", "error", "-i", str(v), "-map", "0:v", "-f", "framemd5", "-"]).splitlines()
                if not l.startswith("#")]

    def test_encaixa_e_grava_com_a_mesma_imagem(self):
        v = self._restaurado("atrim=start=6.4,asetpts=PTS-STARTPTS")
        fid, sid, r = self._encaixe(v, self.bom)
        self.assertTrue(r["achou"], r)
        self.assertEqual(r["a"], 1.0)
        self.assertAlmostEqual(r["b"], 6.4, delta=0.02)
        self.p.edicao_trocar_som(fid, sid, r["a"], r["b"])
        novo = Path(self._etapa("fim")["fonte"]["caminho"])
        self.assertEqual(novo.parent, v.parent)
        self.assertEqual(self._quadros(v), self._quadros(novo))
        from legendas import troca_som
        c = troca_som.analisar(novo, self.bom)
        self.assertAlmostEqual(c["b"], 6.4, delta=0.02)
        self.assertFalse(list(self.pasta.glob("*.parcial*")))

    def test_corrige_24_para_25_quadros(self):
        v = self._restaurado("aresample=48000,asetrate=50000,aresample=48000")
        *_, r = self._encaixe(v, self.bom)
        self.assertTrue(r["achou"], r)
        self.assertAlmostEqual(r["a"], 25 / 24, delta=0.0006)

    def test_sons_diferentes_nao_encaixam(self):
        outro = self.pasta / "outro.wav"
        rodar(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", FALA.format(d=50, s=41).replace("1.7*t", "2.3*t").replace("0.61", "0.83").replace("3.1", "4.3"), str(outro)])
        *_, r = self._encaixe(self._restaurado("anull"), outro)
        self.assertFalse(r["achou"], r)
