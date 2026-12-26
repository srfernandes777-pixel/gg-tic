"""A PONTE entre a página (HTML/JS) e o Python.

Como funciona, em duas direções:

  Página → Python
      No JavaScript, escrevemos:   await pywebview.api.transcrever({...})
      e o pywebview chama o método  Ponte.transcrever(...)  aqui embaixo.
      Todo método público (sem "_" no começo) fica disponível para o JS.

  Python → Página
      Usamos  janela.evaluate_js("app.receber({...})")
      que executa um pedacinho de JavaScript dentro da página.
      É assim que mandamos log, progresso e cada fala nova para a revisão.

Eventos que a página recebe (campo "tipo"):
  log         → uma linha no Registro
  progresso   → move a barra
  segmento    → uma fala nova chegou (vira um cartão editável)
  transcrito  → a etapa 1 terminou; agora é revisar e finalizar
  fim         → terminou de vez (com sucesso, cancelado ou erro)
  hardware    → a detecção da placa de vídeo terminou
  previa      → andamento da cópia leve para o player (quando o original não toca)
"""

import base64
import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from dataclasses import asdict
from pathlib import Path

import webview
import webview.util

from . import blindagem, batidas, reverso, troca_som, config, falas, diagnostico, kit, momentos, erros, estilos, ffmpeg_utils, hardware, modelos, pipeline, servidor_video, texto, trabalhador, vocabulario, importar, edicao, projeto, recentes, rascunho_legendas, recursos, ortografia, ia, plugins, atualizacao

registro = logging.getLogger("gg-tic.ponte")



def filtro(descricao: str, extensoes: str) -> str:
    """Um filtro da janela "Abrir arquivo" no formato que o pywebview aceita.

    Ele só aceita letras, números e espaços na descrição (nada de vírgula, hífen ou
    parênteses) e extensões como "*.mp4;*.mov". Aqui limpamos as duas coisas e,
    se mesmo assim não servir, caímos para "Todos os arquivos".
    """
    import re
    desc = re.sub(r"[^\w ]+", " ", descricao)
    desc = re.sub(r" +", " ", desc).strip() or "Arquivos"
    exts = ";".join(e for e in re.split(r"[;\s]+", extensoes) if re.fullmatch(r"\*(\.(\w+|\*))*", e)) or "*.*"
    texto = f"{desc} ({exts})"
    try:
        webview.util.parse_file_type(texto)
        return texto
    except Exception:                                          # noqa: BLE001
        return "Todos os arquivos (*.*)"


TODOS = "Todos os arquivos (*.*)"

class Ponte:
    def __init__(self) -> None:
        # Atributos com "_" NÃO são expostos ao JavaScript (de propósito)
        self._janela: webview.Window | None = None
        self._video: Path | None = None
        self._legenda_vizinha: Path | None = None
        self._fontes: dict = {}                 # ateliê de Vídeo: {id: (caminho, info)}
        self._ocupado = False
        self._cancelar = False
        self._hardware: dict | None = None
        self._info: dict = {}                 # largura, altura, duração do vídeo atual
        self._fazendo_previa = False
        self._ultimos_salvos: list[Path] = []
        self._download: modelos.Download | None = None
        self._monitor = recursos.Monitor(self._enviar)    # indicador de CPU/GPU/RAM
        self._proxies: dict = {}                # fid → caminho da cópia leve (proxy) já pronta
        self._fila_proxy: list = []
        self._trava_proxy = threading.Lock()
        # Começa a procurar a placa de vídeo já, em segundo plano
        hardware.iniciar_deteccao(self._ao_detectar_hardware)

    def _ao_detectar_hardware(self, resultado: hardware.Resultado) -> None:
        self._hardware = resultado.para_tela()
        self._enviar("hardware", **self._hardware)

    def _conectar(self, janela: webview.Window) -> None:
        self._janela = janela
        self._fechada = False
        # Quando a janela fecha, paramos de mandar avisos para ela
        # (senão o Windows reclama de "objeto descartado" no terminal)
        janela.events.closing += self._ao_fechando
        janela.events.closed += self._ao_fechar
        janela.events.loaded += self._ligar_soltar
        d = recursos.ler_desempenho()
        self._monitor.intervalo = 5.0 if d["efetivo"] == "leve" else 2.5
        if d["indicador"]:
            self._monitor.iniciar()

    def _ao_fechando(self) -> None:
        """A janela COMEÇOU a fechar: a partir daqui ninguém manda mais nada para a página.

        Se um aviso (CPU/RAM, miniaturas, progresso) chegasse enquanto o Windows desmonta a
        janela, o .NET reclamava no terminal ("InvalidAsynchronousStateException") ao fechar.
        """
        self._fechada = True
        self._monitor.parar()

    def _ao_fechar(self) -> None:
        self._fechada = True
        self._cancelar = True         # se algo estava rodando, para
        self._monitor.parar()
        trabalhador.obter().encerrar()
        registro.info("Janela fechada")

    # ============================================= arrastar arquivos para dentro da janela
    def _ligar_soltar(self) -> None:
        """O pywebview entrega o caminho completo dos arquivos soltos na janela (o navegador sozinho não dá)."""
        try:
            self._janela.dom.document.events.drop += self._ao_soltar
        except Exception as exc:                                  # noqa: BLE001
            registro.warning("Arrastar e soltar indisponível: %s", exc)

    @staticmethod
    def _tipo_de_arquivo(c: Path) -> str:
        ext = c.suffix.lower()
        lista = lambda txt: {e.strip().lstrip("*").lower() for e in txt.replace(";", " ").split()}
        if ext == ".ggtic":
            return "projeto"
        if ext in lista(config.EXTENSOES_VIDEO):
            return "video"
        if ext in lista(config.EXTENSOES_AUDIO):
            return "audio"
        if ext in ffmpeg_utils.EXTENSOES_IMAGEM:
            return "imagem"
        return "outro"

    def _ao_soltar(self, evento: dict) -> None:
        arquivos = []
        for f in (evento.get("dataTransfer") or {}).get("files") or []:
            caminho = f.get("pywebviewFullPath")
            if not caminho:
                continue
            c = Path(caminho)
            if c.is_file():
                arquivos.append({"caminho": str(c), "nome": c.name, "tipo": self._tipo_de_arquivo(c)})
        registro.info("Arquivos soltos na janela: %s", [a["nome"] for a in arquivos])
        if arquivos:
            self._enviar("soltos", arquivos=arquivos)

    # ============================================= Python → Página (eventos)
    def _enviar(self, tipo: str, **dados) -> None:
        if self._janela is None or getattr(self, "_fechada", False):
            return
        evento = json.dumps({"tipo": tipo, **dados}, ensure_ascii=False)
        try:
            self._janela.evaluate_js(f"window.app && window.app.receber({evento})")
        except Exception as exc:  # noqa: BLE001
            # a página ainda não carregou (ou já fechou): não derruba nada,
            # mas deixa rastro no diagnóstico (antes sumia sem deixar pista)
            registro.debug("Evento %s não entregue à página: %s", tipo, exc)

    def _avisar_windows(self) -> None:
        """Se você estiver em outra janela, faz o GG-TIC piscar na barra de tarefas e tocar um som."""
        if sys.platform.startswith("linux"):
            self._avisar_linux()
            return
        if sys.platform != "win32":
            return
        try:
            import ctypes
            import winsound
            from ctypes import wintypes

            hwnd = ctypes.windll.user32.FindWindowW(None, config.NOME_PROGRAMA)
            if not hwnd or ctypes.windll.user32.GetForegroundWindow() == hwnd:
                return
            winsound.MessageBeep(winsound.MB_ICONASTERISK)

            class FLASHWINFO(ctypes.Structure):
                _fields_ = [("cbSize", wintypes.UINT), ("hwnd", wintypes.HWND),
                            ("dwFlags", wintypes.DWORD), ("uCount", wintypes.UINT),
                            ("dwTimeout", wintypes.DWORD)]
            # 0x3 = pisca título e barra; 0xC = até você voltar para a janela
            info = FLASHWINFO(ctypes.sizeof(FLASHWINFO), hwnd, 0x3 | 0xC, 0, 0)
            ctypes.windll.user32.FlashWindowEx(ctypes.byref(info))
        except Exception:
            pass

    def _avisar_linux(self) -> None:
        """No Linux: pede atenção na barra (o ícone pisca ou fica destacado, conforme a área de trabalho)."""
        try:
            from gi.repository import GLib
            janela_gtk = getattr(getattr(self._janela, "native", None), "window", None)
            if janela_gtk is None:
                return

            def marcar() -> bool:
                if not janela_gtk.is_active():
                    janela_gtk.set_urgency_hint(True)
                    janela_gtk.connect("focus-in-event", lambda *_: janela_gtk.set_urgency_hint(False))
                return False
            GLib.idle_add(marcar)
        except Exception:                                  # noqa: BLE001
            pass

    def _log(self, texto: str) -> None:
        self._enviar("log", texto=texto)

    def _progresso(self, valor: float, status: str) -> None:
        self._enviar("progresso", valor=max(0.0, min(1.0, valor)), status=status)

    # ============================================ Página → Python (comandos)
    def _modelos_na_tela(self) -> list[str]:
        """Os modelos que aparecem como opção: os já baixados + o padrão."""
        padrao = modelos.modelo_padrao()
        lista = [m for m in modelos.IDS if modelos.baixado(m) or m == padrao]
        return lista or [padrao]

    def opcoes(self) -> dict:
        """A página pergunta quais modelos, idiomas, saídas e estilos existem."""
        return {
            "modelos": self._modelos_na_tela(),
            "modelo_padrao": modelos.modelo_padrao(),
            "idiomas": config.IDIOMAS,
            "idioma_padrao": config.IDIOMA_PADRAO,
            "saidas": config.MODOS_SAIDA,
            "saida_padrao": config.SAIDA_SRT,
            "estilos": [e.para_tela() for e in estilos.todos()],
            "estilo_padrao": estilos.ESTILO_PADRAO,
            "sistema": "linux" if sys.platform.startswith("linux") else ("windows" if sys.platform == "win32" else sys.platform),
            "ffmpeg_ok": ffmpeg_utils.verificar_ffmpeg(),
            "hardware": self._hardware,   # None enquanto a detecção ainda roda
        }

    def escolher_video(self) -> dict | None:
        """Abre a janela 'Abrir arquivo' do Windows (vídeo ou só áudio)."""
        if self._ocupado or self._janela is None:
            return None
        tipos = (filtro("Vídeos e áudios", config.EXTENSOES_VIDEO + " " + config.EXTENSOES_AUDIO),
                 filtro("Só vídeos", config.EXTENSOES_VIDEO), filtro("Só áudios", config.EXTENSOES_AUDIO), TODOS)
        resultado = self._janela.create_file_dialog(webview.FileDialog.OPEN, file_types=tipos)
        if not resultado:
            return None
        video = self._carregar_video(Path(resultado[0]))
        recentes.adicionar("legendas", Path(resultado[0]))
        return video

    def _carregar_video(self, caminho: Path) -> dict:
        self._video = caminho
        self._legenda_vizinha = importar.ao_lado_do_video(self._video)
        self._info = ffmpeg_utils.obter_info(self._video)
        self._info["so_audio"] = bool(not self._info["largura"] and self._info["tem_audio"])
        registro.info("Vídeo escolhido: %s | %s", self._video, self._info)
        if self._info["tem_audio"]:
            threading.Thread(target=self._trabalho_onda, args=(self._video,), daemon=True).start()
        problema = None
        try:
            pipeline.verificar_video(self._info)     # avisa logo, antes de você clicar em Transcrever
        except erros.ProblemaConhecido as p:
            problema = p.para_tela()
        return {
            "problema": problema,
            "nome": self._video.name,
            "caminho": str(self._video),
            "url": servidor_video.publicar(self._video),   # endereço para o player da janela
            "info": self._info,
            "limite": texto.limite_por_formato(self._info["largura"], self._info["altura"]),
            # já existe uma legenda com o mesmo nome? (ex.: de uma transcrição anterior)
            "legenda": self._legenda_vizinha.name if self._legenda_vizinha else None,
        }

    def _trabalho_onda(self, video: Path) -> None:
        """A forma de onda do som (para a linha do tempo da revisão). Guardada na pasta temporária."""
        try:
            pasta = Path(tempfile.gettempdir()) / "gg-tic"
            pasta.mkdir(exist_ok=True)
            marca = hashlib.sha1(f"{video}|{video.stat().st_size}|{video.stat().st_mtime}".encode()).hexdigest()[:16]
            onda = pasta / f"onda_leg_{marca}.png"
            if onda.exists() or edicao.onda_do_audio(video, onda, largura=2400, altura=120):
                if self._video == video:
                    self._enviar("onda", url=servidor_video.publicar(onda))
        except Exception as exc:                                  # noqa: BLE001
            registro.warning("Sem forma de onda (%s): %s", video.name, exc)

    def abrir_legenda(self, vizinha: bool = False) -> dict | None:
        """Abre um .srt/.vtt/.ass pronto para revisar no editor (sem transcrever).

        vizinha=True: a legenda com o mesmo nome do vídeo (oferecida pela tela).
        """
        if self._ocupado or self._janela is None or not self._video:
            return None
        if vizinha and self._legenda_vizinha:
            caminho = self._legenda_vizinha
        else:
            resultado = self._janela.create_file_dialog(
                webview.FileDialog.OPEN, directory=str(self._video.parent),
                file_types=(filtro("Legendas", ";".join(importar.EXTENSOES)), TODOS))
            if not resultado:
                return None
            caminho = Path(resultado[0])
        try:
            falas = importar.ler(caminho)
        except erros.ProblemaConhecido as p:
            return {"problema": p.para_tela()}
        except OSError as exc:
            registro.warning("Não abri a legenda %s: %s", caminho, exc)
            return {"problema": {"titulo": "Não consegui abrir a legenda", "mensagem": str(exc), "dica": ""}}
        # linhas compridas demais para este formato (comum em legendas de fora) são reorganizadas;
        # as que já cabem ficam como vieram
        limite = self._limite()
        for f in falas:
            if any(len(l) > limite for l in f["texto"].split("\n")) or f["texto"].count("\n") > 1:
                f["texto"] = texto.quebrar_linhas(" ".join(f["texto"].split()), limite)
        duracao = self._info.get("duracao") or 0
        depois = sum(1 for f in falas if duracao and f["inicio"] >= duracao)
        return {"nome": caminho.name, "falas": falas, "depois_do_fim": depois}

    def alternar_tela_cheia(self) -> bool:
        """F11: tela cheia de verdade (sem a barra da janela). F11 de novo volta."""
        if self._janela is not None:
            self._janela.toggle_fullscreen()
            self._tela_cheia = not getattr(self, "_tela_cheia", False)
        return getattr(self, "_tela_cheia", False)

    def definir_tela_cheia(self, ligar: bool) -> bool:
        """A prévia em tela cheia do ateliê de Vídeo liga/desliga a tela cheia da janela junto."""
        if bool(ligar) != getattr(self, "_tela_cheia", False):
            return self.alternar_tela_cheia()
        return getattr(self, "_tela_cheia", False)

    # ------------------------------------------- presets de exportação seus (Fase J)
    def presets_listar(self) -> list[dict]:
        seus = [p for p in modelos._ler_prefs().get("presets_exportacao", []) if isinstance(p, dict)]
        return seus + plugins.contribuicoes()["presets"]          # os de plugins vêm marcados ("plugin")

    def presets_salvar(self, preset: dict) -> list[dict]:
        if not isinstance(preset, dict):
            return self.presets_listar()
        nome = " ".join(str(preset.get("nome") or "Meu preset").split())[:40]
        exp = preset.get("exp") if isinstance(preset.get("exp"), dict) else {}
        limpo = {"id": "u_" + hashlib.sha1(nome.lower().encode()).hexdigest()[:8], "nome": nome,
                 "exp": {k: exp[k] for k in ("fps", "codec", "modo", "qualidade", "mbps", "audio_kbps") if k in exp},
                 "formato": preset.get("formato") if preset.get("formato") in ("original", "9:16", "1:1", "4:5", "16:9") else None,
                 "resolucao": preset.get("resolucao") if preset.get("resolucao") in ("auto", "1080", "720") else None}
        prefs = modelos._ler_prefs()
        lista = [p for p in prefs.get("presets_exportacao", []) if isinstance(p, dict) and p.get("id") != limpo["id"]]
        prefs["presets_exportacao"] = (lista + [limpo])[-20:]
        modelos._gravar_prefs(prefs)
        return prefs["presets_exportacao"]

    def presets_remover(self, id_preset: str) -> list[dict]:
        prefs = modelos._ler_prefs()
        prefs["presets_exportacao"] = [p for p in prefs.get("presets_exportacao", []) if isinstance(p, dict) and p.get("id") != id_preset]
        modelos._gravar_prefs(prefs)
        return prefs["presets_exportacao"]

    # ================================================== ateliê de Vídeo
    # As fontes (vídeos e fotos usados na edição) ficam aqui; a tela só conhece os ids ("f1", "f2"…).

    # ----- miniaturas/onda: cache válido já vai junto na abertura da fonte,
    # sem depender do aviso assíncrono (que pode chegar antes do registro
    # na tela, se perder, ou vir de um projeto anterior com o mesmo id)
    @staticmethod
    def _cache_valido(arquivo: Path) -> bool:
        try:
            return arquivo.is_file() and arquivo.stat().st_size > 512
        except OSError:
            return False

    def _arquivos_midia(self, caminho: Path, info: dict) -> tuple[Path, Path]:
        pasta = Path(tempfile.gettempdir()) / "gg-tic"
        pasta.mkdir(exist_ok=True)
        marca = hashlib.sha1(f"{caminho}|{caminho.stat().st_size}|{caminho.stat().st_mtime}".encode()).hexdigest()[:16]
        return pasta / f"tira110_{marca}.jpg", pasta / f"onda_{marca}.png"

    def _midia_em_cache(self, caminho: Path, info: dict) -> dict:
        """URLs da tira/onda se já existirem (e forem válidas) no cache."""
        try:
            if info.get("imagem"):
                return {"tira": servidor_video.publicar(caminho)}
            tira, onda = self._arquivos_midia(caminho, info)
            saida = {}
            if not info.get("so_audio") and self._cache_valido(tira):
                saida["tira"] = servidor_video.publicar(tira)
            if info.get("tem_audio") and self._cache_valido(onda):
                saida["onda"] = servidor_video.publicar(onda)
            return saida
        except Exception as exc:  # noqa: BLE001
            registro.debug("Cache de mídia indisponível (%s): %s", caminho.name, exc)
            return {}

    def _nova_fonte(self, caminho: Path) -> dict | None:
        info = ffmpeg_utils.obter_info(caminho)
        tem_imagem = info["largura"] and (info["duracao"] or info.get("imagem"))
        so_som = not info["largura"] and info["tem_audio"] and info["duracao"]       # música (mp3, wav…)
        if not (tem_imagem or so_som):
            registro.warning("Fonte recusada (sem imagem nem som): %s | %s", caminho, info)
            return None
        info["so_audio"] = bool(so_som)
        self._marcar_recorte(caminho, info)
        self._fontes_n = getattr(self, "_fontes_n", 0) + 1
        fid = f"f{self._fontes_n}"
        self._fontes[fid] = (caminho, info)
        threading.Thread(target=self._trabalho_midia, args=(fid, caminho, info), daemon=True).start()
        return {"id": fid, "nome": caminho.name, "caminho": str(caminho), "pasta": str(caminho.parent),
                "url": servidor_video.publicar(caminho), "info": info, **self._midia_em_cache(caminho, info)}

    def edicao_abrir(self) -> dict | None:
        """Escolher o vídeo principal (começa um projeto novo)."""
        if self._ocupado or self._janela is None:
            return None
        tipos = (filtro("Arquivos de vídeo", config.EXTENSOES_VIDEO), TODOS)
        resultado = self._janela.create_file_dialog(webview.FileDialog.OPEN, file_types=tipos)
        if not resultado:
            return None
        return self._abrir_video_edicao(Path(resultado[0]))

    def _abrir_video_edicao(self, video: Path) -> dict:
        self._fontes = {}
        self._faltando = {}
        self._proxies = {}
        fonte = self._nova_fonte(video)
        if not fonte or fonte["info"].get("imagem"):
            info = ffmpeg_utils.obter_info(video)
            try:
                pipeline.verificar_video(info)
            except erros.ProblemaConhecido as p:
                return {"problema": p.para_tela()}
            return {"problema": {"titulo": "Vídeo ilegível", "mensagem": "Não encontrei um vídeo neste arquivo.",
                                 "dica": "Para fotos e logos, abra um vídeo primeiro e use a aba Mídia."}}
        self._edicao_principal = video
        self._projeto_arquivo = None
        recentes.adicionar("video", video)
        registro.info("Ateliê de Vídeo: %s | %s", video, fonte["info"])
        return fonte

    def edicao_importar(self, tipo: str | None = None) -> list[dict]:
        """Adicionar arquivos à aba Mídia. tipo: "video", "imagem", "audio" ou nada (todos juntos)."""
        if self._ocupado or self._janela is None or not getattr(self, "_edicao_principal", None):
            return []
        imagens = ";".join(f"*{e}" for e in ffmpeg_utils.EXTENSOES_IMAGEM)
        grupos = {"video": ("Vídeos", config.EXTENSOES_VIDEO), "imagem": ("Imagens", imagens), "audio": ("Áudios e músicas", config.EXTENSOES_AUDIO)}
        if tipo in grupos:
            tipos = (filtro(*grupos[tipo]), TODOS)
        else:
            tipos = (filtro("Vídeos imagens e músicas", ";".join(g[1] for g in grupos.values())), *(filtro(*g) for g in grupos.values()), TODOS)
        resultado = self._janela.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True,
                                                    directory=str(self._edicao_principal.parent), file_types=tipos)
        return self._importar_caminhos(resultado or [])

    def edicao_importar_caminhos(self, caminhos: list[str]) -> list[dict]:
        """Mesma coisa que edicao_importar, mas com arquivos arrastados para a janela."""
        if self._ocupado or not getattr(self, "_edicao_principal", None):
            return []
        return self._importar_caminhos(caminhos or [])

    def _importar_caminhos(self, caminhos: list[str]) -> list[dict]:
        novas, recusadas = [], []
        for c in caminhos:
            f = self._nova_fonte(Path(c))
            (novas if f else recusadas).append(f or Path(c).name)
        if recusadas:
            self._enviar("edicao_recusadas", nomes=recusadas)
        return novas

    def _trabalho_midia(self, fid: str, caminho: Path, info: dict) -> None:
        """Em segundo plano: a tira de quadros e a onda do áudio de uma fonte."""
        if info.get("imagem"):
            self._enviar("edicao_midia", fonte=fid, caminho=str(caminho), tira=servidor_video.publicar(caminho))
            return
        if info.get("so_audio"):
            _, onda = self._arquivos_midia(caminho, info)
            if self._cache_valido(onda) or edicao.onda_do_audio(caminho, onda):
                self._enviar("edicao_midia", fonte=fid, caminho=str(caminho), onda=servidor_video.publicar(onda))
            return
        tira, onda = self._arquivos_midia(caminho, info)   # 110 px: miniaturas grandes ficam nítidas

        def fazer_onda() -> None:   # ao mesmo tempo que as miniaturas (antes era uma depois da outra)
            try:
                if info.get("tem_audio") and (self._cache_valido(onda) or edicao.onda_do_audio(caminho, onda)):
                    self._enviar("edicao_midia", fonte=fid, caminho=str(caminho), onda=servidor_video.publicar(onda))
            except Exception as exc:                              # noqa: BLE001
                registro.warning("Sem onda do áudio (%s): %s", caminho.name, exc)
        threading.Thread(target=fazer_onda, daemon=True).start()
        try:
            if not self._cache_valido(tira):   # cache vazio/corrompido não pode travar a miniatura p/ sempre
                tira.unlink(missing_ok=True)
                edicao.tira_de_quadros(caminho, info["duracao"], tira)
            if not self._cache_valido(tira):
                raise RuntimeError("a tira gerada ficou vazia")
            self._enviar("edicao_midia", fonte=fid, caminho=str(caminho), tira=servidor_video.publicar(tira))
        except Exception as exc:                                  # noqa: BLE001
            registro.warning("Sem tira de quadros (%s): %s", caminho.name, exc)
        if recursos.precisa_proxy(info):
            self._pedir_proxy(fid, caminho, info)

    # ------------------------------------------- proxy: cópia leve de vídeos pesados, só para a prévia
    def _pedir_proxy(self, fid: str, caminho: Path, info: dict) -> None:
        with self._trava_proxy:
            self._fila_proxy.append((fid, caminho, info))
            if len(self._fila_proxy) > 1:
                return                            # já tem um sendo feito: este espera a vez
        threading.Thread(target=self._trabalho_proxy, daemon=True).start()

    def _trabalho_proxy(self) -> None:
        ffmpeg_utils.prioridade_baixa(True, ociosa=True)      # v2.5.1: nunca disputa o processador com a exportação
        while True:
            with self._trava_proxy:
                if not self._fila_proxy:
                    return
                fid, caminho, info = self._fila_proxy[0]
            try:
                if self._fontes.get(fid, (None,))[0] == caminho:
                    self._fazer_proxy(fid, caminho, info)
            except Exception as exc:                              # noqa: BLE001
                registro.warning("Proxy não criado (%s): %s", caminho.name, exc)
                self._enviar("edicao_proxy", fonte=fid, estado="erro")
            with self._trava_proxy:
                self._fila_proxy.pop(0)

    def _fazer_proxy(self, fid: str, caminho: Path, info: dict) -> None:
        pasta = Path(tempfile.gettempdir()) / "gg-tic"
        pasta.mkdir(exist_ok=True)
        marca = hashlib.sha1(f"{caminho}|{caminho.stat().st_size}|{caminho.stat().st_mtime}".encode()).hexdigest()[:16]
        destino = pasta / f"proxy_{marca}.mp4"
        if not destino.exists():
            registro.info("Criando proxy de %s (%dx%d %s)", caminho.name, info["largura"], info["altura"], info.get("codec"))
            parcial = destino.with_suffix(".parcial.mp4")
            ultimo = [0.0]

            def progresso(f: float) -> None:
                if f - ultimo[0] >= 0.02 or f >= 1:
                    ultimo[0] = f
                    self._enviar("edicao_proxy", fonte=fid, estado="progresso", valor=f)
            # sempre no processador, sem pressa: GOP curto para pular rápido na linha do tempo
            ffmpeg_utils.criar_copia_previa(
                caminho, parcial, info.get("duracao", 0),
                ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "28", "-g", "15", "-tune", "fastdecode"],
                ao_progresso=progresso, foi_cancelado=lambda: getattr(self, "_fechada", False))
            parcial.replace(destino)
        self._proxies[fid] = destino
        self._enviar("edicao_proxy", fonte=fid, estado="pronta", url=servidor_video.publicar(destino))

    def edicao_previa(self, fid: str) -> bool:
        """O player não abre esta fonte (ex.: HEVC do iPhone): cópia leve só para a tela."""
        if fid not in getattr(self, "_fontes", {}):
            return False
        if fid in self._proxies:                  # a cópia leve (proxy) já existe: serve para isso também
            self._enviar("edicao_previa", fonte=fid, estado="pronta", url=servidor_video.publicar(self._proxies[fid]))
            return True
        if any(item[0] == fid for item in self._fila_proxy):
            return True                           # o proxy já está sendo feito; ele avisa quando terminar
        if self._fazendo_previa:
            return False
        caminho, info = self._fontes[fid]
        self._fazendo_previa = True
        threading.Thread(target=self._trabalho_previa, args=(caminho, info, "edicao_previa", fid),
                         daemon=True).start()
        return True

    # ------------------------------------------- exportação em segundo plano (Fase K)
    # Cada "Exportar" entra numa fila e o FFmpeg roda com prioridade baixa: dá para continuar
    # editando (e até abrir outro projeto) enquanto exporta. A fila guarda uma cópia do projeto.
    def edicao_exportar(self, projeto: dict, destino: str | None = None, sufixo: str | None = None,
                        nome: str | None = None) -> str | None:
        principal = getattr(self, "_edicao_principal", None)
        if not principal:
            return None
        if not hasattr(self, "_fila_exp"):
            self._fila_exp, self._trava_exp, self._n_exp, self._exp_ativo = [], threading.Lock(), 0, False
        with self._trava_exp:
            self._n_exp += 1
            # sufixo: o fim do nome do arquivo (ex.: " - short 2"); sem ele, "_editado"
            sufixo = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", str(sufixo))[:60] if sufixo else "_editado"
            # nome: o nome escolhido para o arquivo final (sem a extensão); vazio = "<vídeo>_editado"
            nome = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", str(nome or ""))
            nome = re.sub(rf"\.({'|'.join(edicao.RECIPIENTES)})$", "", nome.strip(), flags=re.I).rstrip(". ")[:120] or None
            tarefa = {"id": f"e{self._n_exp}", "projeto": projeto, "destino": destino, "fontes": dict(self._fontes), "sufixo": sufixo, "nome": nome,
                      "principal": principal, "cancelar": False, "estado": "na fila", "valor": 0.0}
            self._fila_exp.append(tarefa)
            iniciar = not self._exp_ativo
            self._exp_ativo = True
        self._enviar_fila()
        if iniciar:
            threading.Thread(target=self._trabalho_fila_exp, daemon=True).start()
        return tarefa["id"]

    def edicao_cancelar_exportacao(self, id_tarefa: str | None = None) -> None:
        for t in getattr(self, "_fila_exp", []):
            if id_tarefa in (None, t["id"]) and t["estado"] in ("na fila", "exportando"):
                t["cancelar"] = True
                if t["estado"] == "na fila":
                    t["estado"] = "cancelada"
                if id_tarefa is None and t["estado"] == "exportando":
                    break
        self._enviar_fila()

    def _enviar_fila(self) -> None:
        fila = [{"id": t["id"], "estado": t["estado"], "valor": round(t["valor"], 3), "nome": t.get("nome") or t["principal"].stem}
                for t in getattr(self, "_fila_exp", []) if t["estado"] in ("na fila", "exportando")]
        self._enviar("edicao_fila", fila=fila)

    def _trabalho_fila_exp(self) -> None:
        ffmpeg_utils.prioridade_baixa(True)
        while True:
            with self._trava_exp:
                tarefa = next((t for t in self._fila_exp if t["estado"] == "na fila"), None)
                if tarefa is None:
                    self._fila_exp = []
                    self._exp_ativo = False
                    return
                tarefa["estado"] = "exportando"
            self._enviar_fila()
            self._trabalho_exportar(tarefa)
            tarefa["estado"] = "feita"
            self._enviar_fila()

    def _trabalho_exportar(self, tarefa: dict) -> None:
        principal, projeto_, destino, job = tarefa["principal"], tarefa["projeto"], tarefa["destino"], tarefa["id"]
        inicio = time.monotonic()

        def progresso(f: float) -> None:
            tarefa["valor"] = f
            self._enviar("edicao_progresso", valor=f, tarefa=job)
        try:
            pasta = Path(destino) if destino else principal.parent
            usados = {f["fonte"] for faixa in ("v1", "v2", "a2") for f in (projeto_.get(faixa) or []) if isinstance(f, dict) and f.get("fonte")}
            entradas = [principal] + [c for fid, (c, _i) in tarefa["fontes"].items() if fid in usados and c != principal]
            blindagem.conferir_tarefa(entradas, pasta, espaco_bytes=blindagem.tamanho(principal))
            saida = edicao.exportar(
                projeto_, tarefa["fontes"], pasta, tarefa.get("nome") or principal.stem,
                sufixo="" if tarefa.get("nome") else tarefa.get("sufixo", "_editado"),
                ao_progresso=progresso,
                foi_cancelado=lambda: tarefa["cancelar"] or getattr(self, "_fechada", False),
                log=lambda t: registro.info(t),
                ao_etapa=lambda t: self._enviar("edicao_etapa", texto=t, tarefa=job),
                ao_codificador=lambda t: tarefa.__setitem__("codificador", t))
            self._ultimos_salvos = [saida]
            plugins.chamar("ao_exportar_video", str(saida))
            self._enviar("edicao_fim", ok=True, nome=saida.name, caminho=str(saida),
                         segundos=round(time.monotonic() - inicio), tarefa=job, codificador=tarefa.get("codificador"))
            self._avisar_windows()
        except ffmpeg_utils.Interrompido:
            self._enviar("edicao_fim", ok=False, cancelado=True, tarefa=job)
        except Exception as exc:                                  # noqa: BLE001
            registro.exception("Falha ao exportar o vídeo editado")
            self._enviar("edicao_fim", ok=False, problema=erros.traduzir(exc).para_tela(), tarefa=job)

    # ------------------------------------------- ouvir a limpeza do som antes de exportar (Fase K)
    def edicao_ouvir_limpo(self, fid: str, ini: float, duracao: float = 8, ruido: int = 0, voz: bool = False,
                           zumbido: bool = False, efeito_voz: str | None = None) -> dict | None:
        if fid not in self._fontes:
            return None
        caminho, info = self._fontes[fid]
        if not info.get("tem_audio"):
            return {"problema": {"titulo": "Sem som", "mensagem": "Este arquivo não tem áudio.", "dica": ""}}
        pasta = Path(tempfile.gettempdir()) / "gg-tic"
        pasta.mkdir(exist_ok=True)
        filtro = edicao.filtro_limpeza({"ruido": ruido, "voz": voz, "zumbido": zumbido, "efeito_voz": efeito_voz}) or "anull"
        destino = pasta / f"ouvir_{fid}_{int(time.time() * 1000)}.m4a"
        for velho in pasta.glob("ouvir_*.m4a"):
            if time.time() - velho.stat().st_mtime > 600:
                velho.unlink(missing_ok=True)
        try:
            ffmpeg_utils._rodar(["ffmpeg", "-y", "-ss", f"{max(0.0, float(ini)):.3f}", "-t", f"{min(30.0, max(1.0, float(duracao))):.3f}",
                                 "-i", str(caminho), "-vn", "-af", filtro, "-c:a", "aac", "-b:a", "160k", str(destino)])
        except Exception as exc:                                  # noqa: BLE001
            return {"problema": erros.traduzir(exc).para_tela()}
        return {"url": servidor_video.publicar(destino)}

    # ------------------------------------------- narração gravada no microfone (Fase K)
    def narracao_iniciar(self, extensao: str = "webm") -> str | None:
        principal = getattr(self, "_edicao_principal", None)
        if not principal:
            return None
        pasta = principal.parent / "GG-TIC narrações"
        try:
            pasta.mkdir(exist_ok=True)
        except OSError:
            pasta = Path(tempfile.gettempdir()) / "gg-tic"
            pasta.mkdir(exist_ok=True)
        nome = time.strftime("narração %Y-%m-%d %H-%M-%S")
        bruto = pasta / f"{nome}.{'ogg' if extensao == 'ogg' else 'webm'}"
        bruto.write_bytes(b"")
        self._narracoes = getattr(self, "_narracoes", {})
        ident = f"n{len(self._narracoes) + 1}_{int(time.time())}"
        self._narracoes[ident] = bruto
        return ident

    def narracao_parte(self, ident: str, base64_dados: str) -> bool:
        import base64
        bruto = getattr(self, "_narracoes", {}).get(ident)
        if not bruto:
            return False
        with open(bruto, "ab") as f:
            f.write(base64.b64decode(base64_dados))
        return True

    def narracao_fim(self, ident: str) -> dict | None:
        bruto = getattr(self, "_narracoes", {}).pop(ident, None)
        if not bruto or not bruto.exists() or bruto.stat().st_size < 200:
            return {"problema": {"titulo": "Nada gravado", "mensagem": "O microfone não mandou som.",
                                 "dica": "Confira se o microfone certo está escolhido e se o sistema deixa o GG-TIC usar o microfone"
                                         + (" (Configurações → Som → Entrada)." if sys.platform.startswith("linux") else ".")}}
        final = bruto.with_suffix(".m4a")
        try:                                            # o .webm do navegador não diz a duração: vira .m4a
            ffmpeg_utils._rodar(["ffmpeg", "-y", "-i", str(bruto), "-vn", "-c:a", "aac", "-b:a", "192k", str(final)])
            bruto.unlink(missing_ok=True)
        except Exception as exc:                        # noqa: BLE001
            return {"problema": erros.traduzir(exc).para_tela()}
        fonte = self._nova_fonte(final)
        if not fonte:
            return {"problema": {"titulo": "Gravação ilegível", "mensagem": final.name, "dica": ""}}
        registro.info("Narração gravada: %s (%.1f s)", final, fonte["info"]["duracao"])
        return fonte

    def narracao_descartar(self, ident: str) -> None:
        bruto = getattr(self, "_narracoes", {}).pop(ident, None)
        if bruto:
            bruto.unlink(missing_ok=True)

    # ------------------------------------------- histórico de versões (Fase K)
    def _chave_versoes(self) -> Path | None:
        return getattr(self, "_projeto_arquivo", None) or getattr(self, "_edicao_principal", None)

    def versoes_listar(self) -> list[dict]:
        chave = self._chave_versoes()
        return projeto.listar_versoes(chave) if chave else []

    def versoes_abrir(self, arquivo: str) -> dict | None:
        c = Path(str(arquivo))
        if not c.is_file() or projeto.PASTA_VERSOES not in c.parents:
            return {"problema": {"titulo": "Versão não encontrada", "mensagem": c.name, "dica": ""}}
        antes = getattr(self, "_projeto_arquivo", None)
        r = self._abrir_projeto_em(c, rascunho=True)
        self._projeto_arquivo = antes                   # Salvar continua indo para o projeto de sempre
        if isinstance(r, dict) and antes:
            r["nome"] = antes.name
        return r

    def edicao_capa(self, projeto: dict, tempo: float, destino: str | None = None) -> dict:
        try:
            principal = self._edicao_principal
            pasta = Path(destino) if destino else principal.parent
            arquivo = edicao.capa(projeto, dict(self._fontes), float(tempo), pasta, principal.stem)
            return {"nome": arquivo.name, "caminho": str(arquivo), "url": servidor_video.publicar(arquivo)}
        except Exception as exc:                                  # noqa: BLE001
            registro.exception("Falha ao salvar a capa")
            return {"problema": erros.traduzir(exc).para_tela()}

    # ------------------------------------------- projetos (.ggtic)
    def _fonte_para_tela(self, fid: str) -> dict:
        caminho, info = self._fontes[fid]
        return {"id": fid, "nome": caminho.name, "caminho": str(caminho), "pasta": str(caminho.parent),
                "url": servidor_video.publicar(caminho), "info": info, **self._midia_em_cache(caminho, info)}

    def edicao_salvar(self, tela: dict, como: bool = False) -> dict | None:
        """Salvar (Ctrl+S) ou Salvar como (Ctrl+Shift+S)."""
        if self._janela is None or not getattr(self, "_edicao_principal", None):
            return None
        destino = getattr(self, "_projeto_arquivo", None)
        if como or not destino:
            principal = self._edicao_principal
            resultado = self._janela.create_file_dialog(
                webview.FileDialog.SAVE, directory=str(principal.parent),
                save_filename=principal.stem + projeto.EXTENSAO,
                file_types=(filtro("Projeto do GG TIC", "*.ggtic"), TODOS))
            if not resultado:
                return None
            destino = Path(resultado if isinstance(resultado, str) else resultado[0])
            if destino.suffix.lower() != projeto.EXTENSAO:
                destino = destino.with_suffix(projeto.EXTENSAO)
        try:
            destino.parent.mkdir(parents=True, exist_ok=True)      # a pasta pode ter sido apagada junto
            projeto.salvar(destino, tela, self._fontes, self._id_principal(), getattr(self, "_faltando", None))
        except OSError as exc:
            registro.warning("Não salvei o projeto %s: %s", destino, exc)
            return {"problema": {"titulo": "Não consegui salvar", "mensagem": str(exc),
                                 "dica": "Escolha outra pasta (Salvar como)."}}
        self._projeto_arquivo = destino
        recentes.adicionar("projeto", destino)
        projeto.guardar_versao(destino, destino, "salvo")
        registro.info("Projeto salvo: %s", destino)
        return {"nome": destino.name, "caminho": str(destino)}

    # ------------------------------------------- marcação inteligente de momentos
    def edicao_momentos(self, fids: list, pausa_min: float = 0.8) -> dict:
        """Pausas longas e picos de energia do som de cada fonte (tempos do arquivo). Guardado em cache."""
        saida = {}
        if not hasattr(self, "_cache_momentos"):
            self._cache_momentos = {}
        for fid in fids or []:
            if fid not in self._fontes:
                continue
            caminho, info = self._fontes[fid]
            if not info.get("tem_audio") or info.get("imagem"):
                continue
            chave = (str(caminho), round(float(pausa_min), 2), blindagem.tamanho(caminho))
            if chave not in self._cache_momentos:
                try:
                    self._cache_momentos[chave] = momentos.analisar(Path(caminho), float(pausa_min), info.get("duracao", 0))
                except Exception as exc:                          # noqa: BLE001
                    registro.warning("Momentos de %s: %s", Path(caminho).name, exc)
                    continue
            saida[fid] = self._cache_momentos[chave]
        return saida

    # ------------------------------------------- editar o vídeo pelo texto (falas palavra por palavra)
    def edicao_falas(self, fid: str, modelo: str | None = None, so_cache: bool = False) -> dict:
        """Já transcrito: devolve as palavras na hora. Senão começa a transcrever e avisa por eventos
        "edicao_falas" (progresso e fim). Usa o modelo padrão das Legendas e o vocabulário atual."""
        if fid not in self._fontes:
            return {"problema": {"titulo": "Arquivo não encontrado", "mensagem": "Este clipe não está mais na Mídia."}}
        caminho, info = self._fontes[fid]
        caminho = Path(caminho)
        if info.get("imagem") or not info.get("tem_audio"):
            return {"problema": {"titulo": "Sem falas", "mensagem": "Este clipe não tem som para transcrever."}}
        modelo = modelo or modelos.modelo_padrao()
        termos = vocabulario.termos(vocabulario.carregar().get("atual"))
        pronto = falas.em_cache(caminho, modelo, None, termos, aceitar_antigo=so_cache)
        if pronto and isinstance(pronto.get("palavras"), list):
            return {"pronto": True, "fonte": fid, **pronto}
        if so_cache:
            return {"nada": True, "modelo": modelo}
        if not modelos.baixado(modelo):
            return {"problema": {"titulo": "Falta o modelo de transcrição",
                                 "mensagem": f"O modelo “{modelo}” ainda não foi baixado.",
                                 "dica": "No ateliê de Legendas, em Modelo → gerenciar, baixe um modelo (o “small” é um bom começo)."}}
        if getattr(self, "_falas_ocupado", False):
            return {"problema": {"titulo": "Já estou ouvindo outro vídeo", "mensagem": "Espere terminar ou cancele."}}
        self._falas_ocupado, self._falas_cancelar = True, False
        ultimo = [0.0]

        def progresso(v: float, texto: str) -> None:
            if v - ultimo[0] >= 0.01 or v >= 1 or v < ultimo[0]:
                ultimo[0] = v
                self._enviar("edicao_falas", etapa="progresso", fonte=fid, valor=round(v, 3), texto=texto)

        def rodar() -> None:
            try:
                r = falas.transcrever(caminho, info.get("duracao", 0), modelo, None, progresso,
                                      lambda: self._falas_cancelar, termos)
                self._enviar("edicao_falas", etapa="fim", fonte=fid, ok=True, **r)
            except falas.Cancelado:
                self._enviar("edicao_falas", etapa="fim", fonte=fid, ok=False, cancelado=True)
            except Exception as exc:                          # noqa: BLE001
                registro.exception("Falas de %s falharam", caminho.name)
                self._enviar("edicao_falas", etapa="fim", fonte=fid, ok=False, problema=erros.traduzir(exc).para_tela())
            finally:
                self._falas_ocupado = False
        threading.Thread(target=rodar, daemon=True).start()
        return {"comecou": True, "modelo": modelo}

    def edicao_falas_cancelar(self) -> None:
        self._falas_cancelar = True

    # ------------------------------------------- tocar ao contrário
    def edicao_reverso(self, fid: str, ini: float, fim: float) -> dict:
        """Grava o trecho [ini, fim] invertido e avisa com "edicao_reverso" (progresso e fim, com a fonte nova)."""
        if fid not in self._fontes:
            return {"problema": {"titulo": "Arquivo não encontrado", "mensagem": "Este clipe não está mais na Mídia."}}
        caminho, info = self._fontes[fid]
        if info.get("imagem") or not info.get("largura"):
            return {"problema": {"titulo": "Não dá para inverter", "mensagem": "Só vídeos tocam ao contrário."}}
        if getattr(self, "_reverso_ocupado", False):
            return {"problema": {"titulo": "Já estou invertendo outro clipe", "mensagem": "Espere terminar."}}
        ini = max(0.0, float(ini)); fim = min(float(info.get("duracao") or fim), float(fim))
        if fim - ini < 0.1:
            return {"problema": {"titulo": "Trecho curto demais", "mensagem": "O clipe precisa ter pelo menos 0,1 s."}}
        self._reverso_ocupado, self._reverso_cancelar = True, False
        ultimo = [0.0]

        def progresso(v: float) -> None:
            if v - ultimo[0] >= 0.02 or v >= 1:
                ultimo[0] = v
                self._enviar("edicao_reverso", etapa="progresso", origem=fid, valor=round(v, 3))

        def rodar() -> None:
            try:
                novo = reverso.criar(Path(caminho), info, ini, fim, progresso, lambda: self._reverso_cancelar)
                f = self._nova_fonte(novo)
                if not f:
                    raise RuntimeError("a cópia invertida não abriu")
                self._enviar("edicao_reverso", etapa="fim", ok=True, origem=fid, ini=ini, fim=fim, fonte=f)
            except reverso.Cancelado:
                self._enviar("edicao_reverso", etapa="fim", ok=False, origem=fid, cancelado=True)
            except Exception as exc:                          # noqa: BLE001
                registro.exception("Inverter %s falhou", Path(caminho).name)
                self._enviar("edicao_reverso", etapa="fim", ok=False, origem=fid, problema=erros.traduzir(exc).para_tela())
            finally:
                self._reverso_ocupado = False
        threading.Thread(target=rodar, daemon=True).start()
        return {"ok": True}

    def edicao_reverso_cancelar(self) -> None:
        self._reverso_cancelar = True

    # ------------------------------------------- trocar o som pelo de outro vídeo
    def edicao_trocar_som(self, fid: str, som: str, a: float | None = None, b: float = 0.0) -> dict:
        """Sem "a": ouve os dois arquivos e avisa o encaixe. Com "a" e "b": grava a cópia com o som novo.
        Tudo chega pelo evento "edicao_troca_som" (etapas ouvindo, encaixe, gravando, fim, erro)."""
        if fid not in self._fontes or som not in self._fontes:
            return {"problema": {"titulo": "Arquivo não encontrado", "mensagem": "Um dos vídeos não está mais na Mídia."}}
        video, info = self._fontes[fid]
        outro, info_som = self._fontes[som]
        if info.get("imagem") or not info.get("largura") or not info_som.get("tem_audio"):
            return {"problema": {"titulo": "Não dá para trocar", "mensagem": "Escolha um vídeo e um arquivo que tenha som."}}
        if getattr(self, "_troca_ocupada", False):
            return {"problema": {"titulo": "Já estou trocando outro som", "mensagem": "Espere terminar."}}
        if a is not None and not (0.5 <= float(a) <= 2.0 and abs(float(b)) < 1e6):
            return {"problema": {"titulo": "Ajuste inválido", "mensagem": "O ajuste do som está fora do possível."}}
        video, outro = Path(video), Path(outro)
        self._troca_ocupada, self._troca_cancelar = True, False
        ultimo = [-1.0]

        def progresso(etapa: str):
            def avisa(v: float) -> None:
                if v - ultimo[0] >= 0.01 or v < ultimo[0]:
                    ultimo[0] = v
                    self._enviar("edicao_troca_som", etapa=etapa, valor=round(v, 3))
            return avisa

        def rodar() -> None:
            try:
                fim = None
                if a is None:
                    if info.get("tem_audio"):
                        r = troca_som.analisar(video, outro, info.get("duracao") or 0, info_som.get("duracao") or 0,
                                               progresso("ouvindo"), lambda: self._troca_cancelar)
                    else:                                    # vídeo mudo: não há com o que comparar
                        r = {"achou": False, "a": 1.0, "b": 0.0, "mudo": True}
                    fim = {"etapa": "encaixe", **r}
                else:
                    novo = troca_som.gravar(video, outro, info, float(a), float(b),
                                            progresso("gravando"), lambda: self._troca_cancelar)
                    if info.get("matte"):                    # a imagem é a mesma: o fundo já tirado continua valendo
                        ia.copiar_recorte(video, info, novo)
                    f = self._nova_fonte(novo)
                    if not f:
                        raise RuntimeError("a cópia com o som novo não abriu")
                    fim = {"etapa": "fim", "fonte": f}
            except troca_som.Cancelado:
                fim = {"etapa": "cancelado"}
            except Exception as exc:                          # noqa: BLE001
                registro.exception("Trocar o som de %s falhou", video.name)
                fim = {"etapa": "erro", "problema": erros.traduzir(exc).para_tela()}
            finally:
                self._troca_ocupada = False                  # antes do aviso: a tela pode pedir a próxima etapa na hora
            self._enviar("edicao_troca_som", **fim)
        threading.Thread(target=rodar, daemon=True).start()
        return {"ok": True}

    def edicao_trocar_som_cancelar(self) -> None:
        self._troca_cancelar = True

    # ------------------------------------------- batidas da música (cortar no ritmo)
    def edicao_batidas(self, fid: str) -> dict:
        """Já analisada: devolve na hora. Senão analisa em segundo plano e avisa com "edicao_batidas"."""
        if fid not in self._fontes:
            return {"problema": {"titulo": "Arquivo não encontrado", "mensagem": "Esta música não está mais na Mídia."}}
        caminho, info = self._fontes[fid]
        caminho = Path(caminho)
        if info.get("imagem") or not info.get("tem_audio", True):
            return {"problema": {"titulo": "Sem som", "mensagem": "Este arquivo não tem som para ouvir o ritmo."}}
        pronto = batidas.em_cache(caminho)
        if pronto:
            return {"pronto": True, "fonte": fid, **pronto}

        def rodar() -> None:
            try:
                r = batidas.analisar(caminho)
                self._enviar("edicao_batidas", fonte=fid, ok=True, **r)
            except Exception as exc:                          # noqa: BLE001
                registro.exception("Batidas de %s falharam", caminho.name)
                self._enviar("edicao_batidas", fonte=fid, ok=False, problema=erros.traduzir(exc).para_tela())
        threading.Thread(target=rodar, daemon=True).start()
        return {"ok": True, "analisando": True}

    # ------------------------------------------- salvamento automático (pasta padrão)
    def _prefs_autosalvar(self) -> dict:
        prefs = modelos._ler_prefs().get("autosalvar") or {}
        pasta = prefs.get("pasta") or str(projeto.pasta_autosalvar_padrao())
        return {"ligado": prefs.get("ligado", True), "pasta": pasta}

    def autosalvar_info(self) -> dict:
        p = self._prefs_autosalvar()
        atual = getattr(self, "_projeto_arquivo", None)
        return {**p, "padrao": p["pasta"] == str(projeto.pasta_autosalvar_padrao()),
                "projeto": str(atual) if atual else None}

    def autosalvar_config(self, ligado: bool | None = None, escolher_pasta: bool = False, padrao: bool = False) -> dict:
        prefs = modelos._ler_prefs()
        atual = prefs.get("autosalvar") or {}
        if ligado is not None:
            atual["ligado"] = bool(ligado)
        if padrao:
            atual.pop("pasta", None)
        if escolher_pasta and self._janela is not None:
            inicio = self._prefs_autosalvar()["pasta"]
            r = self._janela.create_file_dialog(webview.FileDialog.FOLDER,
                                                directory=inicio if Path(inicio).is_dir() else str(Path.home()))
            if r:
                atual["pasta"] = str(r if isinstance(r, str) else r[0])
        prefs["autosalvar"] = atual
        modelos._gravar_prefs(prefs)
        return self.autosalvar_info()

    def autosalvar_abrir_pasta(self) -> None:
        alvo = getattr(self, "_projeto_arquivo", None)
        if alvo and Path(alvo).exists():
            self._mostrar_no_explorador(Path(alvo))
            return
        pasta = Path(self._prefs_autosalvar()["pasta"])
        pasta.mkdir(parents=True, exist_ok=True)
        if sys.platform == "win32":
            os.startfile(str(pasta))                              # noqa: S606
        else:
            subprocess.Popen(["xdg-open", str(pasta)])

    def edicao_autosalvar(self, tela: dict) -> dict | None:
        """Salva o projeto sozinho. Projeto ainda sem arquivo: cria um na pasta padrão (sem sobrescrever outro)."""
        if not getattr(self, "_edicao_principal", None) or not self._prefs_autosalvar()["ligado"]:
            return None
        destino = getattr(self, "_projeto_arquivo", None)
        novo = destino is None
        if destino and projeto.apagado(destino):        # você apagou o projeto: não ressuscita sozinho
            return {"apagado": True, "nome": destino.name}
        try:
            if novo:
                pasta = Path(self._prefs_autosalvar()["pasta"])
                pasta.mkdir(parents=True, exist_ok=True)
                destino = projeto.destino_livre(pasta, self._edicao_principal.stem)
            projeto.salvar(destino, tela, self._fontes, self._id_principal(), getattr(self, "_faltando", None))
        except OSError as exc:
            registro.warning("Salvamento automático falhou (%s): %s", destino, exc)
            return {"problema": {"titulo": "O salvamento automático falhou", "mensagem": str(exc),
                                 "dica": "Escolha outra pasta no indicador ao lado de Salvar."}}
        self._projeto_arquivo = destino
        if novo:
            recentes.adicionar("projeto", destino)
            registro.info("Projeto guardado automaticamente em %s", destino)
        projeto.guardar_versao(destino, destino, "auto")
        return {"nome": destino.name, "caminho": str(destino), "pasta": str(destino.parent), "novo": novo,
                "hora": time.strftime("%H:%M")}

    def _id_principal(self) -> str | None:
        alvo = getattr(self, "_edicao_principal", None)
        return next((fid for fid, (c, _) in self._fontes.items() if c == alvo), None)

    def edicao_rascunho(self, tela: dict) -> bool:
        """Rascunho automático (a tela chama de tempos em tempos). Silencioso."""
        if not getattr(self, "_edicao_principal", None):
            return False
        try:
            dono = getattr(self, "_projeto_arquivo", None)
            projeto.salvar(projeto.RASCUNHO, tela, self._fontes, self._id_principal(), getattr(self, "_faltando", None),
                           None if dono and projeto.apagado(dono) else dono)
            chave = self._chave_versoes()
            if chave:
                projeto.guardar_versao(chave, projeto.RASCUNHO, "auto")
            return True
        except OSError:
            return False

    def edicao_situacao(self) -> dict | None:
        """O trabalho aberto ainda existe? (projeto salvo: o .ggtic; sem projeto: o próprio vídeo)"""
        video = getattr(self, "_edicao_principal", None)
        if not video:
            return None
        arquivo = getattr(self, "_projeto_arquivo", None)
        alvo = Path(arquivo or video)
        return {"nome": alvo.name, "projeto": str(arquivo) if arquivo else None, "video": str(video),
                "apagado": projeto.apagado(alvo)}

    def edicao_fechar(self) -> None:
        """O ateliê de Vídeo volta para "Abrir um vídeo". Nenhum arquivo é tocado."""
        if self._ocupado:
            return
        registro.info("Ateliê de Vídeo: trabalho fechado (%s)", getattr(self, "_edicao_principal", None))
        self._fontes, self._faltando, self._proxies = {}, {}, {}
        self._edicao_principal = self._projeto_arquivo = None

    def edicao_rascunho_info(self) -> dict | None:
        return projeto.info_rascunho()

    def edicao_rascunho_descartar(self) -> None:
        """O trabalho já está salvo num projeto de verdade (ou você dispensou): o rascunho não serve mais."""
        try:
            projeto.RASCUNHO.unlink(missing_ok=True)
        except OSError:
            pass

    def edicao_abrir_projeto(self, rascunho: bool = False) -> dict | None:
        """Abrir um .ggtic (ou o rascunho automático). Devolve a tela e as fontes; avisa as que sumiram."""
        if self._ocupado or self._janela is None:
            return None
        if rascunho:
            caminho = projeto.RASCUNHO
        else:
            resultado = self._janela.create_file_dialog(
                webview.FileDialog.OPEN, file_types=(filtro("Projeto do GG TIC", "*.ggtic"), TODOS))
            if not resultado:
                return None
            caminho = Path(resultado[0])
        return self._abrir_projeto_em(caminho, rascunho)

    def _abrir_projeto_em(self, caminho: Path, rascunho: bool = False) -> dict:
        try:
            dados = projeto.ler(caminho)
        except Exception as exc:                                  # noqa: BLE001
            registro.warning("Projeto ilegível %s: %s", caminho, exc)
            return {"problema": {"titulo": "Não consegui abrir o projeto", "mensagem": str(exc), "dica": ""}}
        self._fontes, faltando = {}, []
        self._faltando = {}
        self._proxies = {}
        maior = 0
        for fid, f in dados["fontes"].items():
            if not (isinstance(fid, str) and fid.startswith("f") and fid[1:].isdigit()):
                continue
            maior = max(maior, int(fid[1:]))
            c = Path(str(f.get("caminho", "")))
            info = ffmpeg_utils.obter_info(c) if c.is_file() else None
            if info and (info["largura"] or info["tem_audio"]):
                info["so_audio"] = not info["largura"]
                self._marcar_recorte(c, info)
                self._fontes[fid] = (c, info)
                threading.Thread(target=self._trabalho_midia, args=(fid, c, info), daemon=True).start()
            else:
                faltando.append({"id": fid, "nome": f.get("nome") or c.name, "caminho": str(c)})
                self._faltando[fid] = {"caminho": str(c), "nome": f.get("nome") or c.name}
        self._fontes_n = maior
        principal = dados.get("principal")
        self._principal_do_projeto = principal
        videos = [c for c, info in self._fontes.values() if info["largura"] and not info.get("imagem")]
        self._edicao_principal = self._fontes[principal][0] if principal in self._fontes else (
            videos[0] if videos else None)
        self._projeto_arquivo = None if rascunho else caminho
        if not rascunho:
            recentes.adicionar("projeto", caminho)
        registro.info("Projeto aberto: %s (%d fontes, %d faltando)", caminho, len(self._fontes), len(faltando))
        return {"tela": dados["tela"], "principal": principal, "nome": None if rascunho else caminho.name,
                "fontes": [self._fonte_para_tela(fid) for fid in self._fontes], "faltando": faltando}

    def edicao_procurar_fonte(self, fid: str, nome: str = "") -> dict | None:
        """Um arquivo do projeto mudou de lugar: procurar de novo (fica com o mesmo id)."""
        if self._janela is None or not isinstance(fid, str):
            return None
        resultado = self._janela.create_file_dialog(webview.FileDialog.OPEN, file_types=(
            filtro(Path(nome).stem or "Arquivo", f"*{Path(nome).suffix or '.*'}"), TODOS))
        if not resultado:
            return None
        c = Path(resultado[0])
        info = ffmpeg_utils.obter_info(c)
        if not (info["largura"] or info["tem_audio"]):
            return {"problema": {"titulo": "Arquivo não serve", "mensagem": f"Não encontrei imagem nem som em {c.name}.", "dica": ""}}
        info["so_audio"] = not info["largura"]
        self._fontes[fid] = (c, info)
        getattr(self, "_faltando", {}).pop(fid, None)
        self._proxies.pop(fid, None)
        if fid == getattr(self, "_principal_do_projeto", None) or (
                not getattr(self, "_edicao_principal", None) and info["largura"]):
            self._edicao_principal = c
        threading.Thread(target=self._trabalho_midia, args=(fid, c, info), daemon=True).start()
        return self._fonte_para_tela(fid)

    # ------------------------------------------- estilos próprios e biblioteca (Fase I)
    def estilos_listar(self) -> list[dict]:
        return [e.para_tela() for e in estilos.todos()]

    def estilos_salvar(self, dados: dict, novo: bool = False) -> dict:
        e = estilos.salvar_proprio(dados if isinstance(dados, dict) else {}, novo=bool(novo))
        registro.info("Estilo próprio salvo: %s (%s)", e.nome, e.id)
        return {"estilo": e.para_tela(), "estilos": self.estilos_listar()}

    def estilos_remover(self, id_estilo: str) -> list[dict]:
        estilos.remover_proprio(str(id_estilo))
        return self.estilos_listar()

    def estilos_biblioteca(self) -> list[dict]:
        return estilos.biblioteca()

    def estilos_exportar(self, id_estilo: str) -> dict | None:
        """Salva um estilo seu num arquivo .ggestilo (para mandar a alguém ou guardar)."""
        e = next((x for x in estilos.proprios() if x.id == id_estilo), None)
        if e is None or self._janela is None:
            return None
        r = self._janela.create_file_dialog(webview.FileDialog.SAVE, save_filename=f"{e.nome}.ggestilo",
                                            file_types=(filtro("Estilo do GG TIC", "*.ggestilo"), TODOS))
        if not r:
            return None
        destino = Path(r if isinstance(r, str) else r[0])
        if destino.suffix.lower() != ".ggestilo":
            destino = destino.with_suffix(".ggestilo")
        dados = {k: v for k, v in e.para_tela()["editar"].items() if k not in ("proprio", "fonte", "fonte_web", "peso_web")}
        blindagem.gravar_json(destino, {"app": "GG-TIC", "tipo": "estilo de legenda", "estilo": dados}, indent=1)
        return {"nome": destino.name, "caminho": str(destino)}

    def estilos_importar(self) -> dict | None:
        if self._janela is None:
            return None
        r = self._janela.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True,
                                            file_types=(filtro("Estilo do GG TIC", "*.ggestilo;*.json"), TODOS))
        if not r:
            return None
        novos, ruins = [], []
        for c in r:
            try:
                d = json.loads(Path(c).read_text(encoding="utf-8"))
                d = d.get("estilo", d) if isinstance(d, dict) else None
                if not isinstance(d, dict) or "cor" not in d:
                    raise ValueError("não é um estilo")
                novos.append(estilos.salvar_proprio(d, novo=True).nome)
            except Exception as exc:                              # noqa: BLE001
                registro.warning("Estilo não importado (%s): %s", c, exc)
                ruins.append(Path(c).name)
        return {"novos": novos, "ruins": ruins, "estilos": self.estilos_listar()}

    # ------------------------------------------- kit visual (.ggkit)
    def kit_exportar(self, dados: dict) -> dict | None:
        """Salva o kit: o estilo de legenda escolhido (completo) + destaque/animação/altura/ritmo + cor e ritmo do vídeo."""
        if self._janela is None or not isinstance(dados, dict):
            return None
        leg = dict(dados.get("legenda") or {})
        id_estilo = leg.pop("estilo_id", None)
        e = next((x for x in estilos.todos() if x.id == id_estilo), None)
        if e is not None:
            leg["estilo"] = {**asdict(e), "base": e.base or e.id}     # estilo do programa: a fonte é a dele mesmo
        nome = " ".join(str(dados.get("nome") or (e.nome if e else "Meu kit")).split())[:40] or "Meu kit"
        pasta = projeto.pasta_documentos() / "GG-TIC" / "Kits"
        try:
            pasta.mkdir(parents=True, exist_ok=True)
        except OSError:
            pasta = Path.home()
        r = self._janela.create_file_dialog(webview.FileDialog.SAVE, directory=str(pasta), save_filename=f"{nome}{kit.EXTENSAO}",
                                            file_types=(filtro("Kit visual do GG TIC", f"*{kit.EXTENSAO}"), TODOS))
        if not r:
            return None
        destino = Path(r if isinstance(r, str) else r[0])
        if destino.suffix.lower() != kit.EXTENSAO:
            destino = destino.with_suffix(kit.EXTENSAO)
        try:
            k = kit.salvar(destino, {"nome": destino.stem, "legenda": leg, "video": dados.get("video")})
        except (OSError, ValueError) as exc:
            return {"problema": {"titulo": "Não consegui salvar o kit", "mensagem": str(exc), "dica": "Tente outra pasta."}}
        registro.info("Kit salvo: %s", destino)
        return {"nome": destino.name, "caminho": str(destino), "partes": [p for p in ("legenda", "video") if p in k]}

    def kit_importar(self, caminho: str | None = None) -> dict | None:
        """Abre um .ggkit. O estilo vira um estilo seu (sem repetir se você já tem um igual)."""
        if not caminho:
            if self._janela is None:
                return None
            r = self._janela.create_file_dialog(webview.FileDialog.OPEN,
                                                file_types=(filtro("Kit visual do GG TIC", f"*{kit.EXTENSAO}"), TODOS))
            if not r:
                return None
            caminho = r[0]
        try:
            k = kit.ler(Path(caminho))
        except (OSError, ValueError) as exc:
            return {"problema": {"titulo": "Kit não aberto", "mensagem": f"{Path(caminho).name}: {exc}",
                                 "dica": "Confira se o arquivo é um .ggkit salvo pelo GG-TIC."}}
        leg = dict(k.get("legenda") or {})
        if "estilo" in leg:
            pedido = leg.pop("estilo")
            comparar = lambda x: {**{c: v for c, v in asdict(x).items() if c not in ("id", "nome", "descricao", "proprio")},
                                  "base": x.base or x.id}
            novo = estilos.de_dict({**pedido, "id": ""})
            igual = next((x for x in estilos.todos() if comparar(x) == comparar(novo)), None)
            if igual is None:
                igual = estilos.salvar_proprio({**asdict(novo), "nome": pedido.get("nome") or k["nome"]}, novo=True)
            leg["estilo_id"] = igual.id
        registro.info("Kit aberto: %s", caminho)
        return {"nome": k["nome"], "legenda": leg, "video": k.get("video") or {}, "estilos": self.estilos_listar()}

    # ------------------------------------------- plugins e atualizações (Fase M)
    def plugins_listar(self) -> list[dict]:
        return plugins.listar()

    def plugins_contribuicoes(self) -> dict:
        return plugins.contribuicoes()

    def plugins_ligar(self, ident: str, ativo: bool) -> list[dict]:
        plugins.ligar(str(ident), bool(ativo))
        return plugins.listar()

    def plugins_permitir_codigo(self, ident: str, permitir: bool) -> list[dict]:
        plugins.permitir_codigo(str(ident), bool(permitir))
        registro.info("Plugin %s: código %s", ident, "permitido" if permitir else "bloqueado")
        return plugins.listar()

    def plugins_remover(self, ident: str) -> list[dict]:
        plugins.remover(str(ident))
        return plugins.listar()

    def plugins_exemplo(self) -> list[dict]:
        plugins.criar_exemplo()
        return plugins.listar()

    def plugins_instalar(self) -> dict | None:
        if self._janela is None:
            return None
        r = self._janela.create_file_dialog(webview.FileDialog.OPEN, file_types=(
            filtro("Plugin do GG TIC", "*.ggplugin;*.zip"), TODOS))
        if not r:
            return None
        try:
            p = plugins.instalar(Path(r[0]))
        except Exception as exc:                              # noqa: BLE001
            return {"problema": {"titulo": "Não consegui instalar o plugin", "mensagem": str(exc), "dica": ""}}
        registro.info("Plugin instalado: %s %s", p["id"], p["versao"])
        return {"plugin": p, "plugins": plugins.listar()}

    def plugins_abrir_pasta(self) -> None:
        plugins.PASTA.mkdir(parents=True, exist_ok=True)
        if sys.platform == "win32":
            subprocess.Popen(["explorer", str(plugins.PASTA)])
        else:
            self._mostrar_no_explorador(plugins.PASTA / ".")

    def versao(self) -> str:
        return config.VERSAO

    def atualizacao_verificar(self, forcar: bool = False) -> dict:
        r = atualizacao.verificar(bool(forcar))
        if r.get("nova"):
            self._atu = r                      # o download usa SÓ o que veio do site (nunca um endereço da página)
        return r

    def atualizacao_baixar(self) -> dict:
        """"Atualizar agora": baixa o instalador em segundo plano. Avisos: atualizacao_progresso / atualizacao_pronta."""
        atu = getattr(self, "_atu", None)
        if not atu or not atu.get("instalavel"):
            return {"ok": False, "erro": "Esta versão não pode ser instalada por aqui; use o navegador."}
        if getattr(self, "_atu_baixando", False):
            return {"ok": True, "ja": True}
        self._atu_baixando, self._atu_cancelar, self._atu_arquivo = True, False, None

        def progresso(feito: int, total: int) -> None:
            self._enviar("atualizacao_progresso", feito=feito, total=total)

        def rodar() -> None:
            try:
                arq = atualizacao.baixar(atu["url"], atu.get("sha256", ""), atu["versao"], progresso,
                                         lambda: self._atu_cancelar)
                self._atu_arquivo = arq
                self._enviar("atualizacao_pronta", ok=True, versao=atu["versao"])
            except InterruptedError:
                self._enviar("atualizacao_pronta", ok=False, cancelado=True)
            except Exception as exc:                          # noqa: BLE001
                registro.warning("Atualização: download falhou: %s", exc)
                msg = str(exc) if isinstance(exc, ValueError) else "Não consegui baixar agora (internet?). Tente de novo mais tarde."
                self._enviar("atualizacao_pronta", ok=False, erro=msg)
            finally:
                self._atu_baixando = False
        threading.Thread(target=rodar, daemon=True).start()
        return {"ok": True}

    def atualizacao_cancelar(self) -> None:
        self._atu_cancelar = True

    def atualizacao_instalar(self) -> dict:
        """Instala o que foi baixado. No Windows o GG-TIC fecha logo depois (o instalador abre de novo no fim)."""
        arq = getattr(self, "_atu_arquivo", None)
        if not arq:
            return {"ok": False, "erro": "Baixe a atualização primeiro."}
        if self._ocupado or getattr(self, "_exp_ativo", False):
            return {"ok": False, "erro": "Espere terminar a legenda ou a exportação que está rodando e tente de novo."}
        r = atualizacao.instalar(arq)
        if r.get("fechar") and self._janela is not None:
            janela = self._janela
            threading.Timer(1.2, janela.destroy).start()     # dá tempo de a página mostrar "instalando…"
        return r

    def atualizacao_pular(self, versao: str) -> None:
        atualizacao.pular(versao)

    def registrar_pagina(self, nivel: str, texto: str) -> bool:
        """A página manda para o gg-tic.log o que deu errado nela (erros de JS, estilo que não aplicou)."""
        texto = str(texto)[:2000]
        (registro.warning if str(nivel) == "aviso" else registro.info)("[página] %s", texto)
        return True

    def sobre(self) -> dict:
        """Dados da janela "Sobre": versão, licença, links e a preferência de atualização."""
        return {"versao": config.VERSAO, "autor": config.AUTOR, "licenca": config.LICENCA,
                "site": config.SITE_URL, "codigo": config.CODIGO_URL, "doacao": config.DOACAO_URL,
                "atualizacao_auto": atualizacao.automatico(), "atualizacao_url": atualizacao.endereco()}

    def sobre_atualizacao_auto(self, ligado: bool) -> bool:
        atualizacao.definir_automatico(bool(ligado))
        return atualizacao.automatico()

    def abrir_documento(self, nome: str) -> bool:
        """Abre LICENSE, PRIVACIDADE.md ou TERCEIROS.md (que vão junto com o programa) no editor de texto."""
        permitidos = {"licenca": "LICENSE", "privacidade": "PRIVACIDADE.md", "terceiros": "TERCEIROS.md"}
        arq = permitidos.get(str(nome))
        if not arq:
            return False
        caminho = config.recurso(arq)
        if not caminho.exists():
            return False
        try:
            if os.name == "nt":
                os.startfile(str(caminho))                     # noqa: S606 (arquivo nosso, fixo)
            else:
                subprocess.Popen(["xdg-open", str(caminho)])  # noqa: S603,S607
            return True
        except OSError:
            return False

    def abrir_link(self, url: str) -> bool:
        """Abre um endereço https no navegador (o botão "Baixar" da atualização)."""
        import webbrowser
        if not str(url).lower().startswith("https://"):
            return False
        return webbrowser.open(str(url))

    # ------------------------------------------- inteligência artificial (Fase L)
    # Um trabalho de IA por vez, em segundo plano. Os avisos vão para a tela como
    # "edicao_ia" (ateliê de Vídeo) ou "traducao" (Legendas).
    def _marcar_recorte(self, caminho: Path, info: dict) -> None:
        if info.get("largura") and not info.get("imagem") and not info.get("so_audio"):
            r = ia.recorte_existente(caminho, info)
            if r:
                info["matte"], info["previa_alfa"] = str(r[0]), servidor_video.publicar(r[1])

    def ia_situacao(self) -> list[dict]:
        return ia.situacao()

    def ia_cancelar(self) -> None:
        self._ia_cancelar = True

    def _ia_trabalho(self, evento: str, tarefa: str, alvo, *args) -> bool:
        if getattr(self, "_ia_ocupado", False):
            return False
        self._ia_ocupado, self._ia_cancelar = True, False

        def rodar():
            inicio = time.monotonic()
            try:
                resultado = alvo(*args)
                self._enviar(evento, etapa="fim", tarefa=tarefa, ok=True, resultado=resultado,
                             segundos=round(time.monotonic() - inicio))
            except ia.Cancelado:
                self._enviar(evento, etapa="fim", tarefa=tarefa, ok=False, cancelado=True)
            except Exception as exc:                          # noqa: BLE001
                registro.exception("IA (%s) falhou", tarefa)
                self._enviar(evento, etapa="fim", tarefa=tarefa, ok=False, problema=erros.traduzir(exc).para_tela())
            finally:
                self._ia_ocupado = False
        threading.Thread(target=rodar, daemon=True).start()
        return True

    def _ia_progresso(self, evento: str, tarefa: str):
        ultimo = [0.0]

        def f(v: float) -> None:
            if v - ultimo[0] >= 0.01 or v >= 1:
                ultimo[0] = v
                self._enviar(evento, etapa="progresso", tarefa=tarefa, valor=round(v, 3))
        return f

    def ia_baixar(self, modelo: str, evento: str = "edicao_ia") -> bool:
        if modelo not in ia.MODELOS:
            return False
        return self._ia_trabalho(evento, f"baixar:{modelo}", lambda: (
            ia.baixar(modelo, self._ia_progresso(evento, f"baixar:{modelo}"), lambda: self._ia_cancelar), modelo)[1])

    def ia_remover_fundo(self, fid: str) -> bool:
        if fid not in self._fontes:
            return False
        caminho, info = self._fontes[fid]

        def trabalho():
            ffmpeg_utils.prioridade_baixa(True)
            alfa, previa = ia.remover_fundo(caminho, info, ia.PASTA_RECORTES, self._ia_progresso("edicao_ia", "fundo"),
                                            lambda: self._ia_cancelar or getattr(self, "_fechada", False))
            info["matte"], info["previa_alfa"] = str(alfa), servidor_video.publicar(previa)
            return {"fonte": fid, "url": info["previa_alfa"]}
        return self._ia_trabalho("edicao_ia", "fundo", trabalho)

    def ia_rostos(self, fid: str, ini: float, fim: float) -> bool:
        if fid not in self._fontes:
            return False
        caminho, _ = self._fontes[fid]
        return self._ia_trabalho("edicao_ia", "rostos", lambda: ia.rastrear_rostos(
            caminho, float(ini), float(fim), self._ia_progresso("edicao_ia", "rostos"), lambda: self._ia_cancelar))

    def ia_rastrear(self, fid: str, ini: float, fim: float, caixa: dict) -> bool:
        if fid not in self._fontes or not isinstance(caixa, dict):
            return False
        caminho, info = self._fontes[fid]
        return self._ia_trabalho("edicao_ia", "rastrear", lambda: ia.rastrear_objeto(
            caminho, info, float(ini), float(fim), caixa, self._ia_progresso("edicao_ia", "rastrear"), lambda: self._ia_cancelar))

    def ia_traduzir(self, textos: list, origem: str, destino: str) -> bool:
        if not isinstance(textos, list) or not ia.baixado("traducao"):
            return False
        return self._ia_trabalho("traducao", "traduzir", lambda: ia.traduzir(
            [str(t) for t in textos], str(origem)[:2], str(destino)[:2], self._ia_progresso("traducao", "traduzir"),
            lambda: self._ia_cancelar))

    def legendas_salvar_traducao(self, falas: list, idioma: str) -> dict | None:
        """Salva a tradução como um .srt a mais, ao lado do vídeo (ex.: video.en.srt)."""
        if not self._video or not isinstance(falas, list):
            return None
        import srt as srtlib
        from datetime import timedelta
        itens = [srtlib.Subtitle(index=i + 1, start=timedelta(seconds=float(f["inicio"])), end=timedelta(seconds=float(f["fim"])),
                                 content=estilos.limpar_marcas(str(f["texto"]))) for i, f in enumerate(falas) if str(f.get("texto", "")).strip()]
        destino = self._video.with_name(f"{self._video.stem}.{str(idioma)[:2]}.srt")
        destino.write_text(srtlib.compose(itens), encoding="utf-8")
        return {"nome": destino.name, "caminho": str(destino)}

    # ------------------------------------------- corretor ortográfico (Fase H)
    def ortografia_preparar(self, idioma: str = "pt") -> bool:
        """Carrega o dicionário em segundo plano (leva ~1 s na primeira vez)."""
        threading.Thread(target=ortografia.dicionario, args=(idioma,), daemon=True).start()
        return True

    def ortografia_conferir(self, textos: list, idioma: str = "pt", vocabulario_texto: str = "") -> list:
        if not isinstance(textos, list):
            return []
        try:
            return ortografia.conferir([str(t) for t in textos], idioma, vocabulario.termos(vocabulario_texto))
        except Exception as exc:                                  # noqa: BLE001
            registro.warning("Corretor ortográfico falhou: %s", exc)
            return [[] for _ in textos]

    def ortografia_adicionar(self, palavra: str) -> list:
        return ortografia.adicionar_pessoal(str(palavra))

    def ortografia_remover(self, palavra: str) -> list:
        return ortografia.remover_pessoal(str(palavra))

    def ortografia_pessoal(self) -> list:
        return ortografia.pessoal()

    # ------------------------------------------- recentes (menu)
    def recentes_listar(self) -> list[dict]:
        return self._com_miniaturas(recentes.listar())

    # ------------------------------------------- miniaturas dos projetos (capa ou um quadro do vídeo)
    @staticmethod
    def _miniatura_de(caminho) -> Path:
        chave = hashlib.sha1(os.path.normcase(str(caminho)).encode("utf-8")).hexdigest()[:16]
        return diagnostico.PASTA / "miniaturas" / f"{chave}.jpg"

    def _com_miniaturas(self, itens: list[dict]) -> list[dict]:
        for it in itens:
            if it.get("tipo") == "projeto":
                m = self._miniatura_de(it["caminho"])
                if m.is_file():
                    try:
                        it["miniatura"] = servidor_video.publicar(m)
                    except Exception:                       # noqa: BLE001
                        pass
        return itens

    def projeto_miniatura(self, caminho: str, imagem: str | None = None, capa: str | None = None) -> bool:
        """Guarda a miniatura do projeto para a lista de trabalhos: a capa escolhida (se houver) ou o quadro
        que a tela mandou (data URL em JPEG)."""
        destino = self._miniatura_de(caminho)
        try:
            destino.parent.mkdir(parents=True, exist_ok=True)
            if capa and Path(capa).is_file():
                ffmpeg_utils._rodar(["ffmpeg", "-y", "-v", "error", "-i", str(capa), "-vf", "scale=360:-2",
                                     "-frames:v", "1", "-q:v", "4", str(destino)])
                return True
            if imagem and imagem.startswith("data:image/jpeg;base64,"):
                dados = base64.b64decode(imagem.split(",", 1)[1])
                if len(dados) < 2_000_000:
                    blindagem.gravar_atomico(destino, dados)
                    return True
        except Exception as exc:                            # noqa: BLE001
            registro.info("Sem miniatura para %s: %s", caminho, exc)
        return False

    def biblioteca_listar(self) -> dict:
        """Tudo o que dá para reabrir: os recentes + os projetos .ggtic da pasta padrão que não estão nos recentes."""
        itens = recentes.listar()
        vistos = {os.path.normcase(i["caminho"]) for i in itens}
        pasta = Path(self._prefs_autosalvar()["pasta"])
        da_pasta = []
        try:
            arquivos = sorted((c for c in pasta.glob(f"*{projeto.EXTENSAO}") if c.is_file()),
                              key=lambda c: c.stat().st_mtime, reverse=True)[:500]
        except OSError:
            arquivos = []
        for c in arquivos:
            if os.path.normcase(str(c)) in vistos:
                continue
            da_pasta.append({"tipo": "projeto", "caminho": str(c), "nome": c.name, "pasta": str(c.parent), "da_pasta": True,
                             "quando": time.strftime("%Y-%m-%d %H:%M", time.localtime(c.stat().st_mtime))})
        return {"itens": self._com_miniaturas(itens + da_pasta), "pasta_projetos": str(pasta)}

    def recentes_mostrar(self, caminho: str) -> None:
        c = Path(str(caminho))
        if c.exists():
            self._mostrar_no_explorador(c)

    def recentes_remover(self, caminho: str) -> list[dict]:
        recentes.remover(str(caminho))
        return recentes.listar()

    def recentes_abrir(self, tipo: str, caminho: str) -> dict | None:
        """Abre um item da lista de recentes. A tela decide o ateliê pelo "tipo" devolvido."""
        if self._ocupado:
            return {"problema": {"titulo": "Há um trabalho em andamento", "mensagem": "Espere terminar ou cancele.", "dica": ""}}
        c = Path(str(caminho))
        if not c.is_file():
            recentes.remover(str(caminho))
            return {"problema": {"titulo": "Arquivo não encontrado", "mensagem": f"{c.name} não está mais em {c.parent}.",
                                 "dica": "Ele saiu da lista de recentes."}}
        if tipo == "projeto":
            return {"tipo": tipo, **self._abrir_projeto_em(c)}
        if tipo == "video":
            return {"tipo": tipo, "fonte": self._abrir_video_edicao(c)}
        if tipo == "legendas":
            recentes.adicionar("legendas", c)
            return {"tipo": tipo, "video": self._carregar_video(c)}
        return None

    # ------------------------------------------- rascunho do ateliê de Legendas
    def legendas_rascunho(self, dados: dict) -> bool:
        """A revisão manda as falas de tempos em tempos (silencioso)."""
        if not self._video or not isinstance(dados, dict):
            return False
        return rascunho_legendas.salvar(self._video, dados.get("falas"), dados.get("deslocamento", 0), dados.get("ui"))

    def legendas_rascunho_info(self) -> dict | None:
        return rascunho_legendas.info()

    def legendas_rascunho_descartar(self) -> None:
        rascunho_legendas.descartar()

    def legendas_recuperar(self) -> dict | None:
        if self._ocupado:
            return None
        dados = rascunho_legendas.ler()
        if not dados:
            return {"problema": {"titulo": "Nada para recuperar", "mensagem": "O rascunho não foi encontrado.", "dica": ""}}
        video = Path(str(dados.get("video", "")))
        if not video.is_file() and self._janela is not None:
            ok = self._janela.create_confirmation_dialog(
                "Vídeo não encontrado", f"{video.name} não está mais em {video.parent}.\n\nQuer procurar onde ele está agora?")
            if ok:
                r = self._janela.create_file_dialog(webview.FileDialog.OPEN, file_types=(
                    filtro("Arquivos de vídeo", config.EXTENSOES_VIDEO), TODOS))
                video = Path(r[0]) if r else video
        if not video.is_file():
            return {"problema": {"titulo": "Vídeo não encontrado", "mensagem": f"Sem o vídeo {video.name} não dá para continuar.",
                                 "dica": "As falas continuam guardadas: tente de novo quando o vídeo estiver no lugar."}}
        return {"video": self._carregar_video(video), "falas": dados["falas"],
                "deslocamento": dados.get("deslocamento", 0), "ui": dados.get("ui") or {}, "salvo_em": dados.get("salvo_em")}

    # ------------------------------------------- desempenho
    def desempenho_ler(self) -> dict:
        return recursos.ler_desempenho()

    def desempenho_salvar(self, novo: dict) -> dict:
        d = recursos.gravar_desempenho(novo if isinstance(novo, dict) else {})
        self._monitor.intervalo = 5.0 if d["efetivo"] == "leve" else 2.5
        if d["indicador"]:
            self._monitor.iniciar()
        else:
            self._monitor.parar()
        # proxy ligado agora: faz para as fontes pesadas que já estão abertas
        for fid, (c, info) in list(self._fontes.items()):
            if fid not in self._proxies and recursos.precisa_proxy(info, d):
                self._pedir_proxy(fid, c, info)
        return d

    # ------------------------------------------- atalhos do ateliê de Vídeo
    def atalhos_carregar(self) -> dict:
        return modelos._ler_prefs().get("atalhos_video") or {}

    def atalhos_salvar(self, mapa: dict) -> bool:
        if not isinstance(mapa, dict):
            return False
        limpo = {str(k)[:40]: str(v)[:40] for k, v in list(mapa.items())[:80]}
        prefs = modelos._ler_prefs()
        prefs["atalhos_video"] = limpo
        modelos._gravar_prefs(prefs)
        return True

    def edicao_quadro(self, projeto: dict, tempo: float) -> dict:
        """Prévia exata: o quadro da agulha feito pelo FFmpeg, igual ao arquivo final."""
        try:
            arquivo = edicao.quadro_exato(projeto, dict(self._fontes), float(tempo),
                                          Path(tempfile.gettempdir()) / "gg-tic" / "quadros")
            return {"url": servidor_video.publicar(arquivo)}
        except Exception as exc:                                  # noqa: BLE001
            registro.exception("Falha na prévia exata")
            return {"problema": erros.traduzir(exc).para_tela()}

    def edicao_destino(self) -> str | None:
        if self._janela is None:
            return None
        principal = getattr(self, "_edicao_principal", None)
        resultado = self._janela.create_file_dialog(webview.FileDialog.FOLDER,
                                                    directory=str(principal.parent) if principal else "")
        return str(resultado[0]) if resultado else None

    def edicao_legendar(self, caminho: str) -> dict | None:
        """"Legendar este vídeo": leva o vídeo exportado para o ateliê de Legendas."""
        p = Path(caminho)
        if self._ocupado or not p.is_file():
            return None
        return self._carregar_video(p)

    # ------------------------------------------------- vocabulário
    def vocabulario_carregar(self) -> dict:
        dados = vocabulario.carregar()
        dados["listas"] = {**dados["listas"], **plugins.contribuicoes()["vocabularios"]}   # 🔌 = de um plugin
        return dados

    def vocabulario_salvar_lista(self, nome: str, texto_lista: str) -> dict:
        return vocabulario.salvar_lista(nome, texto_lista)

    def vocabulario_remover_lista(self, nome: str) -> dict:
        return vocabulario.remover_lista(nome)

    def _limite(self) -> int:
        return texto.limite_por_formato(self._info.get("largura"), self._info.get("altura"))

    # ================================================ gerenciador de modelos
    def modelos_listar(self) -> dict:
        return {"modelos": modelos.listar(), "na_tela": self._modelos_na_tela(),
                "memoria_gb": round(modelos.memoria_total_gb(), 1), "baixando": self._download.modelo if self._download else None}

    def modelos_baixar(self, modelo: str) -> bool:
        if self._download or modelo not in modelos.IDS:
            return False

        def progresso(f: float, bytes_: int) -> None:
            self._enviar("modelo", id=modelo, estado="progresso", valor=f, mb=round(bytes_ / 1024 ** 2))

        def terminou(estado: str, msg: str) -> None:
            self._download = None
            self._enviar("modelo", id=modelo, estado=estado, mensagem=msg)
            if estado == "pronto":
                self._log(f"Modelo {modelo} baixado.")

        self._download = modelos.Download(modelo, progresso, terminou)
        self._download.iniciar()
        return True

    def modelos_cancelar(self) -> None:
        if self._download:
            self._download.cancelar()

    def modelos_remover(self, modelo: str) -> dict:
        if self._ocupado:
            return {"ok": False, "mensagem": "Espere a tarefa atual terminar para remover modelos."}
        try:
            trabalhador.obter().encerrar()        # solta o modelo da memória antes de apagar
            modelos.remover(modelo)
            return {"ok": True}
        except Exception as exc:
            registro.exception("Falha ao remover modelo")
            return {"ok": False, "mensagem": f"Não consegui remover: {exc}"}

    def modelos_padrao(self, modelo: str) -> None:
        modelos.definir_padrao(modelo)

    # ===================================================== processamento em lote
    def escolher_videos(self) -> list[dict]:
        """Escolher VÁRIOS vídeos (ou áudios) de uma vez (para o lote)."""
        if self._ocupado or self._janela is None:
            return []
        tipos = (filtro("Vídeos e áudios", config.EXTENSOES_VIDEO + " " + config.EXTENSOES_AUDIO), TODOS)
        resultado = self._janela.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True, file_types=tipos)
        return self.lote_de_caminhos(resultado or [])

    def lote_de_caminhos(self, caminhos: list[str]) -> list[dict]:
        """Descreve vídeos para a fila do lote (da janela de arquivos ou arrastados)."""
        if self._ocupado:
            return []
        itens = []
        for caminho in caminhos or []:
            p = Path(caminho)
            info = ffmpeg_utils.obter_info(p)
            problema = None
            try:
                pipeline.verificar_video(info)
            except erros.ProblemaConhecido as prob:
                problema = prob.para_tela()
            itens.append({"nome": p.name, "caminho": str(p), "info": info, "problema": problema})
        registro.info("Lote: %d vídeos escolhidos", len(itens))
        return itens

    def processar_lote(self, dados: dict) -> bool:
        if self._ocupado or not dados.get("videos"):
            return False
        self._iniciar_thread(self._trabalho_lote, dados)
        return True

    def abrir_pasta_de(self, caminho: str) -> None:
        self._mostrar_no_explorador(Path(caminho))

    def _trabalho_lote(self, dados: dict) -> None:
        videos = [Path(v) for v in dados["videos"]]
        blindagem.conferir_ffmpeg()                         # sem FFmpeg nenhum item anda: avisa uma vez só
        if dados.get("destino"):
            blindagem.conferir_pasta_gravavel(dados["destino"])
        lista_vocabulario = self._vocabulario(dados)
        idioma = dados.get("idioma", config.IDIOMA_PADRAO)
        queimar = dados.get("saida", config.SAIDA_SRT) != config.SAIDA_SRT
        def duracao_de(v: Path) -> float:
            try:
                return max(1.0, ffmpeg_utils.obter_info(v)["duracao"])
            except Exception:                              # noqa: BLE001 — sumiu/ilegível: o item avisa na vez dele
                return 1.0
        duracoes = [duracao_de(v) for v in videos]
        total = sum(duracoes)
        feito = 0.0
        relogio = pipeline.Relogio()
        prontos = erros_lote = 0
        cancelado = False
        registro.info("Lote iniciado: %d vídeos, %.0f s de áudio", len(videos), total)
        pular_prontos = bool(dados.get("pular_existentes"))
        traduzir_para = str(dados.get("traduzir_para") or "")[:2]
        if traduzir_para and not ia.baixado("traducao"):
            traduzir_para = ""
        relatorio = []                                   # uma linha por vídeo (vira o .csv no fim)

        for i, video in enumerate(videos):
            if self._cancelar:
                cancelado = True
                for j in range(i, len(videos)):
                    self._enviar("lote_item", i=j, estado="pulado", mensagem="Não processado (lote cancelado).")
                break
            self._video = video
            pasta_saida = Path(dados["destino"]) if dados.get("destino") else video.parent
            if pular_prontos and (pasta_saida / f"{video.stem}.srt").exists():
                self._enviar("lote_item", i=i, estado="pulado", mensagem=f"Já tinha {video.stem}.srt (pulado).", valor=1)
                relatorio.append((video.name, "pulado", "já tinha legenda", "", ""))
                feito += duracoes[i]
                continue
            inicio_item = time.monotonic()
            self._enviar("lote_item", i=i, estado="processando", mensagem="Começando…", valor=0)
            # cada vídeo: transcrição (até 80% do vídeo, ou 100% se não queimar) + finalização
            peso_tr = 0.8 if queimar else 1.0

            def progresso_item(f: float, status: str, etapa: str) -> None:
                if status.startswith("Transcrição concluída"):
                    status = "Transcrição concluída; salvando…"
                frac = f * peso_tr if etapa == "tr" else peso_tr + f * (1 - peso_tr)
                geral = (feito + duracoes[i] * frac) / total
                self._enviar("lote_item", i=i, estado="processando", mensagem=status, valor=frac)
                self._progresso(geral, f"Vídeo {i + 1} de {len(videos)} · {status.split(' · ')[0]}"
                                       f"{relogio.restante(geral)}")

            try:
                blindagem.conferir_entrada(video)              # sumiu da pasta desde que entrou na fila?
                blindagem.conferir_pasta_gravavel(pasta_saida)
                segmentos = []
                pipeline.transcrever(
                    pipeline.Opcoes(video=video, modelo=dados.get("modelo", modelos.modelo_padrao()),
                                    idioma=None if idioma == "auto" else idioma,
                                    vocabulario=lista_vocabulario),
                    lambda m: None, lambda f, s: progresso_item(f, s, "tr"),
                    lambda: self._cancelar, segmentos.append)
                falas = [{"inicio": s.start.total_seconds(), "fim": s.end.total_seconds(),
                          "texto": s.content, "palavras": s.palavras} for s in segmentos]
                salvos = pipeline.finalizar(
                    video, falas, dados.get("saida", config.SAIDA_SRT), dados.get("estilo", estilos.ESTILO_PADRAO),
                    lambda m: None, lambda f, s: progresso_item(f, s, "fi"), lambda: self._cancelar,
                    posicao=dados.get("posicao"), arquivos=dados.get("arquivos", ["srt"]),
                    karaoke=dados.get("karaoke"), destino=dados.get("destino") or None,
                    animacao=dados.get("animacao") or "nenhuma")
                if traduzir_para and falas:
                    progresso_item(0.99, "Traduzindo…", "fi")
                    try:
                        textos = ia.traduzir([estilos.limpar_marcas(f["texto"]) for f in falas],
                                             idioma if idioma != "auto" else "pt", traduzir_para,
                                             lambda f: None, lambda: self._cancelar)
                        import srt as srtlib
                        from datetime import timedelta
                        alvo = pasta_saida / f"{video.stem}.{traduzir_para}.srt"
                        alvo.write_text(srtlib.compose([srtlib.Subtitle(index=k + 1, start=timedelta(seconds=f["inicio"]),
                                                                        end=timedelta(seconds=f["fim"]), content=t)
                                                        for k, (f, t) in enumerate(zip(falas, textos))]), encoding="utf-8")
                        salvos.append(alvo)
                    except ia.Cancelado:
                        raise pipeline.Cancelado()
                    except Exception as exc:                  # noqa: BLE001
                        registro.warning("Lote: tradução falhou em %s: %s", video.name, exc)
                prontos += 1
                plugins.chamar("ao_finalizar_legenda", str(video), [str(p) for p in salvos])
                relatorio.append((video.name, "pronto", f"{len(falas)} falas", " | ".join(p.name for p in salvos),
                                  f"{time.monotonic() - inicio_item:.0f}"))
                self._enviar("lote_item", i=i, estado="pronto", valor=1,
                             mensagem=f"{len(falas)} falas · " + " · ".join(p.name for p in salvos),
                             pasta=str(salvos[-1]) if salvos else str(video))
                self._log(f"Lote: {video.name} pronto.")
            except pipeline.Cancelado:
                cancelado = True
                self._enviar("lote_item", i=i, estado="cancelado", mensagem="Cancelado.")
                for j in range(i + 1, len(videos)):
                    self._enviar("lote_item", i=j, estado="pulado", mensagem="Não processado (lote cancelado).")
                break
            except Exception as exc:
                if not isinstance(exc, erros.ProblemaConhecido):
                    registro.exception("Lote: erro em %s", video)
                prob = erros.traduzir(exc)
                erros_lote += 1
                relatorio.append((video.name, "erro", prob.titulo, prob.mensagem, ""))
                self._enviar("lote_item", i=i, estado="erro", mensagem=f"{prob.titulo}. {prob.dica or prob.mensagem}")
                self._log(f"Lote: {video.name} — {prob.titulo}. {prob.mensagem}")
            feito += duracoes[i]

        registro.info("Lote terminou: %d prontos, %d com erro, cancelado=%s", prontos, erros_lote, cancelado)
        caminho_rel = None
        if relatorio:                                    # relatório do lote (abre no Excel)
            import csv
            pasta_rel = Path(dados["destino"]) if dados.get("destino") else videos[0].parent
            caminho_rel = pasta_rel / time.strftime("relatório do lote %Y-%m-%d %H-%M.csv")
            try:
                with open(caminho_rel, "w", newline="", encoding="utf-8-sig") as f:
                    w = csv.writer(f, delimiter=";")
                    w.writerow(["vídeo", "situação", "detalhe", "arquivos", "segundos"])
                    w.writerows(relatorio)
            except OSError:
                caminho_rel = None
        desligar = (dados.get("ao_terminar") == "desligar" and not cancelado
                    and (sys.platform == "win32" or shutil.which("shutdown") is not None))
        self._enviar("fim_lote", prontos=prontos, erros=erros_lote, total=len(videos), cancelado=cancelado,
                     relatorio=str(caminho_rel) if caminho_rel else None, desligando=desligar)
        self._avisar_windows()
        if desligar:                                     # 2 minutos para você desistir (botão na tela)
            if sys.platform == "win32":
                subprocess.run(["shutdown", "/s", "/t", "120", "/c", "GG-TIC: o lote terminou. O computador vai desligar."],
                               creationflags=ffmpeg_utils._SEM_JANELA)
            else:                                        # Linux: o systemd agenda; a sessão ativa tem permissão
                r = subprocess.run(["shutdown", "-h", "+2", "GG-TIC: o lote terminou. O computador vai desligar."],
                                   capture_output=True, text=True)
                if r.returncode != 0:
                    registro.warning("Não consegui agendar o desligamento: %s", r.stderr.strip())

    def cancelar_desligamento(self) -> None:
        if sys.platform == "win32":
            subprocess.run(["shutdown", "/a"], creationflags=ffmpeg_utils._SEM_JANELA)
        elif shutil.which("shutdown"):
            subprocess.run(["shutdown", "-c"], capture_output=True)

    def escolher_destino(self) -> str | None:
        """Abre a janela 'Escolher pasta' do Windows (para salvar em outro lugar)."""
        if self._janela is None:
            return None
        inicio = str(self._video.parent) if self._video else ""
        resultado = self._janela.create_file_dialog(webview.FileDialog.FOLDER, directory=inicio)
        return str(resultado[0]) if resultado else None

    def quebrar(self, txt: str) -> dict:
        """Organiza as linhas de uma fala."""
        return {"texto": texto.quebrar_linhas(txt, self._limite()), "longa": texto.longa_demais(txt, self._limite())}

    def ajustar(self, txt: str, palavras: list, inicio: float, fim: float) -> dict:
        """Quando você termina de editar uma fala: organiza as linhas e realinha
        os tempos de cada palavra ao texto novo (para o karaokê)."""
        organizado = texto.quebrar_linhas(txt, self._limite())
        return {
            "texto": organizado,
            "longa": texto.longa_demais(txt, self._limite()),
            "palavras": [list(p) for p in texto.alinhar_palavras(organizado, palavras, inicio, fim)],
        }

    def dividir_longa(self, txt: str, inicio: float, fim: float, palavras: list | None = None) -> list[dict]:
        """Divide uma fala longa em legendas que cabem em 2 linhas.

        Usa o mesmo planejador da transcrição (texto.segmentar), com os tempos
        reais de cada palavra quando existem (senão, estimados pelo tamanho).
        """
        if len(txt.split()) < 2 or fim <= inicio:
            return [{"inicio": inicio, "fim": fim, "texto": txt, "palavras": palavras or []}]
        pals = texto.alinhar_palavras(txt, palavras or [], inicio, fim)
        pedacos = texto.segmentar(pals, self._limite(), duracao_max=max(6.0, fim - inicio + 1), pausa_forte=99)
        return [{"inicio": round(a, 3), "fim": round(b, 3), "texto": texto.quebrar_linhas(c, self._limite()),
                 "palavras": [list(x) for x in ps]} for a, b, c, ps in pedacos]

    def abrir_diagnostico(self) -> None:
        """Mostra o arquivo gg-tic.log no Explorador (para enviar a quem for ajudar)."""
        self._mostrar_no_explorador(diagnostico.ARQUIVO if diagnostico.ARQUIVO.exists() else diagnostico.PASTA)

    def _mostrar_no_explorador(self, alvo: Path) -> None:
        try:
            if sys.platform == "win32":
                subprocess.Popen(["explorer", "/select,", str(alvo)])
            elif sys.platform == "darwin":
                subprocess.Popen(["open", "-R", str(alvo)])
            else:
                subprocess.Popen(["xdg-open", str(Path(alvo).parent)])
        except Exception as exc:
            self._log(f"Não consegui abrir a pasta: {exc}")

    def abrir_pasta(self) -> None:
        """Abre a pasta do vídeo no Explorador, já com o último arquivo salvo selecionado."""
        alvo = (self._ultimos_salvos or [self._video])[-1] if (self._ultimos_salvos or self._video) else None
        if alvo:
            self._mostrar_no_explorador(alvo)

    def criar_previa(self) -> bool:
        """O player não conseguiu abrir o original: fazemos uma cópia leve que ele toca."""
        if not self._video or self._fazendo_previa:
            return False
        self._fazendo_previa = True
        threading.Thread(target=self._trabalho_previa, args=(self._video, self._info), daemon=True).start()
        return True

    def transcrever(self, escolhas: dict) -> bool:
        """Etapa 1: começa a transcrição numa thread separada (a janela não trava)."""
        if self._ocupado:
            return False
        if not self._video or not self._video.exists():
            self._log("Escolha um vídeo válido primeiro.")
            return False
        idioma = escolhas.get("idioma", config.IDIOMA_PADRAO)
        opcoes = pipeline.Opcoes(
            video=self._video,
            modelo=escolhas.get("modelo", config.MODELO_PADRAO),
            idioma=None if idioma == "auto" else idioma,
            vocabulario=self._vocabulario(escolhas),
        )
        self._iniciar_thread(self._trabalho_transcrever, opcoes)
        return True

    @staticmethod
    def _vocabulario(escolhas: dict) -> list[str]:
        """O texto da caixa de vocabulário → lista de termos (e lembra para a próxima vez)."""
        bruto = str(escolhas.get("vocabulario") or "")
        vocabulario.guardar_atual(bruto)
        return vocabulario.termos(bruto)

    def finalizar(self, dados: dict) -> bool:
        """Etapa 2: recebe as falas JÁ CORRIGIDAS da página e salva / queima."""
        if self._ocupado or not self._video:
            return False
        self._iniciar_thread(
            self._trabalho_finalizar,
            dados.get("falas", []),
            dados.get("saida", config.SAIDA_SRT),
            dados.get("estilo", estilos.ESTILO_PADRAO),
            dados.get("posicao"),
            dados.get("arquivos", ["srt"]),
            dados.get("karaoke"),
            dados.get("destino"),
            dados.get("animacao") or "nenhuma",
        )
        return True

    def cancelar(self) -> None:
        if self._ocupado:
            self._cancelar = True
            self._log("Cancelamento pedido… aguardando uma pausa segura.")

    # ================================================== o trabalho em si
    def _iniciar_thread(self, alvo, *args) -> None:
        self._ocupado = True
        self._cancelar = False
        threading.Thread(target=self._proteger, args=(alvo, *args), daemon=True).start()

    def _trabalho_transcrever(self, opcoes: pipeline.Opcoes) -> None:
        blindagem.conferir_tarefa([opcoes.video])          # vídeo ainda lá? FFmpeg ok? (avisa em 1 s, não em 20 min)
        def ao_segmento(leg) -> None:
            self._enviar("segmento", i=leg.index,
                         inicio=leg.start.total_seconds(), fim=leg.end.total_seconds(),
                         texto=leg.content,
                         palavras=[list(p) for p in leg.palavras])
        pipeline.transcrever(opcoes, self._log, self._progresso,
                             lambda: self._cancelar, ao_segmento)
        self._enviar("transcrito", status="Transcrição concluída. Revise o texto e finalize.")
        self._avisar_windows()

    def _trabalho_finalizar(self, falas: list, saida: str, estilo: str, posicao, arquivos, karaoke, destino,
                            animacao: str = "nenhuma") -> None:
        pasta = Path(destino) if destino else self._video.parent
        queimar = saida != config.SAIDA_SRT and bool(self._info.get("largura"))
        blindagem.conferir_tarefa([self._video], pasta, espaco_bytes=blindagem.tamanho(self._video) if queimar else 0,
                                  ffmpeg=queimar)
        salvos = pipeline.finalizar(
            self._video, falas, saida, estilo,
            self._log, self._progresso, lambda: self._cancelar,
            posicao=float(posicao) if posicao is not None else None,
            arquivos=arquivos,
            karaoke=karaoke if karaoke and karaoke.get("modo") else None,
            destino=destino or None,
            animacao=animacao if animacao in estilos.ANIMACOES else "nenhuma",
        )
        self._ultimos_salvos = salvos
        plugins.chamar("ao_finalizar_legenda", str(self._video), [str(p) for p in salvos])
        rascunho_legendas.concluir()             # terminou: não precisa mais oferecer "continuar a revisão"
        self._enviar("fim", status="Concluído.", erro=False, queimou=saida != config.SAIDA_SRT and bool(self._info.get("largura")),
                     arquivos=[p.name for p in salvos])
        self._avisar_windows()

    def _trabalho_previa(self, video: Path, info: dict, evento: str = "previa", fonte: str | None = None) -> None:
        try:
            # Guardada na pasta temporária do Windows; reaproveitada se você abrir o mesmo vídeo de novo
            marca = hashlib.sha1(f"{video}|{video.stat().st_size}|{video.stat().st_mtime}".encode()).hexdigest()[:16]
            pasta = Path(tempfile.gettempdir()) / "gg-tic"
            pasta.mkdir(exist_ok=True)
            destino = pasta / f"previa_{marca}.mp4"
            if not destino.exists():
                self._log("O player não abre este formato; criando uma cópia leve só para a prévia…")
                placa = hardware.obter(timeout=0.1)
                codec = (placa.args if placa.tem_gpu else None)
                parcial = destino.with_suffix(".parcial.mp4")
                try:
                    ffmpeg_utils.criar_copia_previa(
                        video, parcial, info.get("duracao", 0), codec,
                        ao_progresso=lambda f: self._enviar(evento, fonte=fonte, estado="progresso", valor=f))
                except subprocess.CalledProcessError:
                    if not codec:
                        raise
                    ffmpeg_utils.criar_copia_previa(       # a placa falhou: tenta no processador
                        video, parcial, info.get("duracao", 0), None,
                        ao_progresso=lambda f: self._enviar(evento, fonte=fonte, estado="progresso", valor=f))
                parcial.replace(destino)
            self._enviar(evento, fonte=fonte, estado="pronta", url=servidor_video.publicar(destino))
        except Exception as exc:
            self._log(f"Não foi possível criar a prévia: {exc}")
            self._enviar(evento, fonte=fonte, estado="erro")
        finally:
            self._fazendo_previa = False

    def _proteger(self, alvo, *args) -> None:
        """Roda o trabalho e transforma qualquer problema numa mensagem clara para a tela.
        O erro técnico completo vai para o registro de diagnóstico (gg-tic.log)."""
        try:
            alvo(*args)
        except pipeline.Cancelado:
            registro.info("Cancelado pelo usuário")
            self._log("Processo cancelado.")
            self._enviar("fim", status="Cancelado.", erro=False, cancelado=True)
        except Exception as exc:
            if isinstance(exc, erros.ProblemaConhecido):
                registro.warning("Problema: %s — %s", exc.titulo, exc.mensagem)
            else:
                registro.exception("Erro durante %s", getattr(alvo, "__name__", "tarefa"))
            problema = erros.traduzir(exc)
            self._log(f"Erro: {problema.titulo}. {problema.mensagem}")
            if problema.dica:
                self._log(f"Dica: {problema.dica}")
            self._enviar("fim", status=problema.titulo, erro=True, **problema.para_tela())
            self._avisar_windows()
        finally:
            self._ocupado = False
