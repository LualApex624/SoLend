use solend_math::{
    fixed::{mul_div, Rounding},
    MathError,
};

#[test]
fn rounding_direction_is_explicit() {
    assert_eq!(mul_div(7, 3, 2, Rounding::Down), Ok(10));
    assert_eq!(mul_div(7, 3, 2, Rounding::Up), Ok(11));
}

#[test]
fn exact_divisions_ignore_the_direction() {
    assert_eq!(mul_div(6, 3, 2, Rounding::Up), Ok(9));
}

#[test]
fn the_intermediate_product_may_exceed_128_bits() {
    assert_eq!(mul_div(u128::MAX, 2, 4, Rounding::Down), Ok(u128::MAX / 2));
    assert_eq!(
        mul_div(u128::MAX, 2, 4, Rounding::Up),
        Ok(u128::MAX / 2 + 1)
    );
}

#[test]
fn a_result_above_128_bits_is_an_error() {
    assert_eq!(
        mul_div(u128::MAX, 2, 1, Rounding::Down),
        Err(MathError::Overflow)
    );
}

#[test]
fn dividing_by_zero_is_an_error() {
    assert_eq!(
        mul_div(1, 1, 0, Rounding::Down),
        Err(MathError::DivisionByZero)
    );
}
