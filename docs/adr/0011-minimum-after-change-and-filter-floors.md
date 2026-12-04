# ADR-0011 : minimum relevé, miette de collatéral et planchers des filtres de prix

**Date** : 2026-12-04
**Statut** : acceptée, complète les ADR [0003](0003-pyth-oracle-and-price-validity.md), [0007](0007-liquidation-and-bad-debt.md) et [0008](0008-governance-and-risk-bounds.md). La règle du minimum est précisée par l'[ADR-0012](0012-minimum-agreed-at-borrow.md)

## Contexte

La revue de sécurité a montré trois façons de détourner des règles qui paraissaient correctes :

1. Un liquidateur pouvait laisser quelques lamports de collatéral sous une dette qu'ils ne pouvaient plus payer. La créance irrécouvrable n'était alors jamais constatée.
2. Un `min_borrow` relevé après coup interdisait tout remboursement partiel aux petits emprunteurs et ouvrait leur dette entière à la liquidation dès `HF < 1`.
3. Un âge de prix de 1 seconde ou une confiance de 0,01 % rendait presque tout prix irrecevable, ce qui arrêtait les liquidations.

## Décision

* **Minimum applicable** : `min_borrow` ne contraint qu'une dette qui l'atteint déjà. Pour une dette plus petite (le minimum a été relevé depuis), le minimum applicable vaut zéro.
* **Remboursement** : le reste doit atteindre `min_borrow`, sauf si la dette était déjà dessous. Elle peut alors diminuer librement.
* **Liquidation** : la fraction liquidable (close factor, petite dette) se calcule avec le minimum applicable.
* **Miette de collatéral** : après une liquidation partielle, le collatéral restant doit permettre de rembourser au moins le minimum applicable, bonus déduit. Sinon la transaction échoue avec `DustCollateralRemaining` : le liquidateur rembourse un peu plus (tout le collatéral part, la perte est constatée) ou un peu moins.
* **Planchers** : `max_price_age_secs` entre 30 et 300, `max_confidence_bps` entre 50 et 500.

## En clair

Exemple de la miette : 100 SOL à 50 dollars, dette de 6 440,81 USDC. Tout le collatéral vaut 4 761,90 USDC une fois le bonus déduit. Rembourser un millionième de moins laissait une poussière de SOL et environ 1 679 USDC de dette que personne ne paierait. Il faut maintenant soit tout prendre, soit laisser au moins de quoi rembourser 10 USDC (environ 0,21 SOL).

Exemple du minimum : une dette de 6 440 USDC avec `HF = 0,97` reste liquidable à moitié seulement, même si le responsable du risque porte ensuite `min_borrow` à un million.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Plafonner `min_borrow` dans le programme | Simple | Un bon plafond dépend des décimales et de la valeur du token, le programme ne les connaît pas en dollars |
| Interdire de relever `min_borrow` | Aucun cas particulier | Bloque un réglage légitime quand les coûts de liquidation montent |
| Constater la perte sous un seuil de collatéral, en laissant la miette au pool | Aucun refus | Retire du collatéral à l'emprunteur sans contrepartie et ajoute un transfert |
| Instruction séparée pour déclarer une créance perdue | Explicite | Quelqu'un doit payer des frais pour l'appeler, la perte traîne d'ici là |

## Conséquences et limites

* Une dette passée sous un minimum relevé peut encore se retrouver avec une miette de collatéral : son minimum applicable vaut zéro. Le montant en jeu est inférieur au nouveau `min_borrow`.
* Les planchers ne garantissent pas qu'un oracle publie : un oracle en panne arrête toujours les emprunts, les retraits avec dette et les liquidations.
* Un emprunt neuf doit toujours atteindre `min_borrow`.
