# Exercice 02 : le taux d'utilisation

Phase 3. Difficulté : facile. Durée : environ 15 minutes.

## Énoncé

L'**utilisation** d'un pool est la part des fonds qui est prêtée :

```
U = emprunts / (liquidités + emprunts)
```

Écris la fonction qui la calcule, avec ces règles :

* le résultat est en **WAD** : `1,0` (100 %) vaut `10^18` ;
* il est **arrondi vers le haut** (ADR 0004) ;
* un pool sans dette a une utilisation nulle, même s'il est complètement vide ;
* les deux montants sont des `u64` quelconques : leur somme peut dépasser un `u64`.

Exemple : 2 000 USDC de liquidités et 8 000 USDC d'emprunts donnent 80 %, soit `800_000_000_000_000_000`.

## La signature

```rust
pub fn utilization(cash: u64, borrows: u64) -> Result<u128>
```

| Élément | Sens |
|---------|------|
| `cash` | Liquidités du pool, en unités de base du token |
| `borrows` | Emprunts totaux, dans la même unité |
| Retour | `Ok(U en WAD)`, ou une `MathError` |

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::rate`, dont `rate::utilization` |
| `solend_math::WAD`, `MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex02-utilization
```

Au départ, les 8 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : le cas particulier d'abord</summary>

Que vaut la formule quand le pool est totalement vide ? Traite le cas sans dette avant toute division.

</details>

<details>
<summary>Indice 2 : la somme</summary>

Additionner deux `u64` peut déborder. Convertis chaque montant dans un type plus large avant d'additionner (`u128::from`).

</details>

<details>
<summary>Indice 3 : la division</summary>

La formule a la forme `a × b / dénominateur`. `mul_div` fait exactement cela et te demande le sens de l'arrondi. Il reste à choisir `a` et `b` pour que le résultat soit à l'échelle WAD.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-3-interest`) : `crates/solend-math/src/rate.rs`, lignes 39 à 46. Les tests de l'application sont dans `crates/solend-math/tests/rate.rs`, lignes 13 à 31.
