//! Expected addresses were computed apart from the application code.

use ex01_market_address::{market_address, SOLEND_ID};
use solana_pubkey::Pubkey;

const CREATOR_A: Pubkey = Pubkey::new_from_array([1; 32]);
const CREATOR_B: Pubkey = Pubkey::new_from_array([2; 32]);

fn expected(address: &'static str, bump: u8) -> (Pubkey, u8) {
    (Pubkey::from_str_const(address), bump)
}

#[test]
fn derives_the_first_market_of_a_creator() {
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_A, 0),
        expected("CzVwfpcXtoci6jQRnNENvtn1hidiWYGRXfW5anGvUV9T", 255)
    );
}

#[test]
fn each_market_id_gets_its_own_address() {
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_A, 7),
        expected("CsNhXsFrXbwEDhTTfjBqB6aCnJgtoTNMgf4ipRvNG2m", 255)
    );
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_A, 8),
        expected("EZx9T53RLLA6wrrc7tDfx1XFhC3EYwU8XNgUcNqXbGkr", 255)
    );
}

#[test]
fn each_creator_gets_its_own_address() {
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_B, 7),
        expected("AAv6zzZRpGhzrL8x93WtBreB8EE3iwKRT5v2aFgZq5RF", 255)
    );
}

#[test]
fn the_market_id_uses_two_little_endian_bytes() {
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_A, 258),
        expected("4LV82aQVL1ZWHbUBXErrpGToCQ7Ng45Bub3a9dkTHiPV", 254)
    );
}

#[test]
fn the_largest_market_id_is_accepted() {
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_A, u16::MAX),
        expected("2eopd9VuL1cTCtQPvuseRoqMyVcsNF19yvtDVqZeGfvH", 253)
    );
}

#[test]
fn returns_the_canonical_bump() {
    assert_eq!(
        market_address(&SOLEND_ID, &CREATOR_A, 17),
        expected("CHoXMpSps6pDS3VPiVxAQD3i9GwkHdPnSf6Pp73e8u82", 249)
    );
}

#[test]
fn the_address_depends_on_the_program() {
    let other = Pubkey::from_str_const("38CVrSmnQGWNV9fgQAuc1yGLrtj6yQFFaWPWYGRRBTVk");
    assert_eq!(
        market_address(&other, &CREATOR_A, 7),
        expected("B2RdhJXxyBfDyhCmdkFNcEwRqnFTo2M2ZqEmBr4R9Nqb", 253)
    );
}
