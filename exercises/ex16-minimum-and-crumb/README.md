# Exercice 16 : le minimum de dette et la miette de collatéral

Phase 9. Difficulté : moyenne à difficile. Durée : environ 40 minutes.

## Énoncé

La revue de sécurité a trouvé deux défauts dans des règles qui paraissaient correctes, toutes deux liées à `min_borrow`, la plus petite dette d'un pool.

* **La miette.** Un liquidateur rembourse un cheveu de moins que ce qui achète tout le collatéral. Il reste quelques lamports sous une grosse dette. Comme il reste du collatéral, la perte n'est jamais constatée.
* **Le minimum relevé.** Le responsable du risque porte `min_borrow` au dessus de la dette de petits emprunteurs. Ils ne peuvent plus rembourser en partie, et leur dette entière s'ouvre à la liquidation.

Écris cinq petites fonctions qui ferment ces deux trous.

### 1. `applicable_minimum`

Le minimum du pool ne contraint qu'une dette qui **l'atteint déjà**. Pour une dette plus petite (le minimum a été relevé depuis), le minimum applicable vaut zéro.

### 2. `check_repayment`

L'emprunteur rembourse et sa dette passe de `debt_before` à `debt_after`. Il peut toujours tout rembourser. Sinon, ce qui reste doit atteindre `min_borrow`, **sauf** si la dette était déjà dessous : elle peut alors diminuer librement. Le refus est `DustDebtRemaining`.

### 3. `repayable`

La position a un Health Factor sous 1. La part remboursable en un appel vaut :

* toute la dette si le Health Factor est strictement sous `FULL_LIQUIDATION_HEALTH` (0,95) ;
* toute la dette si elle vaut au plus deux fois le minimum **applicable** ;
* sinon la moitié (`CLOSE_FACTOR_BPS`), arrondie vers le bas.

### 4. `debt_bought_by`

Combien de dette une quantité de collatéral permet elle de rembourser, bonus déduit ? Trois étapes, toutes arrondies **vers le haut** :

```
valeur du collatéral = collatéral × prix du collatéral / 10^décimales du collatéral
valeur avant bonus   = valeur du collatéral × 10 000 / (10 000 + bonus_bps)
dette                = valeur avant bonus × 10^décimales de la dette / prix de la dette
```

Les prix sont les prix centraux (`mid`), en **WAD** par token entier. Un résultat trop grand pour un `u64` devient `u64::MAX`.

### 5. `settle`

Une liquidation est déjà chiffrée : on connaît `repay` et `seize`. Il reste à l'accepter ou à la refuser.

1. Si **tout** le collatéral est saisi, elle est acceptée. La dette restante, même minuscule, est la créance irrécouvrable : rends la.
2. Sinon, si la dette est entièrement remboursée, elle est acceptée sans créance.
3. Sinon, la dette restante doit atteindre le minimum applicable (`DustDebtRemaining`).
4. Sinon, le collatéral **restant** doit permettre de rembourser au moins le minimum applicable (`DustCollateralRemaining`).
5. Sinon elle est acceptée, avec une créance nulle.

Le minimum applicable est celui de la dette **avant** l'appel.

### Un exemple

100 SOL à 50 dollars, dette de 6 440,806274 USDC, bonus 5 %, `min_borrow` 10 USDC. Tout le collatéral achète 4 761,904762 USDC de dette. En offrant 4 761,904761, Carol laisse 19 lamports sous 1 678,901513 USDC de dette : `DustCollateralRemaining`. En offrant 4 751,904761, elle laisse environ 0,21 SOL, qui achètent 10,000001 USDC : accepté.

## Les types

| Champ de `Liquidation` | Sens |
|------------------------|------|
| `debt` | Dette avant l'appel, intérêts compris, en unités de base |
| `repay` | Ce que le liquidateur paie, au plus `debt` |
| `collateral` | Collatéral de la position avant l'appel |
| `seize` | Collatéral saisi, au plus `collateral` |
| `min_borrow` | Dette minimale actuelle du pool de dette |
| `terms` | Les deux actifs et le bonus |

Les types `Terms`, `Liquidation`, `Refusal` et les deux constantes sont fournis dans `src/lib.rs`.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `solend_math::health::{value, Asset, Price}` | tout le module `solend_math::liquidation` |
| `solend_math::fixed::mul_div` et `Rounding` | les nombres à virgule flottante (`f32`, `f64`) |
| `solend_math::BPS`, `WAD`, `MathError` | |

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex16-minimum-and-crumb
```

Au départ, les 28 tests échouent à cause des `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : l'ordre d'écriture</summary>

Commence par `applicable_minimum`, une seule comparaison. Attention à sa borne : une dette égale au minimum l'atteint. `repayable` et `settle` l'appellent. `check_repayment` regarde la dette avant **et** la dette après.

</details>

<details>
<summary>Indice 2 : les pièges des bornes</summary>

Dans `repayable`, le double d'un minimum énorme dépasse un `u64` : il existe une multiplication qui plafonne au lieu de déborder. Dans `check_repayment`, écris d'abord la liste des cas acceptés (il y en a trois), puis refuse tout le reste.

</details>

<details>
<summary>Indice 3 : les outils</summary>

`value` calcule la première étape de `debt_bought_by`, `mul_div` les deux autres, la dernière avec `10^décimales` comme deuxième argument et le prix de la dette comme diviseur. `u64::try_from(...).unwrap_or(u64::MAX)` plafonne le résultat. Dans `settle`, des `return` anticipés suivent l'ordre des cinq règles, et le collatéral restant vaut `collateral - seize`.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-9-security`) :

* `crates/solend-math/src/liquidation.rs`, lignes 63 à 129 : le devis avec ses deux garde fous, et lignes 144 à 161 pour le prix d'une quantité de collatéral ;
* `programs/solend/src/state/loan.rs`, lignes 47 à 64 (`Pool::repay`) : la règle du remboursement ;
* `crates/solend-math/tests/liquidation.rs`, lignes 137 à 179, et les décisions dans l'[ADR 0011](../../docs/adr/0011-minimum-after-change-and-filter-floors.md).
