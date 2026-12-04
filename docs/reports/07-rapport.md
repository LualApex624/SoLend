# Rapport de la phase 7 : liquidation

## Fait

* Module `solend_math::liquidation` : une seule fonction `quote` décide de la part remboursable, du collatéral saisi et de la créance irrécouvrable.
* Instruction `liquidate(max_repay, min_collateral_out)`.
* Effacement des créances irrécouvrables dans la même instruction : réserves d'abord, prêteurs ensuite, événement `BadDebtRealized`.
* Test de bout en bout `programs/solend/tests/scenario.rs`, avec les deux issues du jour 210.

## Décisions prises

* Le devis est du calcul pur, testable sans compte. Le programme se contente de vérifier les comptes, d'appliquer le devis et de déplacer les tokens.
* La poussière n'est jugée que s'il reste du collatéral. Sinon le reste est effacé.
* La saisie est arrondie vers le bas et le prix payé pour tout le collatéral vers le haut.

## Tests

| Commande | Résultat |
|----------|----------|
| `cargo test -p solend-math --test liquidation` | 9 tests, vus en échec avant le code, puis réussis |
| `cargo test --test liquidation` | 12 tests, 12 réussis |
| `cargo test --test scenario` | 2 tests, 2 réussis |
| `./scripts/check.sh` | réussi (139 tests Rust) |

Les tests d'intégration ont été écrits avant le programme mais n'ont pas été exécutés en échec. Au premier passage, un test sur la poussière a échoué parce que son prix menait à une créance irrécouvrable : c'est le test qui a été corrigé, pas le programme.

Le test `scenario` retrouve à l'unité de base près les montants de `workflow/01-workflow-complet.md`.

## Revue de sécurité de la phase

| Risque examiné | Protection |
|----------------|------------|
| Faux pool ou faux coffre | types Anchor, `has_one` et contrainte liant la position à ses deux pools |
| Liquidation sur un prix douteux | mêmes refus d'oracle que l'emprunt |
| Liquidation d'une position saine à cause de l'incertitude | prix central |
| Prix qui bouge avant exécution | `min_collateral_out` |
| Prise excessive | close factor, saisie plafonnée au collatéral |
| Liquidation bloquée par une pause | aucune pause ne la concerne |

## Limites

* Une liquidation exige d'apporter le token de dette : aucun prêt éclair n'est fourni.
* Si le collatéral restant vaut moins que le coût d'une transaction, personne n'a intérêt à solder la position. La créance reste alors comptée dans les actifs des prêteurs tant que personne n'agit.

## Suite

Phase 8 : moteur de risque Python.
