"""O limite de duração da transição tem que ser o mesmo na tela (video.js) e no vídeo exportado (edicao.py)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from legendas import edicao
from testes.base import CasoComPasta, precisa_ffmpeg, video_teste

RAIZ = Path(__file__).resolve().parent.parent
CASOS = [[0.6, 0.6], [0.6, 0.6, 0.6], [2.5, 2.5], [1.0, 0.4, 1.0], [5, 5]]


def limites_da_tela(durs: list[float]) -> list[float]:
    codigo = (RAIZ / "interface" / "video.js").read_text(encoding="utf-8")
    ini = codigo.index("  const TRANS_MIN")
    funcao = codigo[ini:codigo.index("  function arrastarTransicao", ini)]
    ini = codigo.index("  function ajustarTransicoes()")
    funcao += codigo[ini:codigo.index("  const ativoV2", ini)]
    js = f"""
      const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
      const ev = {{ transCentro: true, v1: [] }};
      const dur = (c) => c.fim - c.ini;
      const durTransicao = (i) => ev.v1[i]?.transicao?.dur || 0;
      {funcao}
      const durs = {json.dumps(durs)}; let t = 0;
      ev.v1 = durs.map((d) => ({{ ini: t, fim: (t += d), transicao: null }}));
      const saida = [];
      for (let i = 1; i < durs.length; i++) {{                 // como você faria: estica cada uma até o máximo
        ev.v1[i].transicao = {{ tipo: "fade", dur: 0.1 }};
        ev.v1[i].transicao.dur = limiteTransicao(i);
        ajustarTransicoes();                                    // o que a tela faz depois de cada mudança
      }}
      for (let i = 1; i < durs.length; i++) saida.push(ev.v1[i].transicao ? +ev.v1[i].transicao.dur.toFixed(3) : null);
      console.log(JSON.stringify(saida));"""
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


@unittest.skipIf(shutil.which("node") is None, "sem Node.js para rodar o código da tela")
@precisa_ffmpeg
class LimiteDaTransicao(CasoComPasta):
    def test_tela_e_exportacao_concordam(self):
        from legendas import ffmpeg_utils
        v = video_teste(self.pasta / "v.mp4", 1, som=False)
        fontes = {"f1": (v, ffmpeg_utils.obter_info(v))}
        for durs in CASOS:
            with self.subTest(durs=durs):
                tela = limites_da_tela(durs)
                v1, t = [], 0.0
                for i, d in enumerate(durs):
                    c = {"fonte": "f1", "ini": 0, "fim": d, "congelado": d}      # foto/quadro parado: qualquer duração
                    if i and tela[i - 1]:
                        c["transicao"] = {"tipo": "fade", "dur": tela[i - 1]}
                    v1.append(c)
                n = edicao.normalizar({"v1": v1, "transicao_centro": True}, fontes)
                exportado = [round(c["transicao"]["dur"], 3) if c.get("transicao") else None for c in n["v1"][1:]]
                self.assertEqual(exportado, tela)
