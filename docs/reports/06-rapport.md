# Rapport de la phase 6 : emprunt et remboursement

## Fait

* Instructions `borrow` et `repay`, comptabilité dans `programs/solend/src/state/loan.rs`.
* `repay` accepte n'importe quel payeur et `u64::MAX` pour solder la dette.
* Les tests de la phase 5 créent maintenant leur dette avec `borrow` au lieu d'écrire l'état des comptes.

## Décisions prises

* `repay` ne reçoit ni marché ni prix et n'est touché par aucune pause : sortir d'une dette demande le moins de conditions possible.
* Le plafond d'emprunt et la dette minimale sont vérifiés sur les montants arrondis vers le haut, donc du côté prudent.
* Un remboursement qui laisserait une dette sous `min_borrow` est refusé au lieu d'être réduit en silence.

## Tests

| Commande | Résultat |
|----------|----------|
| `cargo test --test borrowing` | 19 tests, 19 réussis |
| `./scripts/check.sh` | réussi (116 tests Rust) |

Les tests ont été écrits avant le code mais n'ont pas été exécutés en échec : ils ne pouvaient pas compiler sans les types.

Les chiffres à 180 jours (index, dette, actifs des prêteurs, réserves) sont ceux du scénario de `workflow/`.

## Limites

* Si le pool a prêté presque tous ses fonds, les prêteurs doivent attendre des remboursements ou de nouveaux dépôts. Le taux élevé au-delà du kink est la seule incitation.
* Une position sous-collatéralisée ne peut pas encore être liquidée.

## Suite

Phase 7 : liquidation et créances irrécouvrables.
