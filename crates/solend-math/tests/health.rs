use solend_math::{
    fixed::Rounding,
    health::{borrow_limit, health_factor, value, Asset, Price},
    MathError, WAD,
};

const USDC: u64 = 1_000_000;
const SOL: u64 = 1_000_000_000;

/// SOL quoted in the Pyth scale, with a confidence of 0.1% of the price.
fn sol(dollars: u64) -> Asset {
    Asset {
        price: Price::from_oracle(dollars * 100_000_000, dollars * 100_000, -8).unwrap(),
        decimals: 9,
    }
}

fn usdc() -> Asset {
    Asset {
        price: Price::from_oracle(100_000_000, 100_000, -8).unwrap(),
        decimals: 6,
    }
}

#[test]
fn an_oracle_quote_is_scaled_to_eighteen_decimals() {
    let price = sol(150).price;

    assert_eq!(price.mid, 150 * WAD);
    assert_eq!(price.lower(), 149_850_000_000_000_000_000);
    assert_eq!(price.upper(), Ok(150_150_000_000_000_000_000));
}

#[test]
fn a_positive_exponent_multiplies_the_quote() {
    assert_eq!(Price::from_oracle(3, 0, 2).unwrap().mid, 300 * WAD);
}

#[test]
fn quotes_that_do_not_fit_the_scale_are_refused() {
    assert_eq!(Price::from_oracle(1, 0, -19), Err(MathError::Overflow));
    assert_eq!(
        Price::from_oracle(u64::MAX, 0, 12),
        Err(MathError::Overflow)
    );
    assert_eq!(Price::from_oracle(1, 0, i32::MAX), Err(MathError::Overflow));
}

#[test]
fn the_lower_price_never_goes_below_zero() {
    assert_eq!(Price::from_oracle(1, 2, 0).unwrap().lower(), 0);
}

#[test]
fn valuation_rounds_in_the_requested_direction() {
    assert_eq!(value(1, 15, 1, Rounding::Down), Ok(1));
    assert_eq!(value(1, 15, 1, Rounding::Up), Ok(2));
}

#[test]
fn the_borrow_limit_uses_prices_that_disfavour_the_borrower() {
    // 100 SOL at 149.85, times 70%, divided by a USDC at 1.001.
    assert_eq!(
        borrow_limit(100 * SOL, &sol(150), 7_000, &usdc()),
        Ok(10_479_020_979)
    );
}

#[test]
fn an_asset_with_no_loan_to_value_backs_nothing() {
    assert_eq!(borrow_limit(100 * SOL, &sol(150), 0, &usdc()), Ok(0));
}

#[test]
fn a_limit_beyond_the_token_range_saturates() {
    let dust = Asset {
        price: Price::from_oracle(1, 0, -18).unwrap(),
        decimals: 12,
    };
    assert_eq!(
        borrow_limit(u64::MAX, &sol(150), 7_000, &dust),
        Ok(u64::MAX)
    );
}

#[test]
fn the_health_factor_uses_mid_prices() {
    // 15 000 dollars of SOL at an 80% threshold against 8 000 dollars of USDC.
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 8_000, 8_000 * USDC, &usdc()),
        Ok(Some(15 * WAD / 10))
    );
}

#[test]
fn the_health_factor_drops_below_one_after_a_price_fall() {
    assert_eq!(
        health_factor(100 * SOL, &sol(78), 8_000, 6_440_806_274, &usdc()),
        Ok(Some(968_822_804_869_848_814))
    );
}

#[test]
fn a_position_without_debt_has_no_health_factor() {
    assert_eq!(
        health_factor(100 * SOL, &sol(150), 8_000, 0, &usdc()),
        Ok(None)
    );
}

#[test]
fn a_zero_debt_price_cannot_set_a_limit() {
    let free = Asset {
        price: Price::from_oracle(0, 0, -8).unwrap(),
        decimals: 6,
    };
    assert_eq!(
        borrow_limit(100 * SOL, &sol(150), 7_000, &free),
        Err(MathError::DivisionByZero)
    );
}
