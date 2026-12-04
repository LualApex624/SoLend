//! Runs Anchor account validation natively, on account views built here.
//! The expected address and bump were computed apart from Anchor, in Python.

use anchor_lang::{error::Error, prelude::*, system_program};
use ex06_account_constraint::{CloseLenderPosition, LenderPosition, Pool, ID};

const OWNER: Pubkey = Pubkey::new_from_array([1; 32]);
const POOL: Pubkey = Pubkey::new_from_array([2; 32]);
const STRANGER: Pubkey = Pubkey::new_from_array([3; 32]);
const OTHER_POOL: Pubkey = Pubkey::new_from_array([4; 32]);
/// PDA of ("lender", POOL, OWNER).
const POSITION: Pubkey = pubkey!("HqwFPzGxhdZcDJBXy2zJxN8uWuUDp3i9upy5JA6Jeeyn");
const BUMP: u8 = 254;

/// One valid request, ready to be altered one field at a time.
struct Request {
    signer: Pubkey,
    has_signed: bool,
    pool: Pubkey,
    address: Pubkey,
    writable: bool,
    program: Pubkey,
    shares: u128,
    stored_bump: u8,
}

impl Request {
    fn valid() -> Self {
        Self {
            signer: OWNER,
            has_signed: true,
            pool: POOL,
            address: POSITION,
            writable: true,
            program: ID,
            shares: 0,
            stored_bump: BUMP,
        }
    }

    fn validate(self) -> Result<CloseLenderPosition<'static>> {
        let position = LenderPosition {
            pool: POOL,
            owner: OWNER,
            shares: self.shares,
            bump: self.stored_bump,
        };
        let accounts = vec![
            view(
                self.signer,
                self.has_signed,
                true,
                system_program::ID,
                Vec::new(),
            ),
            view(self.pool, false, false, ID, encode(&Pool { mint: OWNER })),
            view(
                self.address,
                false,
                self.writable,
                self.program,
                encode(&position),
            ),
        ];
        let mut remaining: &'static [AccountInfo<'static>] = Box::leak(accounts.into_boxed_slice());
        CloseLenderPosition::try_accounts(
            &ID,
            &mut remaining,
            &[],
            &mut Default::default(),
            &mut Default::default(),
        )
    }
}

fn encode(state: &impl AccountSerialize) -> Vec<u8> {
    let mut data = Vec::new();
    state.try_serialize(&mut data).unwrap();
    data
}

/// Leaking keeps lifetimes out of the way, which is fine in a short test.
fn view(
    key: Pubkey,
    is_signer: bool,
    is_writable: bool,
    owner: Pubkey,
    data: Vec<u8>,
) -> AccountInfo<'static> {
    AccountInfo::new(
        Box::leak(Box::new(key)),
        is_signer,
        is_writable,
        Box::leak(Box::new(1_000_000_000)),
        Box::leak(data.into_boxed_slice()),
        Box::leak(Box::new(owner)),
        false,
    )
}

fn assert_refused(request: Request, expected: &str) {
    match request.validate() {
        Ok(_) => panic!("expected {expected}, the accounts were accepted"),
        Err(Error::AnchorError(error)) => assert_eq!(error.error_name, expected),
        Err(other) => panic!("expected {expected}, got {other:?}"),
    }
}

#[test]
fn the_owner_of_an_empty_position_is_accepted() {
    let accounts = Request::valid().validate().expect("a valid request");

    assert_eq!(accounts.position.owner, OWNER);
    assert_eq!(accounts.position.pool, POOL);
}

#[test]
fn a_position_that_still_holds_shares_is_refused() {
    let request = Request {
        shares: 1,
        ..Request::valid()
    };

    assert_refused(request, "PositionNotEmpty");
}

#[test]
fn a_stranger_cannot_use_someone_elses_position() {
    let request = Request {
        signer: STRANGER,
        ..Request::valid()
    };

    assert_refused(request, "ConstraintSeeds");
}

#[test]
fn a_position_cannot_be_presented_with_another_pool() {
    let request = Request {
        pool: OTHER_POOL,
        ..Request::valid()
    };

    assert_refused(request, "ConstraintSeeds");
}

#[test]
fn a_well_formed_position_at_a_chosen_address_is_refused() {
    let request = Request {
        address: Pubkey::new_from_array([9; 32]),
        ..Request::valid()
    };

    assert_refused(request, "ConstraintSeeds");
}

#[test]
fn the_address_is_checked_with_the_stored_bump() {
    let request = Request {
        stored_bump: BUMP - 1,
        ..Request::valid()
    };

    assert_refused(request, "ConstraintSeeds");
}

#[test]
fn a_read_only_position_is_refused() {
    let request = Request {
        writable: false,
        ..Request::valid()
    };

    assert_refused(request, "ConstraintMut");
}

#[test]
fn an_owner_who_did_not_sign_is_refused() {
    let request = Request {
        has_signed: false,
        ..Request::valid()
    };

    assert_refused(request, "AccountNotSigner");
}

#[test]
fn a_position_owned_by_another_program_is_refused() {
    let request = Request {
        program: system_program::ID,
        ..Request::valid()
    };

    assert_refused(request, "AccountOwnedByWrongProgram");
}
