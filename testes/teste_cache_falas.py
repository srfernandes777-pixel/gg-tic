from legendas import blindagem, falas
from testes.base import CasoComPasta


class CacheDeFalas(CasoComPasta):
    def test_idioma_e_vocabulario_fazem_parte_da_chave(self):
        audio = self.pasta / "fala.wav"
        audio.write_bytes(b"x" * 100)
        blindagem.gravar_json(falas.arquivo_cache(audio, "small", None, ["GG-TIC"]), {"palavras": [[0, 1, "oi"]]})
        self.assertIsNotNone(falas.em_cache(audio, "small", None, ["gg-tic "]))      # mesmos termos, outra grafia
        self.assertIsNone(falas.em_cache(audio, "small", "en", ["GG-TIC"]))          # outro idioma
        self.assertIsNone(falas.em_cache(audio, "small", None, ["GG-TIC", "Ken Burns"]))   # termo novo
        self.assertIsNone(falas.em_cache(audio, "medium", None, ["GG-TIC"]))         # outro modelo
        falas.arquivo_cache(audio, "small", None, ["GG-TIC"]).unlink()
