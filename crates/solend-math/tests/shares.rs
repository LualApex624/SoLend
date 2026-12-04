use solend_math::shares::{assets_for_shares, shares_for_deposit, shares_for_withdrawal};

const USDC: u64 = 1_000_000;
const SHARES: u128 = 10_000_000_000_000_000;
const ASSETS: u64 = 10_355_068_493;

#[test]
fn the_first_deposit_gets_a_million_shares_per_base_unit() {
    assert_eq!(shares_for_deposit(10_000 * USDC, 0, 0), Ok(SHARES));
}

#[test]
fn a_later_deposit_is_priced_after_interest_and_rounded_down() {
    assert_eq!(
        shares_for_deposit(1_000 * USDC, SHARES, ASSETS),
        Ok(965_710_657_229_767)
    );
}

#[test]
fn redeeming_rounds_down() {
    assert_eq!(assets_for_shares(SHARES, SHARES, ASSETS), Ok(ASSETS - 1));
}

#[test]
fn withdrawing_an_exact_amount_burns_shares_rounded_up() {
    assert_eq!(
        shares_for_withdrawal(1_000 * USDC, SHARES, ASSETS),
        Ok(965_710_657_229_768)
    );
}

#[test]
fn a_round_trip_never_creates_value() {
    for amount in [1, 7, 999, 1_000_003, 5_000 * USDC] {
        let shares = shares_for_deposit(amount, SHARES, ASSETS).unwrap();
        let back = assets_for_shares(shares, SHARES + shares, ASSETS + amount).unwrap();
        assert!(back <= amount, "{amount} came back as {back}");
    }
}

#[test]
fn an_inflated_share_price_barely_hurts_the_next_depositor() {
    // One base unit of shares facing 10 000 USDC of assets, the worst case of a donation.
    let (total_shares, total_assets) = (1_000_000, 10_000 * USDC + 1);
    let deposit = 10_000 * USDC;
    let shares = shares_for_deposit(deposit, total_shares, total_assets).unwrap();
    let back = assets_for_shares(shares, total_shares + shares, total_assets + deposit).unwrap();
    assert_eq!(shares, 1_999_999);
    assert_eq!(back, 9_999_997_500);
}
