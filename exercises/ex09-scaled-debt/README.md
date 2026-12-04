# Exercice 09 : la dette normalisée

Phase 6. Difficulté : facile à moyenne. Durée : environ 25 minutes.

## Énoncé

Un pool peut avoir des milliers d'emprunteurs. Il ne peut pas ajouter les intérêts à chacun, seconde après seconde. Il tient donc un seul compteur, le **`borrow_index`**, et enregistre pour chaque position une **dette normalisée** qui ne bouge pas quand le temps passe (ADR 0005).

```
dette normalisée = montant × 10^36 / borrow_index
dette actuelle   = dette normalisée × borrow_index / 10^36
```

L'index est en **WAD** (`1,0` vaut `10^18`). La dette normalisée garde 18 décimales de plus que l'unité de base du token : à l'index 1, emprunter `5` unités enregistre `5 × 10^18`.

Écris les deux conversions, avec ces règles :

* quand une division ne tombe pas juste, le protocole ne doit **jamais perdre** la fraction : à toi de choisir le sens de l'arrondi, dans les deux fonctions ;
* les produits intermédiaires peuvent dépasser 128 bits sans que le résultat les dépasse ;
* un résultat trop grand pour son type rend `Err(MathError::Overflow)`, sans `panic` ;
* un index nul à l'enregistrement rend `Err(MathError::DivisionByZero)`.

Exemple : 8 000 USDC empruntés à l'index 1, relus quand l'index vaut `1_049_315_068_493_150_685`, font `8_394_520_548` unités, soit 8 394,520548 USDC.

## La signature

```rust
pub fn scaled_debt(amount: u64, borrow_index: u128) -> Result<u128> {
    todo!()
}

pub fn debt_amount(scaled: u128, borrow_index: u128) -> Result<u64> {
    todo!()
}
```

| Élément | Sens |
|---------|------|
| `amount` | Montant emprunté, en unités de base |
| `borrow_index` | Index du pool de dette, en WAD |
| `scaled` | Dette normalisée enregistrée dans la position (ou le total du pool) |
| Retour | La dette normalisée, ou la dette actuelle en unités de base |

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::debt` |
| `solend_math::WAD`, `MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex09-scaled-debt
```

Au départ, les 13 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : qui ne doit pas perdre ?</summary>

À l'emprunt, une dette enregistrée trop petite fait un cadeau à l'emprunteur. À la lecture, une dette lue trop petite aussi. Demande toi dans quel sens chaque division doit tomber.

</details>

<details>
<summary>Indice 2 : faire tenir les nombres</summary>

`10^36` tient dans un `u128`, mais `montant × 10^36` non. Coupe `10^36` en deux facteurs `WAD` : le montant multiplié par un `WAD` tient toujours dans un `u128`. L'autre facteur peut être confié à `mul_div`, qui calcule sur 256 bits.

</details>

<details>
<summary>Indice 3 : les deux appels</summary>

Les deux fonctions sont un appel à `mul_div` avec le même sens d'arrondi. Pour la lecture, le dénominateur est `WAD * WAD` et le résultat, un `u128`, doit passer par `u64::try_from` dont l'échec devient `MathError::Overflow`.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-6-borrowing`) :

* `crates/solend-math/src/debt.rs`, lignes 8 à 26 : les deux conversions ;
* `programs/solend/src/state/loan.rs`, lignes 12 à 35 (`Pool::borrow`) : leur usage à l'emprunt ;
* `crates/solend-math/tests/interest.rs`, lignes 11 à 24 : des tests de l'application.
