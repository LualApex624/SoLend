# ADR-0005 : intérêts accumulés par un index

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Un programme Solana ne peut pas parcourir toutes les positions à chaque seconde pour leur ajouter des intérêts.

## Décision

Chaque pool porte un `borrow_index` (WAD, initialement 1,0). Avant toute action qui lit ou modifie les dettes, les parts ou les réserves d'un pool, le programme accumule :

```
dt            = now − last_accrual_ts
factor        = rate × dt / SECONDS_PER_YEAR          (SECONDS_PER_YEAR = 31 536 000)
borrow_index  = borrow_index + ceil(borrow_index × factor)
```

`rate` est le taux d'emprunt calculé avec l'utilisation **avant** l'action. Une position stocke une dette normalisée `scaled_debt`, gardée avec 18 décimales de plus que l'unité de base du token : `scaled_debt = ceil(montant × 10^36 / borrow_index)`, l'index étant lui même exprimé en WAD. La dette actuelle vaut `ceil(scaled_debt × borrow_index / 10^36)`.

Le taux d'emprunt suit le modèle à kink :

```
si U <= kink : BorrowRate = base_rate + U × slope1
sinon        : BorrowRate = base_rate + kink × slope1 + (U − kink) × slope2
```

L'instruction `accrue_interest` est ouverte à tous.

## En clair

L'index est un compteur « combien vaut aujourd'hui 1 unité empruntée au premier jour ». Si tu empruntes quand il vaut 1,10 et qu'il vaut 1,21 plus tard, ta dette a crû de 10 %. Un seul nombre à mettre à jour sert à tous les emprunteurs.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Intérêt simple par position depuis son ouverture | Intuitif | Faux dès que le taux change |
| Composition continue approchée (Aave, trois termes) | Résultat presque indépendant de la fréquence des mises à jour | Plus difficile à relire et à vérifier à la main |

## Conséquences

* Intérêt linéaire entre deux accumulations, composé d'une accumulation à l'autre. Avec un taux de 20 % par an, une accumulation unique sur un an donne 20 %, des accumulations très fréquentes tendent vers 22,1 %.
* Le taux affiché est un taux nominal annualisé (APR), pas un APY.
