"""python -m testes  → roda tudo e termina com "TUDO CERTO" (ou com a lista do que falhou)."""
import os
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "rapido":
        os.environ["GGTIC_TESTE_RAPIDO"] = "1"
    print("GG-TIC · testes automáticos\n")
    suite = unittest.defaultTestLoader.discover(str(Path(__file__).parent), pattern="teste_*.py", top_level_dir=str(RAIZ))
    r = unittest.TextTestRunner(verbosity=2).run(suite)
    print("\nTUDO CERTO" if r.wasSuccessful() else f"\nFALHOU: {len(r.failures)} falha(s), {len(r.errors)} erro(s)")
    sys.exit(0 if r.wasSuccessful() else 1)
