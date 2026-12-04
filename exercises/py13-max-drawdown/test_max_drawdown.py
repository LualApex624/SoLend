"""Expected values come from hand calculations, cross checked by comparing every pair of days."""

import math

import pytest
from max_drawdown import find_max_drawdown


def check(closes, depth, peak, trough):
    result = find_max_drawdown(closes)

    assert result.depth == pytest.approx(depth)
    assert (result.peak, result.trough) == (peak, trough)


def test_a_fall_after_a_peak():
    check([50.0, 60.0, 45.0, 54.0], 0.25, 1, 2)


def test_a_rising_price_never_draws_down():
    check([10.0, 11.0, 12.0], 0.0, 0, 0)


def test_a_single_close_never_draws_down():
    check([100.0], 0.0, 0, 0)


def test_a_low_that_came_before_the_high_does_not_count():
    check([80.0, 40.0, 160.0, 120.0], 0.5, 0, 1)


def test_the_deepest_of_several_falls_wins():
    check([100.0, 90.0, 200.0, 100.0, 150.0, 80.0], 0.6, 2, 5)


def test_the_depth_is_relative_not_in_dollars():
    # Losing 5 out of 10 is deeper than losing 300 out of 1000.
    check([10.0, 5.0, 1000.0, 700.0], 0.5, 0, 1)


def test_a_later_high_does_not_move_the_recorded_peak():
    check([100.0, 50.0, 300.0], 0.5, 0, 1)


def test_of_two_equal_falls_the_first_is_kept():
    check([100.0, 80.0, 200.0, 160.0], 0.2, 0, 1)


def test_of_two_equal_lows_the_first_is_kept():
    check([100.0, 60.0, 90.0, 60.0], 0.4, 0, 1)


def test_a_peak_touched_twice_keeps_its_first_day():
    check([40.0, 100.0, 70.0, 100.0, 65.0, 90.0], 0.35, 1, 4)


def test_a_longer_series():
    check([100, 150, 120, 180, 90, 135], 0.5, 3, 4)


def test_the_price_unit_does_not_matter():
    check((0.05, 0.06, 0.045, 0.054), 0.25, 1, 2)


def test_the_input_is_left_untouched():
    closes = [50.0, 60.0, 45.0, 54.0]

    find_max_drawdown(closes)

    assert closes == [50.0, 60.0, 45.0, 54.0]


@pytest.mark.parametrize(
    "closes",
    [
        [],
        [0.0, 100.0],
        [100.0, 0.0],
        [100.0, -5.0],
        [100.0, math.nan, 90.0],
        [math.inf, 90.0],
    ],
)
def test_an_unusable_series_is_refused(closes):
    with pytest.raises(ValueError):
        find_max_drawdown(closes)
