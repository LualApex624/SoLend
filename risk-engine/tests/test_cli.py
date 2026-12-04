import json
import xml.etree.ElementTree as ElementTree
from pathlib import Path

import jsonschema

from solend_risk.cli import main

ROOT = Path(__file__).resolve().parents[2]
EXAMPLES = ROOT / "risk-engine/examples"


def analyze(out, *extra):
    return main(
        [
            "analyze",
            "--synthetic",
            "--positions",
            str(EXAMPLES / "positions.json"),
            "--pool-config",
            str(EXAMPLES / "pool-config.json"),
            "--out",
            str(out),
            *extra,
        ]
    )


def read(path):
    return json.loads(path.read_text())


def test_analyze_writes_a_report_a_proposal_and_charts(tmp_path):
    assert analyze(tmp_path) == 0

    proposal = read(tmp_path / "risk-proposal.json")
    assert [p["symbol"] for p in proposal["proposals"]] == ["SOL", "mSOL"]
    for chart in ("drawdown.svg", "exposure.svg"):
        text = (tmp_path / chart).read_text()
        ElementTree.fromstring(text)
        assert "Synthetic data" in text


def test_analyze_then_apply_produces_a_pool_config(tmp_path, capsys):
    analyze(tmp_path)
    target = tmp_path / "next.json"

    code = main(
        [
            "apply",
            "--proposal",
            str(tmp_path / "risk-proposal.json"),
            "--pool-config",
            str(EXAMPLES / "pool-config.json"),
            "--symbol",
            "SOL",
            "--step",
            "--out",
            str(target),
        ]
    )

    assert code == 0
    jsonschema.validate(read(target), read(ROOT / "contracts/pool-config.schema.json"))
    printed = capsys.readouterr().out
    assert "synthetic" in printed
    assert "Nothing was signed or sent" in printed


def test_apply_warns_that_a_lower_threshold_reaches_open_positions(tmp_path, capsys):
    analyze(tmp_path)
    proposal = read(tmp_path / "risk-proposal.json")
    entry = next(p for p in proposal["proposals"] if p["symbol"] == "SOL")
    entry.update(ltvBps=6000, liquidationThresholdBps=7600, liquidationBonusBps=500)
    (tmp_path / "risk-proposal.json").write_text(json.dumps(proposal))

    code = main(
        [
            "apply",
            "--proposal",
            str(tmp_path / "risk-proposal.json"),
            "--pool-config",
            str(EXAMPLES / "pool-config.json"),
            "--symbol",
            "SOL",
            "--out",
            str(tmp_path / "next.json"),
        ]
    )

    assert code == 0
    printed = capsys.readouterr().out
    assert "health factor under 1.0526 today becomes liquidatable" in printed


def test_csv_prices_need_a_description(tmp_path, capsys):
    prices = tmp_path / "prices.csv"
    prices.write_text("date,SOL\n2026-01-01,100\n2026-01-02,110\n2026-01-03,99\n")

    code = main(["analyze", "--prices", str(prices), "--out", str(tmp_path)])

    assert code == 1
    assert "--description" in capsys.readouterr().err


def test_a_bad_file_gives_a_message_and_no_traceback(tmp_path, capsys):
    code = main(
        [
            "analyze",
            "--prices",
            str(tmp_path / "none.csv"),
            "--description",
            "x",
            "--out",
            str(tmp_path),
        ]
    )

    assert code == 1
    assert capsys.readouterr().err.startswith("error:")
