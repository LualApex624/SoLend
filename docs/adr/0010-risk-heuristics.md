# ADR-0010 : note de risque et proposition de paramètres par règles lisibles

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Le moteur de risque doit transformer des prix en une proposition de LTV, de seuil et de bonus. Les données disponibles sont synthétiques et aucune donnée de liquidation n'existe.

## Décision

* Volatilité annualisée sur 365 jours à partir des rendements logarithmiques.
* Choc estimé sur 3 jours : le plus grand entre `2,326 × volatilité × racine(3/365)` et le quantile à 99 % des pertes observées sur 3 jours.
* Bonus fixé par la note de risque : 4 %, 5 %, 7 % ou 10 %.
* Seuil : `(1 − choc) / (1 + bonus)`, arrondi au pourcent inférieur.
* LTV : seuil moins la moitié du choc, avec au moins 5 points d'écart.
* Note de 0 à 100 : moyenne de la volatilité (saturée à 150 %) et du drawdown (saturé à 80 %).

## En clair

On demande : « si le prix chute autant que dans un mauvais cas sur trois jours, le collatéral couvre il encore la dette et le bonus ? ». Le seuil est la réponse, et le LTV laisse une marge en dessous.

Exemple : choc 19 %, bonus 5 %. Seuil `0,81 / 1,05 = 77 %`. LTV `77 − 10 = 67 %`.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Value at Risk par simulation de Monte Carlo | Plus riche, tient compte des queues | Beaucoup d'hypothèses invisibles, difficile à vérifier à la main |
| Modèle calibré sur des liquidations passées | Plus réaliste | Aucune donnée disponible |
| Seulement la loi normale | Une seule formule | Sous estime les chutes brutales |
| Paramètres choisis à la main | Aucun code | Ni reproductible ni testable |

## Conséquences

* Les constantes (horizon, quantile, bonus) sont des choix de politique, à contester librement.
* Une proposition n'est jamais appliquée seule : voir [ADR-0008](0008-governance-and-risk-bounds.md).
