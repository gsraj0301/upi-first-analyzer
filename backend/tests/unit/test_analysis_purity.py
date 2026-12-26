"""Purity checks: no float money math, no pandas, no DB/API imports in core logic."""

from __future__ import annotations

import ast
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
APP = BACKEND / "app"

MONEY_PATHS = [
    APP / "analysis" / "money.py",
    APP / "processing" / "normalizers" / "bank.py",
    APP / "processing" / "normalizers" / "upi.py",
    APP / "processing" / "validators" / "rows.py",
    APP / "processing" / "validators" / "balance.py",
    APP / "processing" / "validators" / "totals.py",
    APP / "processing" / "pipeline.py",
]

CORE_DIRS = [APP / "analysis", APP / "processing"]

BANNED_IMPORTS = ("pandas", "numpy", "rapidfuzz", "requests")
BANNED_CORE_PREFIXES = ("app.api", "app.db", "app.models", "app.services", "app.core")


def _python_files(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("*.py") if "__pycache__" not in p.parts)


def _imports(tree: ast.AST) -> list[str]:
    names: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            names.append(node.module)
    return names


def test_money_paths_have_zero_float_usage():
    offenders = []
    for path in MONEY_PATHS:
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, float):
                offenders.append(f"{path.name}: float literal {node.value}")
            if isinstance(node, ast.Name) and node.id == "float":
                offenders.append(f"{path.name}: float reference")
            if isinstance(node, ast.Attribute) and node.attr == "float":
                offenders.append(f"{path.name}: float attribute")
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                if node.func.id == "float":
                    offenders.append(f"{path.name}: float() call")
    assert not offenders, offenders


def test_no_pandas_or_heavy_deps_in_core():
    offenders = []
    for root in CORE_DIRS:
        for path in _python_files(root):
            tree = ast.parse(path.read_text())
            for imp in _imports(tree):
                top = imp.split(".")[0]
                if top in BANNED_IMPORTS:
                    offenders.append(f"{path.relative_to(APP)}: imports {imp}")
    assert not offenders, offenders


def test_core_does_not_import_api_db_services():
    offenders = []
    for root in CORE_DIRS:
        for path in _python_files(root):
            tree = ast.parse(path.read_text())
            for imp in _imports(tree):
                if imp.startswith(BANNED_CORE_PREFIXES):
                    offenders.append(f"{path.relative_to(APP)}: imports {imp}")
    assert not offenders, offenders


def test_analysis_layer_is_domain_only():
    offenders = []
    for path in _python_files(APP / "analysis"):
        tree = ast.parse(path.read_text())
        for imp in _imports(tree):
            if not imp.startswith("app."):
                if imp.split(".")[0] in {
                    "fastapi", "sqlalchemy", "alembic", "pydantic", "pydantic_settings",
                }:
                    offenders.append(f"{path.relative_to(APP)}: imports {imp}")
            if imp.startswith("app.processing"):
                offenders.append(f"{path.relative_to(APP)}: imports {imp}")
    assert not offenders, offenders


def test_no_float_calls_in_synth_money_helpers():
    generator = BACKEND.parent / "tools" / "synth" / "generator.py"
    tree = ast.parse(generator.read_text())
    offenders = [
        node.lineno
        for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "float"
    ]
    assert not offenders, offenders
