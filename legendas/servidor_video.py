"""Um servidorzinho local que entrega o vídeo ao player da janela.

Por que isso existe? Por segurança, a janela (um navegador por dentro) não
pode abrir qualquer arquivo do seu computador direto. Então ligamos um
servidor que só aceita conexões do próprio PC (127.0.0.1), numa porta
aleatória, e só entrega os arquivos que o programa registrou, cada um com
um código secreto no endereço.

Ele também entende "Range" (pedaços do arquivo): é o que permite ao player
pular para o meio do vídeo sem baixar tudo antes.
"""

import mimetypes
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

_arquivos: dict[str, Path] = {}       # código secreto → arquivo
_servidor: ThreadingHTTPServer | None = None
_trava = threading.Lock()

TIPOS = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime",
         ".webm": "video/webm", ".mkv": "video/webm", ".avi": "video/x-msvideo",
         ".flv": "video/x-flv"}


class _Entregador(BaseHTTPRequestHandler):
    def log_message(self, *args):          # silencia o log padrão no terminal
        pass

    def do_GET(self):
        codigo = self.path.strip("/").split("?")[0]
        arquivo = _arquivos.get(codigo)
        if not arquivo or not arquivo.exists():
            self.send_error(404)
            return

        tamanho = arquivo.stat().st_size
        inicio, fim = 0, tamanho - 1
        faixa = self.headers.get("Range")
        if faixa and faixa.startswith("bytes="):
            a, _, b = faixa[6:].split(",")[0].strip().partition("-")
            try:
                if a:
                    inicio = int(a)
                    fim = int(b) if b else tamanho - 1
                else:                                # "bytes=-500": os últimos 500
                    inicio = max(0, tamanho - int(b))
                if inicio < 0 or fim < 0:
                    raise ValueError
            except ValueError:
                faixa, inicio, fim = None, 0, tamanho - 1   # pedido malformado: ignora e manda o arquivo todo (200)
        if faixa and faixa.startswith("bytes="):
            fim = min(fim, tamanho - 1)
            if inicio > fim:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{tamanho}")
                self.end_headers()
                return
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {inicio}-{fim}/{tamanho}")
        else:
            self.send_response(200)

        tipo = TIPOS.get(arquivo.suffix.lower()) or mimetypes.guess_type(arquivo.name)[0] or "application/octet-stream"
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(fim - inicio + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-store")
        # a prévia da tela verde lê os pixels do vídeo num canvas: precisa desta permissão (só 127.0.0.1)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()

        try:
            with open(arquivo, "rb") as f:
                f.seek(inicio)
                restante = fim - inicio + 1
                while restante > 0:
                    pedaco = f.read(min(1024 * 1024, restante))
                    if not pedaco:
                        break
                    self.wfile.write(pedaco)
                    restante -= len(pedaco)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass   # o player pulou para outro trecho e fechou esta conexão: normal


def _garantir_servidor() -> ThreadingHTTPServer:
    global _servidor
    with _trava:
        if _servidor is None:
            _servidor = ThreadingHTTPServer(("127.0.0.1", 0), _Entregador)   # porta 0 = qualquer livre
            _servidor.daemon_threads = True
            threading.Thread(target=_servidor.serve_forever, daemon=True).start()
        return _servidor


def publicar(arquivo: Path) -> str:
    """Registra um arquivo e devolve o endereço para o player."""
    servidor = _garantir_servidor()
    codigo = secrets.token_urlsafe(16)
    _arquivos[codigo] = Path(arquivo)
    host, porta = servidor.server_address[:2]
    return f"http://{host}:{porta}/{codigo}"
