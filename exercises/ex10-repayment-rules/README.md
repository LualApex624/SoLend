# Exercice 10 : les règles du remboursement

Phase 6. Difficulté : moyenne. Durée : environ 35 minutes.

## Énoncé

Bob doit de l'argent et propose d'en rendre une partie, ou tout. Que prend le protocole, et que reste il de la dette ?

Écris la fonction qui applique ces règles, dans cet ordre :

1. une offre nulle est refusée (`ZeroAmount`) ;
2. une position sans dette ne peut rien rembourser (`NoDebt`) ;
3. si l'offre couvre la dette actuelle (arrondie vers le haut), on prend **seulement la dette** et la dette normalisée tombe à zéro ;
4. sinon on prend toute l'offre, et la dette normalisée diminue de `offre × 10^36 / borrow_index`. Choisis le sens de l'arrondi : l'emprunteur ne doit jamais effacer plus qu'il ne paie ;
5. s'il reste une dette, sa valeur actuelle doit valoir au moins `min_borrow`, sinon refus (`DustDebtRemaining`). Le montant offert n'est jamais réduit en silence ;
6. `total_scaled_debt` diminue d'autant, `cash` augmente du montant pris. Un dépassement dans un sens ou dans l'autre rend `Math(MathError::Overflow)`.

**En cas d'erreur, `loan` doit rester exactement comme avant.** Sur Solana, une erreur annule la transaction entière. Ici, personne ne le fait à ta place.

La fonction rend le montant que le payeur doit transférer.

Exemple : à l'index `1_049_315_068_493_150_685`, Bob doit `8_394_520_548` unités. S'il offre `2_000_000_000`, on prend tout et il lui reste `6_394_520_548`. S'il offre `u64::MAX`, on prend `8_394_520_548`.

## La signature

```rust
pub fn repay(
    loan: &mut Loan,
    offered: u64,
    borrow_index: u128,
    min_borrow: u64,
) -> Result<u64, RepayError> {
    todo!()
}
```

| Élément | Sens |
|---------|------|
| `loan.scaled_debt` | Dette normalisée de la position |
| `loan.total_scaled_debt` | Dette normalisée de tout le pool |
| `loan.cash` | Liquidités suivies par le pool, en unités de base |
| `offered` | Le plus que le payeur accepte de verser |
| `borrow_index` | Index déjà mis à jour, en WAD |
| `min_borrow` | Plus petite dette autorisée à rester, en unités de base |

Les types `Loan` et `RepayError` sont fournis dans `src/lib.rs`.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::debt::debt_amount` et `scaled_debt` | `solend_math::debt::repayment` et `Repayment` |
| `solend_math::fixed::mul_div` et `Rounding` | les nombres à virgule flottante (`f32`, `f64`) |
| `solend_math::WAD`, `MathError` | |

Si tu n'as pas encore fait l'[exercice 09](../ex09-scaled-debt/README.md), fais le d'abord : il porte sur les deux conversions autorisées ici.

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex10-repayment-rules
```

Au départ, les 16 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : calculer avant d'écrire</summary>

Sépare la fonction en deux temps. D'abord tu calcules, dans des variables locales, le montant pris et les trois nouvelles valeurs. Ensuite seulement, tu écris dans `loan`. Aucun refus ne doit arriver après la première écriture.

</details>

<details>
<summary>Indice 2 : deux cas, deux calculs</summary>

Quand l'offre couvre la dette, ne convertis rien : retire toute la dette normalisée, sinon une miette peut rester. Quand elle ne la couvre pas, une des fonctions autorisées arrondit dans le mauvais sens pour ce calcul. Relis la règle 4.

</details>

<details>
<summary>Indice 3 : les outils</summary>

La réduction partielle s'écrit avec `mul_div`, ses deux premiers arguments étant `offre × WAD` et `WAD`, et `Rounding::Down`. La poussière se juge avec `debt_amount` sur le reste. Pour les trois mises à jour, `checked_sub` et `checked_add` suivis de `ok_or(MathError::Overflow)?` : l'opérateur `?` convertit l'erreur en `RepayError` grâce au `From` fourni.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-6-borrowing`) :

* `crates/solend-math/src/debt.rs`, lignes 28 à 42 (`repayment`) : le partage de l'offre ;
* `programs/solend/src/state/loan.rs`, lignes 37 à 57 (`Pool::repay`) : les refus et la comptabilité ;
* `programs/solend/tests/borrowing.rs`, lignes 145 à 227 : les tests de l'application.
