"""A janela (CustomTkinter). Só cuida de botões, textos e barra de progresso.

A aparência (cores, fontes) fica em tema.py.
"""

import subprocess
import threading
from pathlib import Path
from tkinter import filedialog, messagebox

import customtkinter as ctk

from . import config, estilos, ffmpeg_utils, pipeline
from . import tema as T

ctk.set_appearance_mode("dark")


class GeradorLegendasApp(ctk.CTk):
    def __init__(self) -> None:
        super().__init__(fg_color=T.FUNDO)

        self.title(config.NOME_PROGRAMA)
        self._centralizar(780, 640)
        self.minsize(680, 560)

        self.video_path: Path | None = None
        self.processando = False
        self._cancelar = False

        self._construir_ui()

        if not ffmpeg_utils.verificar_ffmpeg():
            self._log("Atenção: ffmpeg/ffprobe não encontrados no PATH. "
                      "Instale o FFmpeg antes de gerar legendas.")
        else:
            self._log("Pronto. Escolha um vídeo para começar.")

    # --------------------------------------------------------------- fontes
    @staticmethod
    def _f(familia: str, tamanho: int, peso: str = "normal", italico: bool = False) -> ctk.CTkFont:
        return ctk.CTkFont(family=familia, size=tamanho, weight=peso,
                           slant="italic" if italico else "roman")

    def _centralizar(self, largura: int, altura: int) -> None:
        x = (self.winfo_screenwidth() - largura) // 2
        y = (self.winfo_screenheight() - altura) // 3
        self.geometry(f"{largura}x{altura}+{x}+{y}")

    # ------------------------------------------------------------------- UI
    def _construir_ui(self) -> None:
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(5, weight=1)
        margem = 36

        # Cabeçalho: título serifado + epígrafe em itálico + filete dourado
        cab = ctk.CTkFrame(self, fg_color="transparent")
        cab.grid(row=0, column=0, padx=margem, pady=(30, 0), sticky="ew")
        ctk.CTkLabel(cab, text=T.TITULO, text_color=T.TEXTO,
                     font=self._f(T.SERIFADA, 28)).pack(anchor="w")
        ctk.CTkLabel(cab, text=T.EPIGRAFE, text_color=T.TEXTO_SUAVE,
                     font=self._f(T.SERIFADA, 14, italico=True)).pack(anchor="w", pady=(2, 14))
        ctk.CTkFrame(cab, height=1, width=64, fg_color=T.OURO).pack(anchor="w")

        # Cartão 1: o vídeo
        c1 = self._cartao(row=1, margem=margem, pady=(26, 10))
        c1.grid_columnconfigure(1, weight=1)
        self._rotulo(c1, "VÍDEO").grid(row=0, column=0, columnspan=2,
                                      padx=20, pady=(16, 6), sticky="w")
        self.btn_escolher = ctk.CTkButton(
            c1, text="Escolher arquivo…", command=self._selecionar_video,
            width=150, height=34, corner_radius=6,
            fg_color="transparent", border_width=1, border_color=T.OURO_ESCURO,
            text_color=T.OURO, hover_color=T.CARTAO_ALTO,
            font=self._f(T.SEM_SERIFA, 13),
        )
        self.btn_escolher.grid(row=1, column=0, padx=(20, 14), pady=(0, 18))
        self.lbl_arquivo = ctk.CTkLabel(
            c1, text="Nenhum arquivo escolhido", anchor="w",
            text_color=T.TEXTO_APAGADO, font=self._f(T.SERIFADA, 14, italico=True),
        )
        self.lbl_arquivo.grid(row=1, column=1, padx=(0, 20), pady=(0, 18), sticky="ew")

        # Cartão 2: as escolhas
        c2 = self._cartao(row=2, margem=margem, pady=10)
        c2.grid_columnconfigure((0, 1, 2), weight=1, uniform="col")
        self.menu_modelo = self._menu(c2, 0, "MODELO", config.MODELOS, config.MODELO_PADRAO)
        self.menu_idioma = self._menu(c2, 1, "IDIOMA DA FALA", config.IDIOMAS, config.IDIOMA_PADRAO)
        self.menu_saida = self._menu(c2, 2, "SAÍDA", list(config.NOMES_SAIDA.values()),
                                     config.NOMES_SAIDA[config.SAIDA_SRT])

        # Progresso + ações
        acao = ctk.CTkFrame(self, fg_color="transparent")
        acao.grid(row=3, column=0, padx=margem, pady=(18, 6), sticky="ew")
        acao.grid_columnconfigure(0, weight=1)

        self.lbl_status = ctk.CTkLabel(acao, text="Aguardando.", anchor="w",
                                       text_color=T.TEXTO_SUAVE,
                                       font=self._f(T.SERIFADA, 13, italico=True))
        self.lbl_status.grid(row=0, column=0, columnspan=2, sticky="ew", pady=(0, 6))

        self.barra_progresso = ctk.CTkProgressBar(
            acao, height=3, corner_radius=2,
            fg_color=T.BORDA, progress_color=T.OURO,
        )
        self.barra_progresso.set(0)
        self.barra_progresso.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(0, 18))

        self.btn_iniciar = ctk.CTkButton(
            acao, text="Gerar legenda", command=self._iniciar_processamento,
            height=42, corner_radius=6,
            fg_color=T.OURO, hover_color=T.OURO_CLARO, text_color=T.FUNDO,
            text_color_disabled=T.TEXTO_APAGADO,
            font=self._f(T.SERIFADA, 15, "bold"),
        )
        self.btn_iniciar.grid(row=2, column=0, sticky="ew", padx=(0, 10))

        self.btn_cancelar = ctk.CTkButton(
            acao, text="Cancelar", command=self._solicitar_cancelamento,
            width=120, height=42, corner_radius=6,
            fg_color="transparent", border_width=1, border_color=T.VINHO,
            text_color=T.VINHO_CLARO, hover_color="#2A1A1B",
            text_color_disabled=T.TEXTO_APAGADO,
            font=self._f(T.SEM_SERIFA, 13), state="disabled",
        )
        self.btn_cancelar.grid(row=2, column=1)

        # Registro (o log), com cara de caderno de anotações
        self._rotulo(self, "REGISTRO", fundo=T.FUNDO).grid(
            row=4, column=0, padx=margem, pady=(24, 6), sticky="w")
        self.txt_log = ctk.CTkTextbox(
            self, state="disabled", wrap="word",
            fg_color=T.CARTAO, text_color=T.TEXTO_SUAVE,
            border_width=1, border_color=T.BORDA, corner_radius=10,
            scrollbar_button_color=T.BORDA, scrollbar_button_hover_color=T.OURO_ESCURO,
            font=self._f(T.SERIFADA, 13),
        )
        self.txt_log.grid(row=5, column=0, padx=margem, pady=(0, 30), sticky="nsew")
        self.txt_log._textbox.configure(padx=14, pady=10, spacing1=2, spacing3=4)

    # ------------------------------------------------------- peças da UI
    def _cartao(self, row: int, margem: int, pady) -> ctk.CTkFrame:
        c = ctk.CTkFrame(self, fg_color=T.CARTAO, corner_radius=10,
                         border_width=1, border_color=T.BORDA)
        c.grid(row=row, column=0, padx=margem, pady=pady, sticky="ew")
        return c

    def _rotulo(self, pai, texto: str, fundo: str | None = None) -> ctk.CTkLabel:
        # Rótulos pequenos, espaçados, em dourado: como títulos de capítulo
        return ctk.CTkLabel(pai, text=texto,
                            text_color=T.OURO_ESCURO if fundo else T.OURO,
                            font=self._f(T.SEM_SERIFA, 11, "bold"))

    def _menu(self, pai, coluna: int, rotulo: str, valores: list[str], padrao: str) -> ctk.CTkOptionMenu:
        esq = 20 if coluna == 0 else 8
        dir_ = 20 if coluna == 2 else 8
        self._rotulo(pai, rotulo).grid(row=0, column=coluna, padx=(esq, dir_),
                                       pady=(16, 6), sticky="w")
        menu = ctk.CTkOptionMenu(
            pai, values=valores, height=34, corner_radius=6,
            fg_color=T.CARTAO_ALTO, button_color=T.CARTAO_ALTO,
            button_hover_color=T.BORDA, text_color=T.TEXTO,
            dropdown_fg_color=T.CARTAO_ALTO, dropdown_hover_color=T.BORDA,
            dropdown_text_color=T.TEXTO,
            font=self._f(T.SEM_SERIFA, 13), dropdown_font=self._f(T.SEM_SERIFA, 13),
            dynamic_resizing=False,
        )
        menu.set(padrao)
        menu.grid(row=1, column=coluna, padx=(esq, dir_), pady=(0, 18), sticky="ew")
        return menu

    # ------------------------------------------- atualizações seguras da tela
    # A thread de trabalho nunca mexe na tela direto: tudo passa pelo self.after
    def _log(self, mensagem: str) -> None:
        def _append() -> None:
            self.txt_log.configure(state="normal")
            self.txt_log.insert("end", mensagem + "\n")
            self.txt_log.see("end")
            self.txt_log.configure(state="disabled")
        self.after(0, _append)

    def _atualizar_progresso(self, valor: float, status: str) -> None:
        valor = max(0.0, min(1.0, valor))
        def _update() -> None:
            self.barra_progresso.set(valor)
            self.lbl_status.configure(text=status)
        self.after(0, _update)

    def _travar_controles(self, travar: bool) -> None:
        estado = "disabled" if travar else "normal"
        for w in (self.btn_iniciar, self.btn_escolher,
                  self.menu_modelo, self.menu_idioma, self.menu_saida):
            w.configure(state=estado)
        self.btn_cancelar.configure(state="normal" if travar else "disabled")

    def _finalizar_ui(self, mensagem: str, erro: bool = False) -> None:
        def _done() -> None:
            self.processando = False
            self._travar_controles(False)
            self.lbl_status.configure(text=mensagem,
                                      text_color=T.VINHO_CLARO if erro else T.TEXTO_SUAVE)
            if erro:
                messagebox.showerror("Erro", mensagem)
        self.after(0, _done)

    # ---------------------------------------------------------------- ações
    def _selecionar_video(self) -> None:
        if self.processando:
            return
        caminho = filedialog.askopenfilename(
            title="Selecione um arquivo de vídeo",
            filetypes=[("Arquivos de vídeo", config.EXTENSOES_VIDEO), ("Todos os arquivos", "*.*")],
        )
        if caminho:
            self.video_path = Path(caminho)
            self.lbl_arquivo.configure(
                text=self.video_path.name, text_color=T.TEXTO,
                font=self._f(T.SERIFADA, 14),
            )
            self._log(f"Vídeo escolhido: {self.video_path}")

    def _solicitar_cancelamento(self) -> None:
        if self.processando:
            self._cancelar = True
            self._log("Cancelamento pedido… aguardando uma pausa segura.")

    def _iniciar_processamento(self) -> None:
        if self.processando:
            return
        if not self.video_path or not self.video_path.exists():
            messagebox.showwarning("Aviso", "Escolha um arquivo de vídeo válido primeiro.")
            return

        # Lê as opções AQUI, na thread da janela (Tkinter não gosta de ser lido de outra thread)
        idioma = self.menu_idioma.get()
        opcoes = pipeline.Opcoes(
            video=self.video_path,
            modelo=self.menu_modelo.get(),
            idioma=None if idioma == "auto" else idioma,
        )
        nome_saida = self.menu_saida.get()
        modo_saida = next(k for k, v in config.NOMES_SAIDA.items() if v == nome_saida)

        self.processando = True
        self._cancelar = False
        self._travar_controles(True)
        self.lbl_status.configure(text_color=T.TEXTO_SUAVE)
        self._atualizar_progresso(0.0, "Começando…")

        threading.Thread(target=self._trabalho, args=(opcoes, modo_saida), daemon=True).start()

    def _trabalho(self, opcoes: pipeline.Opcoes, modo_saida: str) -> None:
        # Versão de reserva: transcreve e finaliza direto, sem a etapa de revisão
        try:
            legendas = pipeline.transcrever(
                opcoes, log=self._log, progresso=self._atualizar_progresso,
                foi_cancelado=lambda: self._cancelar, ao_segmento=lambda _: None,
            )
            falas = [{"inicio": l.start.total_seconds(), "fim": l.end.total_seconds(),
                      "texto": l.content} for l in legendas]
            pipeline.finalizar(
                opcoes.video, falas, modo_saida, estilos.ESTILO_PADRAO,
                log=self._log, progresso=self._atualizar_progresso,
                foi_cancelado=lambda: self._cancelar,
            )
            self._finalizar_ui("Concluído.")
        except pipeline.Cancelado:
            self._log("Processo cancelado.")
            self._finalizar_ui("Cancelado.")
        except FileNotFoundError:
            self._log("Erro: FFmpeg não encontrado. Instale e adicione ao PATH.")
            self._finalizar_ui("FFmpeg não encontrado.", erro=True)
        except subprocess.CalledProcessError as exc:
            detalhe = (exc.stderr or "").strip().splitlines()[-3:]
            self._log("Erro no FFmpeg:\n" + "\n".join(detalhe))
            self._finalizar_ui("Falha ao processar vídeo/áudio com FFmpeg.", erro=True)
        except Exception as exc:
            self._log(f"Erro inesperado: {exc}")
            self._finalizar_ui(f"Erro: {exc}", erro=True)
