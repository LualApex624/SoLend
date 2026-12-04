//! Expected values are literals computed apart from the application code.

use ex05_deposit_shares::shares_for_deposit;
use solend_math::MathError;

const USDC: u64 = 1_000_000;

#[test]
fn the_first_deposit_of_the_walkthrough() {
    assert_eq!(
        shares_for_deposit(10_000 * USDC, 0, 0),
        Ok(10_000_000_000_000_000)
    );
}

#[test]
fn an_empty_pool_gives_a_million_shares_per_base_unit() {
    assert_eq!(shares_for_deposit(1, 0, 0), Ok(1_000_000));
}

#[test]
fn a_deposit_after_interest_buys_fewer_shares() {
    assert_eq!(
        shares_for_deposit(1_000 * USDC, 10_000_000_000_000_000, 10_355_068_493),
        Ok(965_710_657_229_767)
    );
}

#[test]
fn inexact_divisions_round_down() {
    assert_eq!(shares_for_deposit(1, 0, 2), Ok(333_333));
}

#[test]
fn nothing_deposited_mints_nothing() {
    assert_eq!(
        shares_for_deposit(0, 10_000_000_000_000_000, 10_355_068_493),
        Ok(0)
    );
}

#[test]
fn a_deposit_too_small_for_the_share_price_mints_nothing() {
    assert_eq!(shares_for_deposit(1, 0, 1_000_000), Ok(0));
}

#[test]
fn an_inflated_share_price_still_mints_shares() {
    // One base unit worth of shares facing 10 000 USDC and one unit of assets.
    assert_eq!(
        shares_for_deposit(10_000 * USDC, 1_000_000, 10_000 * USDC + 1),
        Ok(1_999_999)
    );
}

#[test]
fn the_assets_plus_the_virtual_one_may_exceed_64_bits() {
    assert_eq!(shares_for_deposit(u64::MAX, 0, u64::MAX), Ok(999_999));
}

#[test]
fn the_intermediate_product_may_exceed_128_bits() {
    assert_eq!(
        shares_for_deposit(
            u64::MAX,
            1_000_000_000_000_000_000_000_000_000_000,
            u64::MAX
        ),
        Ok(999_999_999_999_999_999_945_790_891_375)
    );
}

#[test]
fn a_share_supply_near_the_limit_is_an_error() {
    assert_eq!(
        shares_for_deposit(1, u128::MAX, 0),
        Err(MathError::Overflow)
    );
}

#[test]
fn a_result_above_128_bits_is_an_error() {
    assert_eq!(
        shares_for_deposit(2, u128::MAX - 1_000_000, 0),
        Err(MathError::Overflow)
    );
}
