# Rapport de la phase 3 : taux d'intérêt

## Fait

Bibliothèque `solend-math` : `fixed` (produit puis division sur 256 bits, arrondi explicite), `rate` (utilisation, courbe à kink, taux prêteur), `interest` (accumulation par index et part des réserves), `debt` (dette normalisée et remboursement).

## Décisions prises

* `scaled_debt` porte 18 décimales de plus que l'unité de base. Juste après un emprunt à un index différent de 1, la dette peut dépasser le montant reçu d'une unité de base.
* L'utilisation et le taux d'emprunt sont arrondis vers le haut, le taux prêteur vers le bas.

## Tests

Écrits avant le code, constatés en échec (23 échecs sur des `todo!()`), puis réussis.

| Commande | Résultat |
|----------|----------|
| `cargo test -p solend-math` | 23 tests, 23 réussis |
| `./scripts/check.sh` | réussi |

Les valeurs attendues viennent du scénario chiffré, calculé à part en Python, et de calculs à la main.

## Écart avec les diagrammes

`RateCurve` et `Repayment` ont été ajoutés au diagramme de classes, et le module `interest` au tableau de l'architecture.

## Limites

Intérêt linéaire entre deux accumulations (ADR-0005). Les taux ne sont pas encore reliés à un compte : phase 4.

## Suite

Phase 4 : pool de prêt, dépôt, retrait, parts.
