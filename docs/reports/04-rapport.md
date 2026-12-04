# Rapport de la phase 4 : pool de prêt

## Fait

* Comptes `Pool` et `LenderPosition`, coffres de liquidités et de collatéral.
* Instructions : `initialize_pool`, `update_rate_model`, `set_pause`, `collect_reserves`, `accrue_interest`, `open_lender_position`, `deposit`, `withdraw`, `close_lender_position`, plus le transfert d'administration et le responsable du risque.
* Module `solend_math::shares` avec parts virtuelles.

## Décisions prises

* La logique comptable est portée par des méthodes de `Pool` ; les instructions vérifient les comptes puis déplacent les tokens.
* La liste des récepteurs Pyth officiels est codée dans le programme. Tout autre programme d'oracle oblige à fixer le compte de prix.
* Un mint Token-2022 est rejeté par le type de compte lui même.

## Tests

| Commande | Résultat |
|----------|----------|
| `cargo test -p solend-math --test shares` | 6 tests, écrits et vus en échec avant le code, puis réussis |
| `cargo test --test lending_pool` | 12 tests, 12 réussis |
| `cargo test --test market` | 6 tests, 6 réussis |
| `./scripts/check.sh` | réussi (47 tests Rust, chiffre corrigé : la première version en annonçait 41) |

Les tests d'intégration ont été écrits avant le programme mais n'ont pas été exécutés en échec : ils ne pouvaient pas compiler sans les types.

Le test `a_donation_to_the_vault_does_not_move_the_share_price` couvre l'attaque par inflation.

## Limites

* Intérêts réellement perçus, manque de liquidités au retrait et encaissement des réserves ne seront testés de bout en bout qu'avec les emprunts (phase 6).
* Le rejet d'un mint Token-2022 n'a pas encore de test dédié.

## Suite

Phase 5 : collatéral et oracle.
