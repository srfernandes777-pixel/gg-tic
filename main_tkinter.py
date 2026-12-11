"""Versão antiga (CustomTkinter), guardada como reserva.

Se a janela nova (main.py) der algum problema, rode esta para continuar trabalhando.
"""

import multiprocessing

from legendas import diagnostico, trabalhador
from legendas.interface import GeradorLegendasApp

if __name__ == "__main__":
    multiprocessing.freeze_support()
    diagnostico.configurar()
    GeradorLegendasApp().mainloop()
    trabalhador.obter().encerrar()
