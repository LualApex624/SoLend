# Exercice 17 : trouver la vérification de compte oubliée

Phase 9. Difficulté : moyenne. Durée : environ 40 minutes.

## Énoncé

Sur Solana, c'est l'appelant qui choisit les comptes d'une instruction. Le programme ne peut leur faire confiance qu'après les avoir vérifiés. La revue de sécurité de la phase 9 a essayé un par un des comptes qui **ressemblent** aux bons.

`src/lib.rs` contient une version réduite, en Rust ordinaire, de quatre validations : `check_repay`, `check_borrow`, `check_withdraw_collateral` et `check_liquidate`. Chacune fait déjà presque tout. Chacune a **oublié une chose**, et se termine par un appel à une fonction `forgotten_in_...` contenant `todo!()`.

Ton travail, pour chaque instruction :

1. lis les vérifications présentes, puis la liste des comptes de la structure ;
2. **avant d'ouvrir les tests**, écris sur une feuille l'attaque que tu imagines : quel compte tu remplaces, par quoi, et ce que tu y gagnes ;
3. écris dans `forgotten_in_...` la vérification qui l'arrête, avec le bon refus.

L'oubli peut porter sur un compte ou sur un lien entre deux comptes. Compare les quatre fonctions entre elles : ce que l'une vérifie peut manquer à une autre.

Une vérification en trop est aussi un défaut. Une personne doit pouvoir rembourser la dette d'une autre, et un emprunteur envoyer ses tokens où il veut. Certains tests y veillent.

## Les règles du monde

* `address` désigne le compte. Un coffre légitime est celui dont l'adresse est enregistrée dans son pool.
* `owner_program` est le seul programme qui a pu écrire les données. Les données d'un autre programme peuvent dire n'importe quoi.
* Une position n'a de sens qu'avec les deux pools qu'elle nomme.
* Un pool appartient à un seul marché, et le marché nomme le programme dont on croit les prix.
* `Wallet::has_signed` et `Position::owner` désignent des personnes. `Account::owner_program` désigne un programme.

## Quel refus rendre

| Constat | Refus |
|---------|-------|
| Un compte a été écrit par un autre programme que l'attendu | `AccountOwnedByWrongProgram` |
| Une adresse enregistrée dans un compte diffère de celle du compte présenté | `ConstraintHasOne` |
| La position et les pools présentés ne vont pas ensemble | `PoolMismatch` |

La fonction `require` et les types sont fournis. Modifie seulement les quatre fonctions `forgotten_in_...`.

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex17-missing-account-check
```

Au départ, 14 tests échouent à cause des `todo!()` et 5 réussissent déjà : ils portent sur des vérifications présentes. Quand tout est écrit, supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : une méthode d'inventaire</summary>

Pour chaque instruction, fais un tableau avec une ligne par compte et trois questions. Qui a écrit ses données ? Son adresse est elle imposée par un autre compte déjà vérifié ? Ses champs concordent ils avec les autres comptes ? Une case vide est ton suspect. Les wallets n'ont que la question de la signature.

</details>

<details>
<summary>Indice 2 : où regarder</summary>

Les quatre oublis sont différents. Dans le remboursement, suis l'argent : où arrive t il ? Dans l'emprunt, cherche un compte présent dans la structure que rien ne relie aux autres. Dans le retrait de collatéral, relis qui a écrit chaque compte. Dans la liquidation, compare avec la manière dont l'emprunt relie la position à ses pools.

</details>

<details>
<summary>Indice 3 : la forme des réponses</summary>

Chaque fonction tient en un appel : soit `require(a == b, Refusal::...)`, soit la fonction `written_by` déjà fournie. Dans l'emprunt, le même lien vaut pour les deux pools : regarde comment une autre instruction l'écrit en une seule condition avec `&&`.

</details>

## Où voir la solution de l'application

Dans le vrai programme, Anchor écrit la plupart de ces vérifications à partir des attributs `#[account(...)]` et des types des comptes. Après ton essai (numéros de ligne relevés au tag `phase-9-security`) :

* `programs/solend/src/instructions/loan.rs`, lignes 12 à 41 (`Borrow`) et 73 à 90 (`Repay`) ;
* `programs/solend/src/instructions/collateral.rs`, lignes 57 à 86 (`WithdrawCollateral`) : le type `Account<'info, BorrowPosition>` porte aussi une vérification ;
* `programs/solend/src/instructions/liquidation.rs`, lignes 13 à 52 (`Liquidate`) ;
* `programs/solend/tests/security.rs`, lignes 63 à 166 : les mêmes attaques contre le programme réel.
