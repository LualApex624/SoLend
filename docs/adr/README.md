# Décisions d'architecture (ADR)

Chaque fichier note une décision : le problème, le choix retenu, une explication simple et les alternatives écartées. Tu peux contester n'importe laquelle : une décision remplacée passe au statut « remplacée » et pointe vers la nouvelle.

| ADR | Décision | Statut | Date |
|-----|----------|--------|------|
| [0001](0001-pool-shares-internal-accounting.md) | Parts de pool en comptabilité interne, protégées contre l'inflation | acceptée | 2026-12-04 |
| [0002](0002-isolated-positions.md) | Positions isolées : un collatéral, une dette | acceptée | 2026-12-04 |
| [0003](0003-pyth-oracle-and-price-validity.md) | Oracle Pyth, règles de validité des prix, oracle de démonstration | acceptée | 2026-12-04 |
| [0004](0004-fixed-point-and-rounding.md) | Virgule fixe à 18 décimales et sens des arrondis | acceptée | 2026-12-04 |
| [0005](0005-interest-index.md) | Intérêts accumulés par un index | acceptée | 2026-12-04 |
| [0006](0006-reserves-and-utilization.md) | Réserves comprises dans le Cash du calcul de U | acceptée | 2026-12-04 |
| [0007](0007-liquidation-and-bad-debt.md) | Close factor à 50 %, 100 % sous HF 0,95, perte constatée immédiatement | acceptée | 2026-12-04 |
| [0008](0008-governance-and-risk-bounds.md) | Deux rôles et des bornes codées dans le programme | acceptée | 2026-12-04 |
| [0009](0009-spl-token-only.md) | SPL Token classique uniquement | acceptée | 2026-12-04 |
| [0010](0010-risk-heuristics.md) | Note de risque et proposition de paramètres par règles lisibles | acceptée | 2026-12-04 |
| [0011](0011-minimum-after-change-and-filter-floors.md) | Minimum relevé, miette de collatéral et planchers des filtres de prix (complète 0003, 0007, 0008) | acceptée | 2026-12-04 |
| [0012](0012-minimum-agreed-at-borrow.md) | Le minimum de dette est celui accepté à l'emprunt (précise 0011) | acceptée | 2026-12-04 |
| [0013](0013-operator-commands.md) | Commandes opérateur : répétition par défaut, envoi confirmé à la main | acceptée | 2026-12-04 |
