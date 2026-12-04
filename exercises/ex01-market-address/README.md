# Exercice 01 : retrouver l'adresse d'un marché

Phase 2. Difficulté : facile. Durée : environ 20 minutes.

## Énoncé

Un `Market` est rangé dans une **PDA** (*Program Derived Address*) : une adresse calculée à partir d'un programme et de graines (*seeds*), sans clé privée. N'importe qui doit pouvoir la recalculer sans interroger le réseau.

Écris la fonction qui retrouve l'adresse d'un marché et son bump. Elle doit respecter les règles du protocole :

* l'adresse dit de quel genre de compte il s'agit (un marché, et pas un pool) ;
* elle dépend de la personne qui a créé le marché ;
* un même créateur peut posséder plusieurs marchés, numérotés par `market_id` ;
* le bump rendu est le bump canonique.

## La signature

```rust
pub fn market_address(program_id: &Pubkey, creator: &Pubkey, market_id: u16) -> (Pubkey, u8)
```

| Élément | Sens |
|---------|------|
| `program_id` | Le programme qui possède l'adresse. `SOLEND_ID` est fourni |
| `creator` | La clé publique du créateur du marché |
| `market_id` | Le numéro du marché pour ce créateur, sur 16 bits |
| Retour | Le couple (adresse, bump) |

## Interdits

* N'ajoute pas de dépendance vers `programs/solend` ou `anchor-lang`.
* N'écris pas les adresses attendues des tests dans ta fonction.
* Ne copie pas la solution depuis le code de l'application avant d'avoir essayé.

La seule fonction utile vient de la crate `solana-pubkey`, déjà déclarée.

## Lancer les tests

Depuis la racine du dépôt :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex01-market-address
```

Au départ, les 7 tests échouent à cause du `todo!()`. Modifie seulement `src/lib.rs`, puis supprime la ligne `#![allow(unused_variables)]`.

## Indices

<details>
<summary>Indice 1 : les graines</summary>

Ouvre le tableau des comptes de `docs/architecture.md`, ligne `Market`. Il y a trois graines et leur ordre compte. La première est un texte fixe qui nomme le genre de compte.

</details>

<details>
<summary>Indice 2 : tout transformer en octets</summary>

Chaque graine est une tranche d'octets (`&[u8]`). Un texte fixe s'écrit avec un littéral d'octets (`b"..."`). Une `Pubkey` offre `as_ref()`. Un entier offre deux conversions en octets : le tableau d'architecture précise laquelle est attendue.

</details>

<details>
<summary>Indice 3 : la fonction à appeler</summary>

`Pubkey::find_program_address` prend une tranche de graines (`&[&[u8]]`) et l'identifiant du programme. Elle rend directement le couple (adresse, bump canonique). Utilise le `program_id` reçu en paramètre, pas la constante.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-3-interest`) :

* `programs/solend/tests/common/mod.rs`, lignes 81 à 91 (fonction `market_address`) : la dérivation côté client ;
* `programs/solend/src/instructions/market.rs`, lignes 10 à 16 (structure `InitializeMarket`) : la même règle vérifiée par le programme ;
* `programs/solend/src/state/market.rs`, ligne 3 : le préfixe.
