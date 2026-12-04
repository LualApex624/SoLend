# Exercice 06 : écrire une contrainte de compte Anchor

Phase 4. Difficulté : moyenne. Durée : environ 30 minutes.

## Énoncé

Quand un prêteur ferme sa position, le programme rend le rent du compte. L'appelant choisit les comptes qu'il présente : sans contrainte, il pourrait désigner la position d'une autre personne, ou détruire une position qui contient encore des parts.

Dans `src/lib.rs`, la structure `CloseLenderPosition` est presque complète. Il manque la contrainte du compte `position`. Elle doit garantir :

* le compte sera modifiable ;
* son adresse est la PDA du protocole pour **ce** pool et **ce** signataire (préfixe `LENDER_SEED`) ;
* l'adresse est recalculée avec le **bump enregistré** dans la position ;
* la position ne contient plus aucune part, sinon l'erreur est `SolendError::PositionNotEmpty`.

## Le point de départ

```rust
#[derive(Accounts)]
pub struct CloseLenderPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub pool: Account<'info, Pool>,
    // Your turn: replace this placeholder with the real constraints.
    #[account(constraint = todo!("write the constraints of this account"))]
    pub position: Account<'info, LenderPosition>,
}
```

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| les mots clés de `#[account(...)]` | changer le type d'un champ, par exemple vers `UncheckedAccount` |
| `LENDER_SEED`, `SolendError`, les champs des comptes | ajouter une dépendance vers `programs/solend` |
| | modifier les tests |

## Comment les tests fonctionnent

Aucun programme n'est compilé pour la blockchain et aucune transaction n'existe. Chaque test fabrique des `AccountInfo` en mémoire, puis appelle `CloseLenderPosition::try_accounts`, la fonction qu'Anchor génère pour valider les comptes. L'adresse et le bump attendus ont été calculés à part, en Python.

Ces tests vérifient la **validation** des comptes. Le remboursement du rent a lieu à la fin d'une instruction : il n'est pas testé ici.

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex06-account-constraint
```

Le premier lancement télécharge et compile Anchor. Au départ, 7 tests échouent à cause du `todo!()` et 2 réussissent déjà : le signataire et le propriétaire du compte sont garantis par les types `Signer` et `Account`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unreachable_code, unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : une liste, pas une formule</summary>

Un seul attribut `#[account(...)]` peut porter plusieurs exigences séparées par des virgules. Reprends les quatre points de l'énoncé et cherche un mot clé pour chacun (le deuxième et le troisième vont ensemble).

</details>

<details>
<summary>Indice 2 : les graines et le bump</summary>

`seeds = [...]` accepte des tranches d'octets. La clé d'un compte de la structure s'obtient avec `.key().as_ref()`. Pour le bump, `bump` seul fait chercher le bump canonique, alors que `bump = ...` impose une valeur que tu peux lire dans le compte.

</details>

<details>
<summary>Indice 3 : la condition métier</summary>

`constraint = <condition> @ <erreur>` refuse la transaction avec l'erreur choisie quand la condition est fausse. La condition peut lire les champs de `position`. L'ordre des graines est : le préfixe, puis le pool, puis le propriétaire.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-4-lending-pool`) :

* `programs/solend/src/instructions/lender.rs`, lignes 103 à 116 (`CloseLenderPosition`), avec une exigence de plus pour rendre le rent ;
* même fichier, lignes 37 à 55 (`LenderAction`) : la même PDA vérifiée au dépôt et au retrait.
