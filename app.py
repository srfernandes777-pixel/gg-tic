import os
import subprocess
import threading
import tkinter as tk
from datetime import timedelta
from pathlib import Path
from tkinter import filedialog, messagebox

import customtkinter as ctk
import srt
from faster_whisper import WhisperModel


class GeradorLegendasApp(ctk.CTk):
    def __init__(self) -> None:
        super().__init__()

        ctk.set_appearance_mode("dark")
        ctk.set_default_color_theme("blue")

        self.title("Gerador de Legendas — CustomTkinter + faster-whisper")
        self.geometry("680x540")
        self.minsize(620, 480)

        self.video_path: Path | None = None
        self.processando = False
        self._cancelar = False
        self._model_cache: dict[str, WhisperModel] = {}

        self._construir_ui()

    def _construir_ui(self) -> None:
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(4, weight=1)

        # Título
        lbl_titulo = ctk.CTkLabel(
            self,
            text="Gerador de Legendas para Vídeos",
            font=ctk.CTkFont(size=20, weight="bold"),
        )
        lbl_titulo.grid(row=0, column=0, padx=20, pady=(18, 10), sticky="w")

        # Seleção de vídeo
        frame_arquivo = ctk.CTkFrame(self)
        frame_arquivo.grid(row=1, column=0, padx=20, pady=6, sticky="ew")
        frame_arquivo.grid_columnconfigure(1, weight=1)

        btn_escolher = ctk.CTkButton(
            frame_arquivo,
            text="Escolher Vídeo",
            command=self._selecionar_video,
            width=140,
        )
        btn_escolher.grid(row=0, column=0, padx=12, pady=12)

        self.lbl_arquivo = ctk.CTkLabel(
            frame_arquivo,
            text="Nenhum arquivo selecionado (.mp4, .mkv, .mov, .avi, .webm...)",
            anchor="w",
            text_color=("gray30", "gray70"),
        )
        self.lbl_arquivo.grid(row=0, column=1, padx=(0, 12), pady=12, sticky="ew")

        # Configurações (Modelo, Idioma, Modo de saída)
        frame_config = ctk.CTkFrame(self)
        frame_config.grid(row=2, column=0, padx=20, pady=6, sticky="ew")
        frame_config.grid_columnconfigure((0, 1, 2), weight=1)

        # Modelo
        ctk.CTkLabel(frame_config, text="Modelo Whisper (CPU int8):").grid(
            row=0, column=0, padx=12, pady=(10, 2), sticky="w"
        )
        self.combo_modelo = ctk.CTkComboBox(
            frame_config,
            values=["base", "small"],
            state="readonly",
        )
        self.combo_modelo.set("small")
        self.combo_modelo.grid(row=1, column=0, padx=12, pady=(0, 12), sticky="ew")

        # Idioma
        ctk.CTkLabel(frame_config, text="Idioma da fala:").grid(
            row=0, column=1, padx=12, pady=(10, 2), sticky="w"
        )
        self.combo_idioma = ctk.CTkComboBox(
            frame_config,
            values=["pt", "en", "es", "auto"],
            state="readonly",
        )
        self.combo_idioma.set("pt")
        self.combo_idioma.grid(row=1, column=1, padx=12, pady=(0, 12), sticky="ew")

        # Modo de entrega
        ctk.CTkLabel(frame_config, text="Saída:").grid(
            row=0, column=2, padx=12, pady=(10, 2), sticky="w"
        )
        self.combo_saida = ctk.CTkComboBox(
            frame_config,
            values=[
                "Apenas arquivo .srt",
                "Embutir no vídeo (AMD RX 580)",
                "Embutir no vídeo (CPU x264)",
            ],
            state="readonly",
        )
        self.combo_saida.set("Apenas arquivo .srt")
        self.combo_saida.grid(row=1, column=2, padx=12, pady=(0, 12), sticky="ew")

        # Progresso e botões de ação
        frame_acao = ctk.CTkFrame(self)
        frame_acao.grid(row=3, column=0, padx=20, pady=6, sticky="ew")
        frame_acao.grid_columnconfigure(0, weight=1)

        self.lbl_status = ctk.CTkLabel(
            frame_acao,
            text="Pronto para começar.",
            anchor="w",
        )
        self.lbl_status.grid(row=0, column=0, columnspan=2, padx=12, pady=(10, 4), sticky="ew")

        self.barra_progresso = ctk.CTkProgressBar(frame_acao)
        self.barra_progresso.set(0)
        self.barra_progresso.grid(row=1, column=0, columnspan=2, padx=12, pady=(0, 10), sticky="ew")

        self.btn_iniciar = ctk.CTkButton(
            frame_acao,
            text="Gerar Legenda",
            command=self._iniciar_processamento,
            height=36,
        )
        self.btn_iniciar.grid(row=2, column=0, padx=(12, 6), pady=(0, 12), sticky="ew")

        self.btn_cancelar = ctk.CTkButton(
            frame_acao,
            text="Cancelar",
            command=self._solicitar_cancelamento,
            fg_color="#8B2635",
            hover_color="#6E1B28",
            state="disabled",
            height=36,
            width=110,
        )
        self.btn_cancelar.grid(row=2, column=1, padx=(6, 12), pady=(0, 12))

        # Área de log
        self.txt_log = ctk.CTkTextbox(self, state="disabled", font=ctk.CTkFont(family="Consolas", size=12))
        self.txt_log.grid(row=4, column=0, padx=20, pady=(6, 18), sticky="nsew")

    def _log(self, mensagem: str) -> None:
        def _append() -> None:
            self.txt_log.configure(state="normal")
            self.txt_log.insert("end", mensagem + "\n")
            self.txt_log.see("end")
            self.txt_log.configure(state="disabled")

        self.after(0, _append)

    def _atualizar_progresso(self, valor: float, status: str) -> None:
        valor_limitado = max(0.0, min(1.0, valor))

        def _update() -> None:
            self.barra_progresso.set(valor_limitado)
            self.lbl_status.configure(text=status)

        self.after(0, _update)

    def _selecionar_video(self) -> None:
        if self.processando:
            return

        caminho = filedialog.askopenfilename(
            title="Selecione um arquivo de vídeo",
            filetypes=[
                ("Arquivos de vídeo", "*.mp4 *.mkv *.mov *.avi *.webm *.flv *.m4v"),
                ("Todos os arquivos", "*.*"),
            ],
        )
        if caminho:
            self.video_path = Path(caminho)
            self.lbl_arquivo.configure(text=str(self.video_path), text_color=("gray10", "gray90"))
            self._log(f"Vídeo selecionado: {self.video_path.name}")

    def _solicitar_cancelamento(self) -> None:
        if self.processando:
            self._cancelar = True
            self._log("Cancelamento solicitado... aguardando parada segura.")

    def _iniciar_processamento(self) -> None:
        if self.processando:
            return

        if not self.video_path or not self.video_path.exists():
            messagebox.showwarning("Aviso", "Selecione um arquivo de vídeo válido primeiro.")
            return

        self.processando = True
        self._cancelar = False
        self.btn_iniciar.configure(state="disabled")
        self.btn_cancelar.configure(state="normal")
        self._atualizar_progresso(0.0, "Iniciando...")

        thread = threading.Thread(target=self._pipeline_legenda, daemon=True)
        thread.start()

    def _finalizar_ui(self, mensagem_final: str, erro: bool = False) -> None:
        def _done() -> None:
            self.processando = False
            self.btn_iniciar.configure(state="normal")
            self.btn_cancelar.configure(state="disabled")
            self.lbl_status.configure(text=mensagem_final)
            if erro:
                messagebox.showerror("Erro", mensagem_final)

        self.after(0, _done)

    def _obter_duracao_segundos(self, video: Path) -> float:
        try:
            cmd = [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(video),
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, check=True)
            return float(res.stdout.strip())
        except Exception:
            return 0.0

    def _extrair_audio_wav(self, video: Path, audio_wav: Path) -> None:
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(video),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            str(audio_wav),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def _carregar_modelo(self, nome_modelo: str) -> WhisperModel:
        if nome_modelo not in self._model_cache:
            self._log(f"Carregando modelo '{nome_modelo}' na CPU (int8, 6 threads)...")
            # cpu_threads=6 deixa 2 threads livres do i7-3770K para a interface e o sistema
            self._model_cache[nome_modelo] = WhisperModel(
                nome_modelo,
                device="cpu",
                compute_type="int8",
                cpu_threads=6,
                num_workers=1,
            )
        return self._model_cache[nome_modelo]

    @staticmethod
    def _escapar_caminho_ffmpeg(caminho: Path) -> str:
        # Escapa caracteres especiais para o filtro 'subtitles' do FFmpeg (especialmente no Windows)
        texto = caminho.resolve().as_posix()
        texto = texto.replace(":", r"\:").replace("'", r"\'")
        return texto

    def _embutir_legenda(self, video_entrada: Path, srt_arquivo: Path, video_saida: Path, modo: str) -> None:
        filtro_legenda = f"subtitles='{self._escapar_caminho_ffmpeg(srt_arquivo)}'"

        if "AMD RX 580" in modo:
            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(video_entrada),
                "-vf",
                filtro_legenda,
                "-c:v",
                "h264_amf",
                "-quality",
                "balanced",
                "-c:a",
                "copy",
                str(video_saida),
            ]
        else:
            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(video_entrada),
                "-vf",
                filtro_legenda,
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "20",
                "-c:a",
                "copy",
                str(video_saida),
            ]

        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def _pipeline_legenda(self) -> None:
        assert self.video_path is not None
        video = self.video_path
        nome_modelo = self.combo_modelo.get()
        idioma_selecionado = self.combo_idioma.get()
        idioma = None if idioma_selecionado == "auto" else idioma_selecionado
        modo_saida = self.combo_saida.get()

        srt_saida = video.with_suffix(".srt")
        audio_temp = video.parent / f".temp_{video.stem}_16k.wav"

        try:
            duracao_total = self._obter_duracao_segundos(video)

            self._atualizar_progresso(0.05, "Extraindo áudio do vídeo...")
            self._log("Extraindo áudio mono 16 kHz com FFmpeg...")
            self._extrair_audio_wav(video, audio_temp)

            if self._cancelar:
                self._log("Processo cancelado após extração de áudio.")
                self._finalizar_ui("Cancelado pelo usuário.")
                return

            self._atualizar_progresso(0.15, f"Transcrevendo ({nome_modelo})...")
            model = self._carregar_modelo(nome_modelo)

            segments, info = model.transcribe(
                str(audio_temp),
                language=idioma,
                vad_filter=True,
                beam_size=5,
            )

            idioma_detectado = getattr(info, "language", idioma or "desconhecido")
            self._log(f"Idioma detectado/ativo: {idioma_detectado}")

            legendas: list[srt.Subtitle] = []
            idx = 1

            for seg in segments:
                if self._cancelar:
                    self._log("Transcrição interrompida pelo usuário.")
                    self._finalizar_ui("Cancelado pelo usuário.")
                    return

                texto = seg.text.strip()
                if not texto:
                    continue

                legendas.append(
                    srt.Subtitle(
                        index=idx,
                        start=timedelta(seconds=seg.start),
                        end=timedelta(seconds=seg.end),
                        content=texto,
                    )
                )
                idx += 1

                if duracao_total > 0:
                    # Transcrição ocupa de 15% a 80% da barra (ou até 95% se for só .srt)
                    limite_transcricao = 0.95 if "Apenas" in modo_saida else 0.80
                    fracao_audio = min(1.0, seg.end / duracao_total)
                    progresso_atual = 0.15 + fracao_audio * (limite_transcricao - 0.15)
                    self._atualizar_progresso(
                        progresso_atual,
                        f"Transcrevendo... {int(fracao_audio * 100)}% do áudio",
                    )

            with open(srt_saida, "w", encoding="utf-8") as f:
                f.write(srt.compose(legendas))

            self._log(f"Legenda salva em: {srt_saida}")

            if "Embutir no vídeo" in modo_saida:
                video_saida = video.with_name(f"{video.stem}_legendado{video.suffix}")
                self._atualizar_progresso(0.82, "Embutindo legenda no vídeo...")
                self._log(f"Renderizando vídeo legendado ({modo_saida})...")
                try:
                    self._embutir_legenda(video, srt_saida, video_saida, modo_saida)
                except subprocess.CalledProcessError:
                    if "AMD RX 580" in modo_saida:
                        self._log("Codificador h264_amf indisponível/falhou; tentando libx264 na CPU...")
                        self._embutir_legenda(video, srt_saida, video_saida, "CPU x264")
                    else:
                        raise

                self._log(f"Vídeo final salvo em: {video_saida}")

            self._atualizar_progresso(1.0, "Concluído com sucesso!")
            self._finalizar_ui("Concluído com sucesso!")

        except subprocess.CalledProcessError as exc:
            self._log(f"Erro no FFmpeg/FFprobe: {exc}")
            self._finalizar_ui("Falha ao processar vídeo/áudio com FFmpeg.", erro=True)
        except Exception as exc:
            self._log(f"Erro inesperado: {exc}")
            self._finalizar_ui(f"Erro: {exc}", erro=True)
        finally:
            if audio_temp.exists():
                try:
                    os.remove(audio_temp)
                except OSError:
                    pass


if __name__ == "__main__":
    app = GeradorLegendasApp()
    app.mainloop()