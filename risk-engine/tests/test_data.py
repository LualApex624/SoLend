import pytest

from solend_risk.data import DataError, load_csv, synthetic_market


def test_synthetic_data_is_reproducible():
    first = synthetic_market(seed=7)
    second = synthetic_market(seed=7)

    assert first.closes.equals(second.closes)
    assert not first.closes.equals(synthetic_market(seed=8).closes)


def test_synthetic_data_is_labelled():
    market = synthetic_market(seed=7, days=90)

    assert market.source.kind == "synthetic"
    assert "seed 7" in market.source.description
    assert market.symbols == ["SOL", "mSOL", "USDC"]
    assert len(market.closes) == 90
    assert (market.closes > 0).all().all()


def write(tmp_path, text):
    path = tmp_path / "prices.csv"
    path.write_text(text)
    return path


def test_csv_prices_are_loaded(tmp_path):
    path = write(tmp_path, "date,SOL,USDC\n2026-01-01,100,1\n2026-01-02,110,1\n2026-01-03,99,1\n")

    market = load_csv(path, description="three days typed by hand")

    assert market.symbols == ["SOL", "USDC"]
    assert market.history("SOL").closes.tolist() == [100.0, 110.0, 99.0]
    assert market.source.kind == "historical"
    assert market.source.description == "three days typed by hand"


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("day,SOL\n2026-01-01,1\n2026-01-02,2\n2026-01-03,3\n", "date column"),
        ("date\n2026-01-01\n2026-01-02\n2026-01-03\n", "at least one asset"),
        ("date,SOL\n2026-01-01,1\n2026-01-02,0\n2026-01-03,3\n", "positive"),
        ("date,SOL\n2026-01-01,1\n2026-01-02,\n2026-01-03,3\n", "missing"),
        ("date,SOL\n2026-01-01,1\n2026-01-02,abc\n2026-01-03,3\n", "number"),
        ("date,SOL\n2026-01-02,1\n2026-01-01,2\n2026-01-03,3\n", "increasing"),
        ("date,SOL\n2026-01-01,1\n2026-01-01,2\n2026-01-03,3\n", "increasing"),
        ("date,SOL\n2026-01-01,1\n2026-01-02,2\n", "at least 3"),
        ("date,SOL\n2026-01-01,1\n2026-01-08,2\n2026-01-15,3\n", "daily"),
        ("date,SOL,SOL\n2026-01-01,1,1\n2026-01-02,2,2\n2026-01-03,3,3\n", "twice"),
    ],
)
def test_unusable_csv_is_refused(tmp_path, text, message):
    with pytest.raises(DataError, match=message):
        load_csv(write(tmp_path, text), description="bad")


def test_unknown_symbol_is_refused():
    with pytest.raises(DataError, match="DOGE"):
        synthetic_market(seed=1, days=30).history("DOGE")


@pytest.mark.parametrize("days", [0, 2])
def test_too_short_a_synthetic_series_is_refused(days):
    with pytest.raises(DataError, match="at least 3"):
        synthetic_market(seed=1, days=days)


def test_a_missing_day_here_and_there_is_tolerated(tmp_path):
    path = write(tmp_path, "date,SOL\n2026-01-01,1\n2026-01-02,2\n2026-01-03,3\n2026-01-06,4\n")

    assert len(load_csv(path, description="one gap").closes) == 4
