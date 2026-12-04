# Exercice 15 : choisir la limite d'unités de calcul

Phase 8 bis. Difficulté : facile. Durée : environ 20 minutes.

## Objectif

Poser sur une transaction une limite d'unités de calcul qui tient encore quand l'exécution travaille **plus** que la simulation.

## Énoncé

Sur Solana, une transaction annonce le nombre maximal d'unités de calcul qu'elle pourra consommer. Si elle en demande plus en s'exécutant, elle échoue et ne change rien. L'application mesure la consommation par une simulation, puis pose la limite.

Le piège : un pool n'accumule ses intérêts que si une seconde s'est écoulée depuis sa dernière mise à jour. Une simulation faite dans cette même seconde ne paie pas ce calcul, l'exécution qui suit le paie.

Écris la fonction qui, à partir de l'estimation issue de la simulation, rend la limite :

* l'estimation augmentée de `MARGIN_PERCENT` pour cent, arrondie à l'unité **supérieure** ;
* plus la réserve fixe `ACCRUAL_RESERVE` ;
* sans jamais dépasser `MAX_COMPUTE_UNITS` ;
* une estimation qui n'est pas un entier strictement positif (zéro, négative, à virgule, `NaN`, infinie) lève une `RangeError`.

### Un exemple

Mesures d'un retrait sur un validateur local :

```
simulation, sans intérêts à calculer     : 25 393 unités
exécution, avec intérêts à calculer      : 34 430 unités
marge d'environ 10 % de la bibliothèque  : 27 830            la transaction échoue
ta limite                                : 29 202 + 40 000 = 69 202
```

`29 202` est `25 393 × 1,15 = 29 201,95` arrondi à l'unité supérieure.

## La signature

Dans `compute-unit-limit.ts` :

```ts
export function chooseComputeUnitLimit(estimate: number): number {
  throw new Error("write your answer here");
}
```

Les trois constantes sont fournies dans le même fichier.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `Math`, `Number.isInteger` et les autres fonctions de base | tout import depuis `app/` |
| les constantes fournies | écrire en dur les résultats attendus par les tests |

## Lancer les tests

Depuis la racine du dépôt, avec Node 22.18 ou plus récent (il lit le TypeScript sans compilation ni installation) :

```bash
node --test exercises/ts15-compute-unit-limit/compute-unit-limit.test.ts
```

Au départ, les 9 tests échouent avec `write your answer here`. Modifie seulement `compute-unit-limit.ts`.

## Indices

<details>
<summary>Indice 1 : refuser d'abord</summary>

Une seule condition suffit à écarter `NaN`, l'infini et les nombres à virgule : demande à `Number` si la valeur est un entier. Il reste à écarter ce qui n'est pas strictement positif. Le type d'erreur attendu est précis.

</details>

<details>
<summary>Indice 2 : l'ordre des quatre opérations</summary>

Marge, arrondi, réserve, plafond. Seule la part proportionnelle peut produire une fraction. Le plafond vient en dernier, sinon la réserve le ferait dépasser.

</details>

<details>
<summary>Indice 3 : le pourcentage</summary>

Multiplier par `100 + MARGIN_PERCENT` avant de diviser par 100 garde un calcul entier jusqu'à la division, dont le résultat s'arrondit ensuite vers le haut. Le plafond est un minimum entre deux nombres.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-8bis-web-app`) :

* `app/src/chain/send.ts`, lignes 24 à 32 : la limite posée par l'application ;
* `app/tests/send.test.ts`, lignes 5 à 21 : ses tests.

L'application ne vérifie pas l'estimation reçue : elle la tient de la bibliothèque.
