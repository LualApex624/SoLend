# Exercice 08 : le Health Factor

Phase 5. Difficulté : moyenne. Durée : environ 30 minutes.

## Énoncé

Le **Health Factor** résume la santé d'une position d'emprunt. En dessous de 1, elle devient liquidable.

```
HF = valeur du collatéral × seuil de liquidation / valeur de la dette
```

Écris la fonction qui le calcule, avec ces règles :

* le résultat est en **WAD** (`1,0` vaut `10^18`) ;
* sans dette, il n'y a pas de Health Factor : rends `None`, sans regarder les prix ;
* les prix utilisés sont les prix **centraux** (`mid`), la confiance est ignorée ;
* la valeur du collatéral est arrondie vers le bas, la part retenue par le seuil aussi ;
* la valeur de la dette est arrondie **vers le haut** ;
* le rapport final est arrondi vers le bas ;
* un rapport trop grand pour un `u128` devient `u128::MAX` ;
* une dette dont la valeur est nulle rend `Err(MathError::DivisionByZero)`.

La valeur d'un montant s'obtient ainsi : `montant × mid / 10^décimales`.

Exemple : 100 SOL à 150 $, seuil 80 %, dette de 8 000 USDC à 1 $. `HF = 15 000 × 80 % / 8 000 = 1,5`, soit `1_500_000_000_000_000_000`.

## La signature

```rust
pub fn health_factor(
    collateral: u64,
    collateral_asset: &Asset,
    threshold_bps: u16,
    debt: u64,
    debt_asset: &Asset,
) -> Result<Option<u128>> {
    todo!()
}
```

| Élément | Sens |
|---------|------|
| `collateral`, `debt` | Montants en unités de base de chaque token |
| `collateral_asset`, `debt_asset` | Prix en WAD et décimales |
| `threshold_bps` | Seuil de liquidation en points de base (8 000 = 80 %) |
| Retour | `Ok(None)` sans dette, sinon `Ok(Some(HF en WAD))`, ou une `MathError` |

Les types `Price` et `Asset` sont fournis dans `src/lib.rs`.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::health`, dont `health_factor` et `value` |
| `solend_math::BPS`, `WAD`, `MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex08-health-factor
```

Au départ, les 13 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : le cas sans dette</summary>

Il se traite en premier, avant tout calcul. Un `return` anticipé évite aussi de diviser par une valeur de dette nulle.

</details>

<details>
<summary>Indice 2 : quatre appels</summary>

Quatre produits suivis d'une division : valeur du collatéral, part retenue par le seuil, valeur de la dette, rapport. Pour obtenir un rapport en WAD, multiplie par `WAD` avant de diviser par la valeur de la dette. Choisis le sens de chaque arrondi dans l'énoncé.

</details>

<details>
<summary>Indice 3 : le rapport trop grand</summary>

Seul le dernier appel doit saturer. Un `match` sur son résultat suffit : `Err(MathError::Overflow)` devient `u128::MAX`, les autres erreurs restent des erreurs.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-5-collateral-oracle`) :

* `crates/solend-math/src/health.rs`, lignes 50 à 58 (`value`) et 84 à 122 (`health_factor` et `saturating`) ;
* `crates/solend-math/tests/health.rs`, lignes 86 à 109 : les tests de l'application.
