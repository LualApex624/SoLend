# Exercice 05 : convertir un dépôt en parts

Phase 4. Difficulté : facile à moyenne. Durée : environ 20 minutes.

## Énoncé

Un prêteur dépose des tokens dans un pool et reçoit des **parts**. Le nombre de parts dépend de ce que vaut déjà le pool. Pour rendre les manipulations de prix non rentables, la formule ajoute des parts et un actif **virtuels** (ADR 0001) :

```
parts = floor( montant × (total_shares + VIRTUAL_SHARES) / (total_assets + VIRTUAL_ASSETS) )
```

Écris la fonction qui calcule ces parts, avec ces règles :

* le résultat est **arrondi vers le bas** : le déposant ne reçoit jamais plus que sa mise ;
* le produit du numérateur peut dépasser 128 bits sans que le résultat final les dépasse ;
* tout dépassement réel rend `Err(MathError::Overflow)`, sans `panic` ;
* la fonction accepte un résultat nul (c'est le programme qui refuse ensuite un tel dépôt).

Exemple : un dépôt de 10 000 USDC (`10_000_000_000` unités) dans un pool vide donne `10_000_000_000_000_000` parts.

## La signature

```rust
pub fn shares_for_deposit(amount: u64, total_shares: u128, total_assets: u64) -> Result<u128> {
    todo!()
}
```

| Élément | Sens |
|---------|------|
| `amount` | Montant déposé, en unités de base |
| `total_shares` | Parts déjà émises par le pool |
| `total_assets` | Actifs des prêteurs avant le dépôt, en unités de base |
| Retour | Les parts à émettre, ou une `MathError` |

Les constantes `VIRTUAL_SHARES` et `VIRTUAL_ASSETS` sont fournies dans `src/lib.rs`.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::fixed::mul_div` et `Rounding` | tout le module `solend_math::shares`, dont `shares_for_deposit` |
| `solend_math::MathError`, `Result` | les nombres à virgule flottante (`f32`, `f64`) |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex05-deposit-shares
```

Au départ, les 11 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : la forme de la formule</summary>

C'est un produit suivi d'une division. Repère quels sont les deux facteurs, quel est le dénominateur, et dans quel sens arrondir.

</details>

<details>
<summary>Indice 2 : élargir avant d'ajouter</summary>

`total_assets` est un `u64` qui peut valoir son maximum. Convertis le en `u128` **avant** d'ajouter l'actif virtuel. `total_shares` est déjà un `u128` : son addition peut déborder, elle doit donc être vérifiée.

</details>

<details>
<summary>Indice 3 : les outils</summary>

Utilise `checked_add` puis `ok_or(MathError::Overflow)?` pour les parts, `u128::from` pour les `u64`, et passe le tout à `mul_div` avec `Rounding::Down`. Cette fonction calcule sur 256 bits et signale elle même un résultat trop grand.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-4-lending-pool`) :

* `crates/solend-math/src/shares.rs`, lignes 9 à 20 et 43 à 47 : la conversion ;
* `programs/solend/src/state/pool.rs`, lignes 96 à 126 (`Pool::deposit`) : les refus qui l'entourent ;
* `crates/solend-math/tests/shares.rs` : les tests de l'application.
