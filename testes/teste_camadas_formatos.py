"""v2.5.1: espaços entre cortes, som separado, camadas escondidas, sobreposição esticada e tipos de arquivo."""
import subprocess
from pathlib import Path

from legendas import edicao, ffmpeg_utils
from testes.base import CasoComPasta, precisa_ffmpeg, rodar, trilhas


@precisa_ffmpeg
class CamadasFormatos(CasoComPasta):
    def setUp(self):
        super().setUp()
        self.fontes = {}
        for fid, cor, tom in (("f1", "red", 500), ("f2", "blue", 1500)):
            v = self.pasta / f"{fid}.mp4"
            rodar(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color={cor}:s=320x180:r=25:d=4", "-f", "lavfi", "-i",
                   f"sine=f={tom}:d=4:r=48000", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", str(v)])
            self.fontes[fid] = (v, ffmpeg_utils.obter_info(v))

    def _exporta(self, **p) -> Path:
        antes = dict(self.fontes)
        r = edicao.exportar({"transicao_centro": True, **p}, self.fontes, self.pasta, "saida", lambda v: None, lambda: False)
        self.assertEqual(self.fontes, antes)                 # o preto dos espaços não vaza para o projeto
        return r

    def _cor(self, v, t, x=160, y=90) -> str:
        r = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", str(v), "-frames:v", "1", "-vf", f"scale=320:180,crop=2:2:{x}:{y}",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        return "preto" if max(r[:3]) < 40 else "vermelho" if r[0] > 150 > r[2] else "azul" if r[2] > 150 else str(tuple(r[:3]))

    def _volume(self, v, t) -> float:
        s = rodar(["ffmpeg", "-hide_banner", "-ss", str(t), "-t", "0.4", "-i", str(v), "-vn", "-af", "volumedetect", "-f", "null", "-"])
        return float(s.split("max_volume:")[1].split("dB")[0])

    def test_espaco_entre_cortes(self):
        v = self._exporta(v1=[{"fonte": "f1", "ini": 0, "fim": 2}, {"fonte": "f2", "ini": 0, "fim": 2, "vao": 1.5}])
        self.assertAlmostEqual(trilhas(v)["video"], 5.5, delta=0.08)
        self.assertEqual([self._cor(v, t) for t in (1, 2.7, 4.5)], ["vermelho", "preto", "azul"])
        self.assertLess(self._volume(v, 2.5), -60)

    def test_so_o_som_do_primeiro(self):
        v = self._exporta(v1=[{"fonte": "f2", "ini": 0, "fim": 2, "vao": 2}],
                          a2=[{"fonte": "f1", "ini": 0, "fim": 2, "inicio": 0, "vol": 1, "separado": True}])
        self.assertEqual(self._cor(v, 1), "preto")
        self.assertGreater(self._volume(v, 1), -30)

    def test_sem_video_1(self):
        v = self._exporta(v1=[], cauda=3, ref="f1", v2=[{"fonte": "f2", "ini": 0, "fim": 2, "inicio": 1, "x": .5, "y": .5, "escala": 1}])
        self.assertAlmostEqual(trilhas(v)["video"], 3, delta=0.08)
        self.assertEqual([self._cor(v, .5), self._cor(v, 2)], ["preto", "azul"])

    def test_som_separado_com_velocidade(self):
        v = self._exporta(v1=[{"fonte": "f1", "ini": 0, "fim": 4, "mudo": True}],
                          a2=[{"fonte": "f1", "ini": 0, "fim": 4, "inicio": 1, "vel": 2, "vol": 1, "separado": True}])
        self.assertGreater(self._volume(v, 2.5), -30)
        self.assertLess(self._volume(v, 3.3), -60)

    def test_camada_escondida_e_esticada(self):
        v = self._exporta(v1=[{"fonte": "f1", "ini": 0, "fim": 1}], v1_oculto=True,
                          v2=[{"fonte": "f2", "ini": 0, "fim": 1, "inicio": 0, "x": .5, "y": .25, "escala": 1, "esticar": .5}])
        self.assertEqual([self._cor(v, .5, 160, 40), self._cor(v, .5, 160, 140)], ["azul", "preto"])
        self.assertGreater(self._volume(v, .3), -30)

    def test_todos_os_tipos(self):
        for tipo in edicao.RECIPIENTES:
            with self.subTest(tipo=tipo):
                v = self._exporta(v1=[{"fonte": "f1", "ini": 0, "fim": 1}, {"fonte": "f2", "ini": 0, "fim": 1, "vao": .5}],
                                  exportar={"recipiente": tipo, "audio_kbps": 128})
                self.assertEqual(v.suffix, f".{tipo}")
                s = rodar(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(v)]).split()
                self.assertEqual(s, ["audio"] if tipo in edicao.SO_SOM else ["video"] if tipo == "gif" else ["video", "audio"])
                self.assertAlmostEqual(ffmpeg_utils.obter_info(v)["duracao"], 2.5, delta=0.12)
        self.assertFalse(list(self.pasta.glob(".*parcial*")))
