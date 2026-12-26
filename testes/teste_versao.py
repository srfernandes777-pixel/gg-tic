import unittest

from ferramentas import versao


class Versao(unittest.TestCase):
    def test_numero_igual_em_todos_os_lugares(self):
        ok, relatorio = versao.conferir()
        self.assertTrue(ok, "a versão não bate entre os arquivos:\n" + relatorio)
