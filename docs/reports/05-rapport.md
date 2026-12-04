# Rapport de la phase 5 : collatéral et oracle

## Fait

* Compte `BorrowPosition` et instructions `open_borrow_position`, `deposit_collateral`, `withdraw_collateral`, `close_borrow_position`.
* Module `program::oracle` : seule porte d'entrée d'un prix, avec une erreur nommée par règle.
* Module `program::solvency` : la règle de LTV, que l'emprunt réutilisera.
* Instruction `update_risk_config` avec bornes, baisse du seuil limitée à 5 points et une heure entre deux baisses.
* `demo_oracle` : `create_price` et `set_price`, au format Pyth `PriceUpdateV2`.
* Module `solend_math::health` : valeur en dollars, limite d'emprunt, Health Factor.

## Décisions prises

* La limite d'emprunt est calculée comme un montant maximal en unités du token emprunté. La comparaison avec la dette est exactement équivalente à une comparaison en dollars et sert aussi à l'interface.
* Un retrait de collatéral sans dette ne lit aucun prix et n'est bloqué par aucune pause.
* `initialize_market` refuse désormais la clé nulle comme programme d'oracle.

## Tests

| Commande | Résultat |
|----------|----------|
| `cargo test -p solend-math --test health` | 12 tests, vus en échec avant le code, puis réussis |
| `cargo test --test collateral` | 14 tests, 14 réussis |
| `cargo test --test oracle` | 12 tests, 12 réussis |
| `cargo test --test risk_config` | 6 tests, 6 réussis |
| `./scripts/check.sh` | réussi (97 tests Rust) |

Les tests d'intégration ont été écrits avant le programme mais n'ont pas été exécutés en échec : ils ne pouvaient pas compiler sans les types.

Cinq tests de calcul ont aussi été ajoutés pour les arrondis et la composition des intérêts, après une relecture des guides qui montrait que ces erreurs passaient inaperçues.

## Limites

* `borrow` n'existant pas encore, les tests créent la dette en écrivant directement l'état des comptes. La phase 6 les fera passer par l'instruction.
* En mode Pyth sans compte de prix fixé, un utilisateur peut choisir la mise à jour la plus favorable des dernières secondes (voir l'ADR 0003).
* Les prix réels de Pyth sur Devnet ne sont pas branchés : la démonstration utilise `demo_oracle`.

## Suite

Phase 6 : emprunt et remboursement.
