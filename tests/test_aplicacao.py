"""Os testes originais rodam em processos independentes e bancos temporários."""
import os
from pathlib import Path
import subprocess
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = (
    "smoke_test.py",
    "test_main.py",
    "test_catalogo_oficial.py",
    "test_pdf.py",
    "test_push.py",
    "test_limites_pedido.py",
    "test_queue_pagination.py",
)

@pytest.mark.parametrize("script", SCRIPTS)
def test_aplicacao_isolada(script, tmp_path):
    env = {k: v for k, v in os.environ.items()
           if k not in {"DATABASE_URL", "POSTGRES_URL", "GRAFICA_DB", "VERCEL", "VERCEL_ENV"}
           and not k.startswith("GRAFICA_")}
    env["GRAFICA_DB"] = str(tmp_path / "grafica.sqlite3")
    proc = subprocess.run(
        [sys.executable, str(ROOT / script)], env=env, cwd=ROOT,
        text=True, capture_output=True, timeout=90, check=False,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
