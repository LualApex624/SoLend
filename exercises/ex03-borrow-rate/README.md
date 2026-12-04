# Exercice 03 : le taux d'emprunt à kink

Phase 3. Difficulté : moyenne. Durée : environ 30 minutes.

## Énoncé

Le taux d'emprunt annuel dépend de l'utilisation U. La courbe a un coude, le **kink** :

```
si U <= kink : taux = base + U × slope1
sinon        : taux = base + kink × slope1 + (U − kink) × slope2
```

Écris la fonction qui calcule ce taux, avec ces règles :

* toutes les valeurs sont en **WAD** (`1,0` vaut `10^18`), y compris U ;
* la partie avant le kink et la partie après le kink sont **arrondies vers le haut, chacune séparément** ;
* tout résultat qui ne tient pas dans un `u128` rend `Err(MathError::Overflow)`, sans `panic`.

Exemple avec base 2 %, slope1 10 %, slope2 100 %, kink 80 % :

```
U = 40 % : 2 % + 40 % × 10 %                       = 6 %
U = 90 % : 2 % + 80 % × 10 % + 10 % × 100 %        = 20 %
```

## La signature

```rust
pub struct Curve { pub base: u128, pub slope1: u128, pub slope2: u128, pub kink: u128 }

pub fn borrow_rate(curve: &Curve, utilization: u128) -> Result<u128>
```

| Élément | Sens |
|---------|------|
| `curve.base` | Taux quand personne n'emprunte |
| `curve.slope1` | Pente appliquée à l'utilisation jusqu'au kink |
| `curve.slope2` | Pente appliquée à ce qui dépasse le kink |
| `curve.kink` | Utilisation à laquelle la pente change |
| `utilization` | U en WAD |
| Retour | Le taux annuel en WAD |

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::rate`, dont `RateCurve::borrow_rate` |
| `solend_math::WAD`, `MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex03-borrow-rate
```

Au départ, les 12 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : une seule formule suffit</summary>

Découpe U en deux morceaux : ce qui est sous le kink et ce qui est au dessus. Si U est sous le kink, que vaut le second morceau ? Si tu trouves la bonne découpe, tu n'as plus besoin de `if`.

</details>

<details>
<summary>Indice 2 : les outils de la bibliothèque standard</summary>

Regarde les méthodes `min` et `saturating_sub` des entiers. Chaque morceau multiplié par sa pente donne un nombre à l'échelle WAD au carré : il faut revenir à l'échelle WAD.

</details>

<details>
<summary>Indice 3 : les débordements</summary>

`mul_div` gère le produit sur 256 bits et signale un résultat trop grand : propage son erreur avec `?`. Pour la somme finale, utilise `checked_add` et transforme `None` en `MathError::Overflow` avec `ok_or`.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-3-interest`) : `crates/solend-math/src/rate.rs`, lignes 27 à 37. La structure `RateCurve` est aux lignes 8 à 25.
