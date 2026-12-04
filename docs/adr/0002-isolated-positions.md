# ADR-0002 : positions isolées, un collatéral et une dette

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Une position d'emprunt peut accepter plusieurs collatéraux et plusieurs dettes, ou une seule paire. Le choix détermine le nombre de comptes par instruction, le coût en calcul et la surface d'attaque.

## Décision

Une `BorrowPosition` lie exactement un pool de collatéral et un pool de dette. Sa PDA dérive de `["borrow", collateral_pool, debt_pool, owner]`. Les deux pools doivent être différents et appartenir au même `Market`. Un utilisateur ouvre autant de positions que de paires voulues.

Le collatéral est conservé dans un coffre séparé (`collateral_vault`) : il n'est jamais prêté et ne rapporte aucun intérêt.

## En clair

Chaque position est un dossier fermé : « je laisse du SOL en garantie, j'emprunte de l'USDC ». Si ce dossier tourne mal, les autres ne sont pas touchés. La garantie reste physiquement dans un coffre, elle est donc toujours disponible pour une liquidation.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Portefeuille multi collatéraux et multi dettes | Meilleure efficacité du capital, compensation entre actifs | Il faut passer et rafraîchir tous les pools et tous les prix à chaque action. L'oubli d'un seul compte est une faille classique |
| Plusieurs collatéraux, une seule dette | Compromis | Même complexité de rafraîchissement pour un gain limité |
| Collatéral prêté aux emprunteurs (modèle Aave) | Le collatéral rapporte des intérêts | Une liquidation peut échouer faute de liquidités |

## Conséquences

* Calcul du Health Factor avec deux prix seulement : simple à vérifier à la main.
* Le capital est moins efficace et un utilisateur gère plusieurs positions.
* Le moteur de risque analyse les corrélations par paire collatéral et dette.
