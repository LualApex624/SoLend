# Exercice 11 : le calcul d'une liquidation

Phase 7. Difficulté : difficile. Durée : environ 45 minutes.

## Énoncé

La position de Bob n'est plus saine. Carol veut rembourser une partie de sa dette contre du collatéral. Combien peut elle payer, que reçoit elle, et quelle part de la dette est perdue ?

Écris la fonction pure qui répond à ces trois questions. Elle ne déplace aucun token.

### Les règles, dans l'ordre

1. **Santé.** Calcule le Health Factor aux prix centraux (`mid`). Sans dette, ou avec `HF >= 1`, rends `PositionHealthy`.
2. **Part remboursable.** Toute la dette si `HF < FULL_LIQUIDATION_HEALTH` (0,95), ou si `dette <= 2 × min_borrow` (ce produit ne doit pas déborder). Sinon, la moitié (`CLOSE_FACTOR_BPS`), arrondie vers le bas.
3. **Offre du liquidateur.** `repay` est le plus petit entre cette part et `max_repay`.
4. **Saisie.** En trois étapes, chacune arrondie **vers le bas** :

```
valeur remboursée = repay × prix de la dette / 10^décimales de la dette
valeur récompensée = valeur remboursée × (10 000 + bonus_bps) / 10 000
saisi             = valeur récompensée × 10^décimales du collatéral / prix du collatéral
```

5. **Collatéral insuffisant.** Si `saisi` dépasse le collatéral (même au delà de 64 ou 128 bits), on saisit **tout**, et `repay` est réduit au prix de tout le collatéral, bonus déduit, s'il est plus petit. Les trois étapes sont arrondies **vers le haut** :

```
valeur du collatéral = collatéral × prix du collatéral / 10^décimales du collatéral
valeur avant bonus   = valeur du collatéral × 10 000 / (10 000 + bonus_bps)
prix total           = valeur avant bonus × 10^décimales de la dette / prix de la dette
```

6. **Rien à faire.** Si `repay` ou `saisi` vaut zéro, rends `NothingToLiquidate`.
7. **Reste de la dette** (`dette − repay`) :
   * si tout le collatéral est saisi, ce reste est la **créance irrécouvrable** (`bad_debt`), même minuscule ;
   * sinon, un reste non nul et inférieur à `min_borrow` est refusé (`DustDebtRemaining`) ;
   * sinon `bad_debt` vaut zéro.

Les prix sont en **WAD** par token entier. Une erreur de calcul devient `QuoteError::Math` (par exemple une division par un prix nul).

### Un exemple

100 SOL de collatéral, dette de 6 440,806274 USDC, SOL à 78 $, seuil 80 %, bonus 5 %. Le HF vaut environ 0,9688 : la moitié est ouverte. Résultat attendu : `repay = 3_220_403_137`, `seize = 43_351_580_690`, `bad_debt = 0`.

## La signature

```rust
pub fn quote(input: &LiquidationInput) -> Result<LiquidationQuote, QuoteError> {
    todo!()
}
```

| Champ de `LiquidationInput` | Sens |
|-----------------------------|------|
| `debt` | Dette actuelle, intérêts compris, en unités de base |
| `collateral` | Collatéral de la position, en unités de base |
| `debt_asset`, `collateral_asset` | Prix en WAD et décimales (types de `solend_math::health`) |
| `threshold_bps`, `bonus_bps` | Seuil et bonus de liquidation du pool de collatéral |
| `min_borrow` | Dette minimale du pool de dette |
| `max_repay` | Le plus que le liquidateur accepte de payer |

Les types et les deux constantes sont fournis dans `src/lib.rs`.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::health::{health_factor, value, Asset, Price}` | tout le module `solend_math::liquidation` |
| `solend_math::fixed::mul_div` et `Rounding` | les nombres à virgule flottante (`f32`, `f64`) |
| `solend_math::BPS`, `WAD`, `MathError` | |

Le module `solend_math::health` contient la réponse des exercices 07 et 08 : appelle le sans l'ouvrir si tu ne les as pas faits.

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex11-liquidation-quote
```

Au départ, les 24 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : découper</summary>

Écris trois petites fonctions : la part remboursable, le collatéral dû pour un remboursement, et le prix de tout le collatéral. La fonction `quote` ne fait plus que les enchaîner. `health_factor` rend une `Option` : un seul `match` (ou `let ... else`) traite à la fois l'absence de dette et la position saine.

</details>

<details>
<summary>Indice 2 : la saisie trop grande</summary>

Garde la saisie souhaitée en `u128`, ou en `Option<u64>`, avant de la comparer au collatéral. Elle peut échouer de deux façons à « tenir » : `mul_div` rend `Err(MathError::Overflow)` à la dernière étape, ou son résultat dépasse un `u64`. Les deux veulent dire « plus que ce qu'il y a ». Les autres erreurs restent des erreurs.

</details>

<details>
<summary>Indice 3 : la fin de la fonction</summary>

`value` calcule la première étape de chaque série, `mul_div` les deux autres. Pour juger le reste, teste d'abord `seize == collatéral` : ce test vaut que la saisie ait été plafonnée ou qu'elle soit tombée pile sur tout le collatéral. La règle de poussière vient seulement dans la branche suivante. `saturating_mul` calcule le double de `min_borrow`.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-7-liquidation`) :

* `crates/solend-math/src/liquidation.rs`, lignes 49 à 139 : le devis et ses trois fonctions ;
* `programs/solend/src/instructions/liquidation.rs`, lignes 54 à 134 : ce que le programme fait du devis ;
* `crates/solend-math/tests/liquidation.rs` : les tests de l'application.
