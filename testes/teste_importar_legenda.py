from testes.base import CasoComPasta

from legendas import importar


class ImportarLegenda(CasoComPasta):
    def _ler(self, nome: str, conteudo: str):
        p = self.pasta / nome
        p.write_text(conteudo, encoding="utf-8")
        return importar.ler(p)

    def test_srt_com_bloco_quebrado_no_meio(self):
        falas = self._ler("a.srt", "1\n00:00:01,000 --> 00:00:02,000\nPrimeira\n\n"
                                   "2\n00:00:03,000 -> 00:0X:04,000\nQuebrada\n\n"
                                   "3\n00:00:05,000 --> 00:00:06,000\nTerceira\n"
                                   "4\n00:00:07,000 --> 00:00:08,000\nQuarta\n")
        self.assertEqual([f["texto"] for f in falas], ["Primeira", "Terceira", "Quarta"])
        self.assertEqual(falas[1]["inicio"], 5.0)

    def test_vtt(self):
        falas = self._ler("a.vtt", "WEBVTT\n\n00:01.000 --> 00:02.500 align:start\n<c.x>Oi</c>\n")
        self.assertEqual((falas[0]["inicio"], falas[0]["fim"], falas[0]["texto"]), (1.0, 2.5, "Oi"))

    def test_ass_com_karaoke(self):
        falas = self._ler("a.ass", "[Script Info]\nScriptType: v4.00+\n\n[Events]\n"
                                   "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
                                   "Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\an8}Olá, mundo!\\Nsegunda\n"
                                   "Comment: 0,0:00:02.00,0:00:03.00,Default,,0,0,0,,não entra\n"
                                   "Dialogue: 0,0:00:04.00,0:00:06.00,Default,,0,0,0,,{\\k50}can{\\k100}tan{\\k50}do\n")
        self.assertEqual([f["texto"] for f in falas], ["Olá, mundo!\nsegunda", "cantando"])
        self.assertEqual(falas[1]["palavras"], [[4.0, 6.0, "cantando"]])
