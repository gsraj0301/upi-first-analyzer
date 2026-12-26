"""Tests for tools/synth CLI (list, scenario, layouts, all, error handling)."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest
from tools.synth.cli import main
from tools.synth.generator import LAYOUT_VARIANTS
from tools.synth.scenarios import SCENARIOS

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_cli_subprocess_list():
    proc = subprocess.run(
        [sys.executable, "-m", "tools.synth.cli", "--list"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert proc.stderr == ""
    assert proc.stdout.splitlines() == sorted(SCENARIOS)


def test_cli_list_does_not_import_heavy_modules():
    script = (
        "import contextlib, io, runpy, sys\n"
        "buf = io.StringIO()\n"
        "sys.argv = ['cli', '--list']\n"
        "code = 0\n"
        "try:\n"
        "    with contextlib.redirect_stdout(buf):\n"
        "        runpy.run_module('tools.synth.cli', run_name='__main__')\n"
        "except SystemExit as exc:\n"
        "    code = exc.code or 0\n"
        "assert code == 0, code\n"
        "for mod in ('openpyxl', 'xlwt', 'xlrd', 'tools.synth.generator', "
        "'tools.synth.writers'):\n"
        "    assert mod not in sys.modules, mod\n"
        "print(buf.getvalue(), end='')\n"
    )
    proc = subprocess.run(
        [sys.executable, "-c", script],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert proc.stdout.splitlines() == sorted(SCENARIOS)


def test_cli_list_direct(capsys):
    assert main(["--list"]) == 0
    captured = capsys.readouterr()
    assert captured.out.splitlines() == sorted(SCENARIOS)
    assert captured.err == ""


def test_cli_unknown_scenario(capsys, tmp_path):
    assert main(["--scenario", "nope", "--out", str(tmp_path)]) == 2
    captured = capsys.readouterr()
    assert "unknown scenario: nope" in captured.err


@pytest.mark.parametrize(
    "args",
    [
        ["--all"],
        ["--scenario", "happy_exact_ref"],
        ["--layouts-only"],
    ],
)
def test_cli_missing_out_exits_with_parser_error(args):
    with pytest.raises(SystemExit) as exc:
        main(args)
    assert exc.value.code == 2


def test_cli_scenario_direct(tmp_path):
    assert main(["--scenario", "happy_exact_ref", "--out", str(tmp_path), "--seed", "7"]) == 0
    folder = tmp_path / "happy_exact_ref"
    assert (folder / "answer_key.json").is_file()
    answer = json.loads((folder / "answer_key.json").read_text())
    assert answer["seed"] == 7
    assert answer["scenario"] == "happy_exact_ref"
    assert (folder / "bank.xlsx").is_file()
    assert (folder / "upi.json").is_file()


def test_cli_scenario_subprocess(tmp_path):
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "tools.synth.cli",
            "--scenario",
            "fee_sms_gst",
            "--out",
            str(tmp_path),
            "--seed",
            "42",
        ],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert (tmp_path / "fee_sms_gst" / "answer_key.json").is_file()


def test_cli_layouts_only(tmp_path):
    assert main(["--layouts-only", "--out", str(tmp_path)]) == 0
    layouts_root = tmp_path / "_layouts"
    assert sorted(p.name for p in layouts_root.iterdir()) == sorted(LAYOUT_VARIANTS)


def test_cli_all(tmp_path):
    assert main(["--all", "--out", str(tmp_path), "--seed", "42"]) == 0
    manifest = json.loads((tmp_path / "_manifest.json").read_text())
    assert manifest["scenarios"] == sorted(SCENARIOS)
    assert manifest["layouts"] == sorted(LAYOUT_VARIANTS)
    for sid in SCENARIOS:
        assert (tmp_path / sid / "answer_key.json").is_file()
    assert (tmp_path / "_layouts" / "standard" / "expected.json").is_file()
