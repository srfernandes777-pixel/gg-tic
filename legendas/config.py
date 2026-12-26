"""Configurações e constantes do programa.

Quer mudar algo (modelos, idiomas, threads)? Mexa só aqui.
"""

import os
import sys
from pathlib import Path

# ---------------------------------------------------------------- onde estão os arquivos do programa
# Um lugar só para achar interface/, recursos/, fontes_legenda/, dicionarios/ e os documentos,
# funcionando igual pelo Python (pasta do projeto) e no .exe/instalador (pasta interna do PyInstaller).
EMPACOTADO = bool(getattr(sys, "frozen", False))
PASTA_BASE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))


def recurso(*partes: str) -> Path:
    """recurso("legendas", "dicionarios") → caminho certo, rodando pelo Python ou empacotado."""
    return PASTA_BASE.joinpath(*partes)


# Identidade do programa
NOME_PROGRAMA = "GG-TIC"
APP_ID = "GGTIC.GeradorDeLegendas"      # usado pelo Windows para o ícone na barra de tarefas

# Modelos Whisper oferecidos na interface
MODELOS = ["base", "small"]
MODELO_PADRAO = "small"

# Idiomas da fala ("auto" = detectar automaticamente)
IDIOMAS = ["pt", "en", "es", "auto"]
IDIOMA_PADRAO = "pt"

# Modos de saída
# "gpu" usa a placa de vídeo que o programa encontrar (NVIDIA, AMD ou Intel).
# Ver legendas/hardware.py
SAIDA_SRT = "srt"
SAIDA_GPU = "gpu"
SAIDA_CPU = "cpu"
MODOS_SAIDA = [SAIDA_SRT, SAIDA_GPU, SAIDA_CPU]
NOMES_SAIDA = {
    SAIDA_SRT: "Apenas arquivo .srt",
    SAIDA_GPU: "Embutir no vídeo (placa de vídeo)",
    SAIDA_CPU: "Embutir no vídeo (processador)",
}

# Ajustes do faster-whisper
# Usa todos os núcleos do processador menos 2, para o Windows e a janela
# continuarem fluidos (no i7-3770K, com 8 threads, isso dá 6).
CPU_THREADS = max(1, (os.cpu_count() or 4) - 2)
COMPUTE_TYPE = "int8"
BEAM_SIZE = 5

# ---- versão e atualizações (Fase M)
# Ao lançar uma versão nova: mude VERSAO aqui E "Versao" em instalador/GG-TIC.iss.
VERSAO = "2.5.1"
# Endereço do arquivo de versão no site (um JSON pequeno; veja o LEIA-ME, "Atualizações").
# Vazio = o programa não procura atualizações. Quem usa pode desligar a busca automática em "Sobre".
ATUALIZACAO_URL = "https://ggpd.com.br/downloads/gg-tic/versao.json"

# ---- quem faz e onde encontrar
AUTOR = "Daniel Alves Fernandes · GGPD"
SITE_URL = "https://ggpd.com.br/gg-tic"
CODIGO_URL = "https://github.com/srfernandes777-pixel/gg-tic"
# Doações para a Super Escola GGPD (Mercado Pago)
DOACAO_URL = "https://link.mercadopago.com.br/apoieggpdeducacao"
LICENCA = "GPL-3.0"

# Tipos de arquivo aceitos na janela "Escolher vídeo"
EXTENSOES_VIDEO = "*.mp4 *.mkv *.mov *.avi *.webm *.flv *.m4v *.wmv *.mpg *.mpeg *.ts *.mts *.m2ts *.3gp *.ogv *.gif"
# Só o som também serve para legendar (podcast, entrevista, música): sai .srt / .ass / .txt
EXTENSOES_AUDIO = "*.mp3 *.wav *.m4a *.aac *.ogg *.opus *.flac *.wma *.aiff *.aif *.amr"
