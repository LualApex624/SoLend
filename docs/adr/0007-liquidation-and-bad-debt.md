# ADR-0007 : fraction liquidable et créances irrécouvrables

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Quand `HF < 1`, un tiers peut rembourser la dette et recevoir du collatéral avec un bonus. Il faut limiter cette prise et prévoir le cas où le collatéral ne couvre plus la dette.

## Décision

| Situation | Part de la dette remboursable en un appel |
|-----------|-------------------------------------------|
| `HF ≥ 1` | rien |
| `0,95 ≤ HF < 1` | 50 % (close factor) |
| `HF < 0,95`, ou dette ≤ 2 × `min_borrow` | 100 % |

Après une liquidation partielle, la dette restante vaut zéro ou au moins `min_borrow`, et le collatéral restant doit permettre d'en rembourser autant. L'[ADR-0011](0011-minimum-after-change-and-filter-floors.md) précise ces deux règles, et l'[ADR-0012](0012-minimum-agreed-at-borrow.md) le cas d'un `min_borrow` relevé après l'emprunt.

Collatéral saisi, au prix central :

```
seized = floor(repaid_value × (1 + liquidation_bonus) / collateral_price)
```

Si le collatéral ne suffit pas, le liquidateur prend tout le collatéral et paie seulement ce qu'il vaut, bonus déduit. S'il ne reste aucun collatéral et qu'il reste une dette, elle est effacée dans la même instruction : d'abord sur les réserves, le solde réduisant la valeur des parts de tous les prêteurs. L'événement `BadDebtRealized` le signale.

Le liquidateur fixe un minimum de collatéral attendu (`min_collateral_out`).

## En clair

On ne saisit que ce qu'il faut pour remettre la position en santé, sauf si elle est très dégradée. Si une perte existe, on la reconnaît tout de suite au lieu de laisser un prêteur rapide sortir au pair et laisser le trou aux autres.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| 100 % toujours | Simple et rapide | Pénalise fortement un emprunteur à peine sous le seuil |
| 50 % toujours | Prévisible | Les positions très dégradées traînent et les poussières ne sont jamais soldées |
| Enchère hollandaise sur le bonus | Bonus ajusté au marché | Beaucoup plus complexe |
| Laisser la créance en suspens avec une caisse d'assurance | Perte différée | Cache l'insolvabilité et crée une course au retrait |

## Conséquences

* La condition `liquidation_threshold × (1 + bonus) < 1` (ADR-0008) garantit qu'une liquidation proche du seuil améliore le Health Factor.
* Un prêteur peut subir une perte : c'est dit clairement dans l'interface et le README.
