# Exercice 07 : le montant maximal empruntable

Phase 5. Difficulté : moyenne. Durée : environ 35 minutes.

## Énoncé

Bob laisse un collatéral. Quel montant, au plus, peut il devoir dans l'autre token ?

Un prix d'oracle est donné avec un intervalle de confiance. Avant de prêter, chaque prix est pris du côté qui **défavorise l'emprunteur** : le collatéral au bas de l'intervalle, la dette au haut.

```
valeur du collatéral = collatéral × (prix bas) / 10^décimales du collatéral
dette maximale en $  = valeur du collatéral × ltv_bps / 10 000
limite en unités     = dette maximale en $ × 10^décimales de la dette / (prix haut)
```

avec `prix bas = mid − confidence` et `prix haut = mid + confidence`.

Règles :

* les prix et les valeurs en dollars sont en **WAD** (`1 $` vaut `10^18`) ;
* chacune des trois divisions arrondit **vers le bas** ;
* si la confiance dépasse le prix, le prix bas vaut zéro ;
* si la limite finale ne tient pas dans un `u64`, rends `u64::MAX` (même quand elle dépasse aussi 128 bits à la dernière division) ;
* si `mid + confidence` dépasse un `u128`, rends `Err(MathError::Overflow)` ;
* si le prix haut de la dette vaut zéro, rends `Err(MathError::DivisionByZero)`.

Exemple : 100 SOL (9 décimales) à `150,00 ± 0,15`, LTV 70 %, dette en USDC (6 décimales) à `1,000 ± 0,001`. La limite vaut `10_479_020_979` unités, soit 10 479,020979 USDC.

## La signature

```rust
pub fn borrow_limit(
    collateral: u64,
    collateral_asset: &Asset,
    ltv_bps: u16,
    debt_asset: &Asset,
) -> Result<u64> {
    todo!()
}
```

| Élément | Sens |
|---------|------|
| `collateral` | Quantité de collatéral, en unités de base |
| `collateral_asset` | Prix (`mid`, `confidence`) et décimales du collatéral |
| `ltv_bps` | LTV en points de base (7 000 = 70 %) |
| `debt_asset` | Prix et décimales du token emprunté |
| Retour | La plus grande dette permise, en unités de base du token emprunté |

Les types `Price` et `Asset` sont fournis dans `src/lib.rs`.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::health`, dont `borrow_limit`, `value`, `lower` et `upper` |
| `solend_math::BPS`, `WAD`, `MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex07-max-borrow
```

Au départ, les 12 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : trois étapes</summary>

Chaque ligne de la formule est un produit suivi d'une division, donc un appel à `mul_div`. Prépare d'abord les deux prix : une soustraction qui s'arrête à zéro, une addition vérifiée.

</details>

<details>
<summary>Indice 2 : les puissances de dix</summary>

`10u128.pow(u32::from(decimals))` donne l'échelle d'un token, sans risque ici pour des décimales raisonnables (12 au plus dans le protocole). Les points de base se divisent par `BPS`.

</details>

<details>
<summary>Indice 3 : la saturation</summary>

La dernière étape a deux façons de dépasser un `u64` : `mul_div` rend `Err(MathError::Overflow)`, ou bien son résultat est un `u128` trop grand pour `u64::try_from`. Traite les deux avec un `match`, et laisse passer les autres erreurs.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-5-collateral-oracle`) :

* `crates/solend-math/src/health.rs`, lignes 30 à 82 (`lower`, `upper`, `value`, `borrow_limit`), et la fonction `saturating` en fin de fichier ;
* `programs/solend/src/solvency.rs`, lignes 14 à 36 : l'usage de la limite par le programme.
