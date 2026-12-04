# Exercice 04 : faire avancer l'index d'intérêts

Phase 3. Difficulté : moyenne à difficile. Durée : environ 45 minutes.

## Énoncé

Un pool ne visite pas chaque emprunteur pour lui ajouter des intérêts. Il tient un seul compteur, l'**index d'emprunt** (`borrow_index`), qui vaut `1,0` au départ et grandit avec le temps.

Entre deux mises à jour, l'intérêt est simple :

```
croissance   = ceil( index × taux × secondes / (WAD × SECONDS_PER_YEAR) )
nouvel index = index + croissance
```

Écris la fonction qui calcule le nouvel index, avec ces règles :

* `borrow_index` et `annual_rate` sont en **WAD** (10 % vaut `10^17`) ;
* une année compte `SECONDS_PER_YEAR = 31 536 000` secondes ;
* la croissance est **arrondie vers le haut une seule fois**, à la toute fin : aucun résultat intermédiaire n'est arrondi ;
* tout dépassement rend `Err(MathError::Overflow)`, sans `panic`.

Exemple : index `1,0`, taux 10 %, 180 jours. La croissance vaut `10 % × 180 / 365 = 4,931507 %`, et le nouvel index vaut `1_049_315_068_493_150_685`.

Appelée plusieurs fois de suite, la fonction produit des intérêts composés : chaque appel part de l'index précédent.

## La signature

```rust
pub fn next_borrow_index(borrow_index: u128, annual_rate: u128, elapsed_secs: u64) -> Result<u128>
```

| Élément | Sens |
|---------|------|
| `borrow_index` | Index actuel, en WAD |
| `annual_rate` | Taux d'emprunt annuel en vigueur, en WAD |
| `elapsed_secs` | Secondes écoulées depuis la dernière mise à jour |
| Retour | Le nouvel index en WAD |

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::interest`, dont `accrue` |
| `solend_math::WAD`, `SECONDS_PER_YEAR`, `MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex04-interest-index
```

Au départ, les 10 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : où placer la division</summary>

Si tu calcules d'abord `taux × secondes / SECONDS_PER_YEAR`, le reste est perdu avant même d'utiliser l'index. Regroupe les multiplications d'un côté et les divisions de l'autre.

</details>

<details>
<summary>Indice 2 : adapter la formule à mul_div</summary>

`mul_div` accepte deux facteurs et un dénominateur. Un de ces facteurs peut être un produit déjà calculé, et le dénominateur aussi. Cherche quel produit tient sans risque dans un `u128` et lequel doit être vérifié.

</details>

<details>
<summary>Indice 3 : les deux vérifications</summary>

Multiplie `annual_rate` par les secondes avec `checked_mul`. Passe ensuite l'index et ce produit à `mul_div`, avec `WAD * SECONDS_PER_YEAR` comme dénominateur et l'arrondi vers le haut. Ajoute enfin la croissance à l'index avec `checked_add`.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-3-interest`) : `crates/solend-math/src/interest.rs`, fonction `accrue`, lignes 15 à 48. La partie qui concerne l'index est aux lignes 24 à 32 et 41 à 43. Le reste calcule les réserves.
