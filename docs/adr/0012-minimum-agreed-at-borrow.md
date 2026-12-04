# ADR-0012 : le minimum de dette est celui accepté à l'emprunt

**Date** : 2026-12-04
**Statut** : acceptée, précise l'[ADR-0011](0011-minimum-after-change-and-filter-floors.md)

## Contexte

L'ADR-0011 ne protégeait que les dettes passées **sous** un `min_borrow` relevé. En préparant les exercices de la phase 9, on a constaté que le piège restait ouvert pour les autres :

1. Avec une dette de 6 440,806274 USDC et `HF = 0,9688`, un minimum porté à 3 220,403137 rendait la dette « petite » : tout devenait liquidable d'un coup au lieu de la moitié.
2. Un minimum porté exactement au montant de la dette interdisait tout remboursement partiel.

Le responsable du risque pouvait donc cibler une dette ouverte.

## Décision

* Chaque `BorrowPosition` garde `agreed_min_borrow`, le `min_borrow` en vigueur à son dernier emprunt.
* Le minimum qui contraint une position est le **plus petit** de ce montant et du `min_borrow` actuel du pool. Le remboursement et la liquidation l'utilisent.
* Un emprunt neuf doit toujours atteindre le `min_borrow` actuel, et la position retient alors celui là.
* La règle de l'ADR-0011 reste : un minimum ne contraint qu'une dette qui l'atteint déjà.

Le format du compte change. La décision est prise avant tout déploiement sur Devnet, aucun compte n'est donc à migrer.

## En clair

Bob emprunte 8 000 USDC quand le minimum vaut 10. Le responsable du risque le porte à 8 000. Pour Bob rien ne bouge : une liquidation ne peut prendre que la moitié et il peut rembourser 1 000. S'il emprunte à nouveau, il accepte le minimum du jour.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Limiter la vitesse à laquelle `min_borrow` monte | Pas de champ en plus | Le piège reste, il prend seulement plus de temps |
| Interdire de relever `min_borrow` | Très simple | Déjà écartée dans l'ADR-0011 : réglage légitime |
| Documenter le risque | Aucun code | Laisse au responsable du risque le pouvoir d'ouvrir une dette choisie |

## Conséquences et limites

* Huit octets de plus par position.
* Une dette réduite pendant que le pool avait baissé son minimum, puis dépassée quand il le relève, peut encore finir avec une miette de collatéral.
* Sous le close factor, une liquidation qui demande le maximum peut être refusée (`DustCollateralRemaining`) alors qu'un montant plus petit passe. L'application cherche ce montant par dichotomie et garde 0,5 % de marge. Le programme n'est pas modifié : un refus ne fait perdre de fonds à personne, et un autre liquidateur doit choisir son montant lui même. L'autre option, réduire le montant dans le programme, aurait ajouté du calcul on-chain et changé le sens de `max_repay`.
