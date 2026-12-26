import unittest
from unittest.mock import patch

import numpy as np

from legendas import ia


class RastrearRostos(unittest.TestCase):
    def test_dois_rostos_proximos_viram_duas_trilhas(self):
        quadros = [(i / 8, np.zeros((240, 320, 3), np.uint8)) for i in range(16)]
        dois = [(0.35, 0.4, 0.45, 0.6), (0.45, 0.4, 0.55, 0.6)]          # lado a lado, quase encostados
        with patch.object(ia, "quadros", lambda *a, **k: iter(quadros)), patch.object(ia, "achar_rostos", lambda q, c=0.7: dois):
            trilhas = ia.rastrear_rostos(None, 0, 2, lambda f: None, lambda: False)
        self.assertEqual(len(trilhas), 2)
        self.assertEqual(sorted(round(t["pontos"][0]["x"], 2) for t in trilhas), [0.4, 0.5])
