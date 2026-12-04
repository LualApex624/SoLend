# ADR-0006 : réserves dans le calcul de l'utilisation

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Une partie des intérêts (le `reserve_factor`) revient au protocole. Ces réserves restent dans le coffre. Faut-il les retirer du `Cash` dans `U = Borrows / (Cash + Borrows)` ?

## Décision

`Cash` désigne toutes les liquidités suivies dans le coffre, réserves comprises. Les réserves ne sont retirées que de la valeur appartenant aux prêteurs :

```
U            = total_borrows / (cash + total_borrows)
total_assets = cash + total_borrows − reserves
SupplyRate   = BorrowRate × U × (1 − reserve_factor)
```

L'administrateur ne peut encaisser les réserves que dans la limite de `cash`.

## En clair

L'argent mis de côté pour le protocole dort dans le même coffre et peut être prêté en attendant. Le taux d'utilisation reste toujours entre 0 et 100 %.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| `U = Borrows / (Cash + Borrows − Reserves)` (Compound) | Utilisation vue du côté des prêteurs | S'écarte de la formule demandée, peut dépasser 100 % et ajoute des cas limites |
| Coffre séparé pour les réserves | Séparation nette | Transfert à chaque accumulation et liquidités immobilisées |

## Conséquences

* `SupplyRate` est une estimation légèrement prudente quand les réserves sont élevées. Le rendement exact est la variation du prix de la part.
* En période de forte utilisation, l'encaissement des réserves peut devoir attendre.
