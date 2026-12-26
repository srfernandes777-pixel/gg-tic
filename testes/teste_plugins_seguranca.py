"""Regressão de segurança dos tons importados.

python -m testes
Para incluir estes testes de tela: pip install playwright && playwright install chromium
Sem Playwright, a suíte informa explicitamente que estes testes foram pulados.
"""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

RAIZ = Path(__file__).resolve().parent.parent


@unittest.skipIf(sync_playwright is None, "testes de tela requerem Playwright e Chromium")
class SegurancaPlugins(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        try:
            cls.browser = cls.pw.chromium.launch(headless=True)
        except Exception:
            cls.pw.stop()
            raise
        codigo = (RAIZ / "interface" / "video.js").read_text(encoding="utf-8")
        inicio = codigo.index("  function criarBotaoTom(tom)")
        cls.funcao = codigo[inicio:codigo.index("  TONS.forEach(criarBotaoTom)", inicio)]

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.page = self.browser.new_page(viewport={"width": 1280, "height": 1800})
        self.page.set_content('<div id="av-tons"></div>')

    def tearDown(self):
        self.page.close()

    def criar(self, tom):
        self.page.evaluate("""({codigo, tom}) => {
            window.$ = id => document.getElementById(id);
            window.ev = {cor: {brilho: 7}};
            window.aplicacoes = 0; window.mudancas = 0; window.p = 0;
            window.aplicarCor = () => aplicacoes++;
            window.marcarMudanca = () => mudancas++;
            eval(codigo);
            criarBotaoTom(tom);
        }""", {"codigo": self.funcao, "tom": tom})

    def test_nome_importado_nao_executa_ao_clicar(self):
        # Passa pelo mesmo carregador Python usado pela ponte, inclusive limite de 20 caracteres.
        from legendas import plugins
        nome = '<b onclick=p=1>x</b>'
        dados = {"id": "teste-seguranca", "nome": "Kit", "tons": [{"nome": nome, "cor": {"brilho": 12}}]}
        with tempfile.TemporaryDirectory() as pasta, patch.object(plugins, "_ativos", return_value=[(dados, Path(pasta))]):
            tom = plugins.contribuicoes()["tons"][0]
        self.assertEqual(tom["nome"], nome)
        self.criar(tom)
        botao = self.page.get_by_role("button", name=nome, exact=True)
        self.assertEqual(botao.inner_text(), nome)
        self.assertEqual(botao.locator("b, svg, img, script").count(), 0)
        botao.click()
        self.assertEqual(self.page.evaluate("window.p"), 0)
        self.assertEqual(self.page.evaluate("ev.cor.brilho"), 12)
        self.assertEqual(self.page.evaluate("[aplicacoes, mudancas]"), [1, 1])

    def test_tom_normal_preserva_miniatura_e_cor(self):
        self.criar({"nome": "Pôr do sol & Menta", "plugin": 'Kit <cor>', "cor": {"temperatura": 50}})
        b = self.page.get_by_role("button", name="Pôr do sol & Menta", exact=True)
        self.assertEqual(b.get_attribute("title"), "do plugin Kit <cor>")
        self.assertEqual(b.locator("canvas").evaluate("c => [c.width, c.height]"), [120, 75])
        b.click()
        self.assertEqual(self.page.evaluate("ev.cor"), {"brilho": 0, "contraste": 0, "saturacao": 0, "temperatura": 50, "vinheta": 0})
        self.assertEqual(self.page.evaluate("[aplicacoes, mudancas]"), [1, 1])

    def test_outros_nomes_permanecem_texto(self):
        for nome in ['<svg onload=p=1>', '<img src=x onerror=p=1>', 'A & B < C', '"aspas" e acentos: céu']:
            with self.subTest(nome=nome):
                self.page.locator('#av-tons').evaluate('el => el.replaceChildren()')
                self.criar({"nome": nome, "cor": {}})
                b = self.page.get_by_role("button", name=nome, exact=True)
                self.assertEqual(b.inner_text(), nome)
                self.assertEqual(b.locator('svg, img, script, [onload], [onerror], [onclick]').count(), 0)
                b.click()
                self.assertEqual(self.page.evaluate("window.p"), 0)
