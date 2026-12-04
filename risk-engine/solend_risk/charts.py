"""Two static SVG charts, written by hand to avoid a plotting dependency."""

from xml.sax.saxutils import escape

from solend_risk.data import MarketData
from solend_risk.metrics import drawdowns
from solend_risk.stress import StressResult

WIDTH = 720
LEFT = 72
RIGHT = 24
PLOT = WIDTH - LEFT - RIGHT
# Validated categorical slots 1 and 2, with their own steps for dark surfaces.
STYLE = """
  svg { font-family: system-ui, sans-serif; font-size: 12px; }
  .surface { fill: #ffffff; }
  .title { fill: #191919; font-size: 16px; font-weight: 600; }
  .label { fill: #191919; }
  .muted { fill: #666666; }
  .grid { stroke: #191919; stroke-opacity: 0.1; stroke-width: 1; }
  .first { fill: #257de0; }
  .second { fill: #f47230; }
  .line { fill: none; stroke: #257de0; stroke-width: 2; }
  @media (prefers-color-scheme: dark) {
    .surface { fill: #191919; }
    .title, .label { fill: #efefef; }
    .muted { fill: #9c9c9c; }
    .grid { stroke: #efefef; }
    .first { fill: #338ced; }
    .second { fill: #e76624; }
    .line { stroke: #338ced; }
  }
"""


def _document(height: int, title: str, subtitle: str, body: list[str]) -> str:
    return "\n".join(
        [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {height}" '
            f'width="{WIDTH}" height="{height}" role="img" aria-label="{escape(title)}">',
            f"<style>{STYLE}</style>",
            f'<rect class="surface" width="{WIDTH}" height="{height}"/>',
            _text(LEFT, 28, title, "title"),
            _text(LEFT, 48, subtitle, "muted"),
            *body,
            "</svg>",
        ]
    )


def _text(x: float, y: float, content: str, style: str = "label", anchor: str = "start") -> str:
    place = f'x="{x:.1f}" y="{y:.1f}" class="{style}" text-anchor="{anchor}"'
    return f"<text {place}>{escape(content)}</text>"


def _grid(y: float, label: str) -> list[str]:
    line = f'<line class="grid" x1="{LEFT}" x2="{WIDTH - RIGHT}" y1="{y:.1f}" y2="{y:.1f}"/>'
    return [line, _text(LEFT - 8, y + 4, label, "muted", "end")]


def _origin(market: MarketData) -> str:
    kind = "Synthetic data" if market.source.kind == "synthetic" else "Historical data"
    dates = market.closes.index
    return f"{kind}, {dates[0].date()} to {dates[-1].date()}"


def drawdown_chart(market: MarketData) -> str:
    """One panel per asset on a shared scale: how far each close sat below its peak."""
    panel, gap, top = 96, 44, 88
    falls = {symbol: drawdowns(market.history(symbol).closes) for symbol in market.symbols}
    ceiling = max(0.1, max(float(series.max()) for series in falls.values()))
    ceiling = min(1.0, (int(ceiling * 10) + 1) / 10)
    body = []
    for index, (symbol, series) in enumerate(falls.items()):
        start = top + index * (panel + gap)
        body.append(_text(LEFT, start - 10, f"{symbol}: max drawdown {series.max():.1%}"))
        for share in (0, 0.5, 1):
            body.extend(_grid(start + share * panel, f"{-share * ceiling:.0%}" if share else "0%"))
        step = PLOT / max(1, len(series) - 1)
        points = " ".join(
            f"{LEFT + i * step:.1f},{start + value / ceiling * panel:.1f}"
            for i, value in enumerate(series)
        )
        body.append(f'<polyline class="line" points="{points}"/>')
    height = top + len(falls) * (panel + gap) - gap + 24
    return _document(height, "Fall below the previous peak", _origin(market), body)


def exposure_chart(market: MarketData, driver: str, ladder: list[StressResult]) -> str:
    """Debt open to liquidation and debt no collateral covers, per size of price drop."""
    top, plot, height = 108, 220, 380
    largest = max([r.debt_at_risk_usd for r in ladder] + [1.0])
    group = PLOT / len(ladder)
    bar = min(24.0, (group - 14) / 2)
    body = [
        f'<rect class="first" x="{LEFT}" y="64" width="10" height="10" rx="2"/>',
        _text(LEFT + 16, 73, "Debt open to liquidation"),
        f'<rect class="second" x="{LEFT + 200}" y="64" width="10" height="10" rx="2"/>',
        _text(LEFT + 216, 73, "Bad debt"),
    ]
    for share in (0, 0.5, 1):
        body.extend(_grid(top + plot * (1 - share), f"${largest * share:,.0f}"))
    for index, result in enumerate(ladder):
        centre = LEFT + group * (index + 0.5)
        pairs = (("first", result.debt_at_risk_usd, -bar - 1), ("second", result.bad_debt_usd, 1))
        for style, value, offset in pairs:
            size = value / largest * plot
            body.append(_column(centre + offset, top + plot, bar, size, style, result, value))
        drop = -result.shocks[driver]
        body.append(_text(centre, top + plot + 20, f"{drop:.0%}", "muted", "middle"))
    last = ladder[-1]
    note = f"At the largest drop: ${last.debt_at_risk_usd:,.0f} open, ${last.bad_debt_usd:,.0f} bad"
    body.append(_text(LEFT, height - 16, f"Horizontal axis: fall of {driver}. {note}.", "muted"))
    title = f"Debt exposed as {driver} falls"
    return _document(height, title, _origin(market), body)


def _column(
    x: float, base: float, width: float, size: float, style: str, result: StressResult, value: float
) -> str:
    # Rounded data end, square on the baseline.
    r = min(4.0, size, width / 2)
    side = size - r
    path = (
        f"M{x:.1f},{base:.1f} v{-side:.1f} q0,{-r:.1f} {r:.1f},{-r:.1f} "
        f"h{width - 2 * r:.1f} q{r:.1f},0 {r:.1f},{r:.1f} v{side:.1f} z"
    )
    tooltip = escape(f"{result.scenario}: ${value:,.2f}")
    return f'<path class="{style}" d="{path}"><title>{tooltip}</title></path>'
