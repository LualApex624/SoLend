# Exercice 18 : la plus grande offre de liquidation acceptée

Phase 10. Difficulté : moyenne. Durée : environ 30 minutes.

## Objectif

Trouver par **dichotomie** le plus grand montant qu'un liquidateur peut proposer, quand demander le maximum est refusé.

## Énoncé

Un liquidateur envoie au programme le montant le plus élevé qu'il accepte de rembourser (`maxRepay`). Quand la position n'est que légèrement malsaine, une seule transaction ne peut prendre que la moitié de la dette. Or cette moitié peut laisser une **miette** de collatéral, trop petite sous le reste de la dette : le programme refuse (`crumb`). Un montant **plus petit** passe.

Écris la fonction qui choisit l'offre :

1. demande d'abord tout, avec `U64_MAX`. Si la réponse n'est **pas** `crumb`, rends cette offre et sa réponse, sans rien chercher ;
2. sinon, cherche le **plafond** : le plus grand montant, entre `0` et `debt`, dont la réponse n'est pas `crumb` ;
3. retire au plafond une marge de `OFFER_MARGIN_BPS` points de base, la marge étant arrondie vers le **bas** ;
4. rends cette offre avec la réponse obtenue **pour elle**.

La réponse du programme t'est donnée sous la forme d'une fonction, `quote`. Tu n'as aucun calcul de liquidation à écrire. Tu peux compter sur ceci :

* une offre de zéro ne laisse jamais de miette ;
* quand demander tout laisse une miette, offrir `debt` en laisse une aussi ;
* les offres qui laissent une miette forment un seul bloc, d'un certain montant jusqu'à `debt`.

Contraintes : au plus **70 appels** à `quote`, même pour une dette proche de la limite d'un `u64`, et aucun passage par `number`.

### Un exemple

Dette de 205 USDC, 2,055 SOL à 100 $, seuil de 95 %, bonus de 5 %, minimum de 100 USDC. Le Health Factor vaut environ 0,952.

| Offre (USDC) | Réponse |
|--------------|---------|
| tout, donc 102,5 au plus | `crumb` |
| 96 | `crumb` |
| 95,714287 | `crumb` |
| 95,714286 | `ready`, c'est le plafond |
| 95,235715 | `ready`, c'est ce que ta fonction doit rendre |

Les montants du code sont en unités de base : 95,235715 USDC s'écrit `95_235_715n`.

## La signature

Dans `largest-offer.ts` :

```ts
export function largestOffer(debt: bigint, quote: (maxRepay: bigint) => Quote): Offer {
  throw new Error("write your answer here");
}
```

Les types `Quote` et `Offer` et les constantes `U64_MAX`, `BPS` et `OFFER_MARGIN_BPS` sont fournis dans le même fichier.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| une boucle, les opérations sur les `bigint` | `Number()`, `Math` et tout calcul sur des `number` à partir d'un montant |
| les constantes fournies | tout import depuis `app/`, toute bibliothèque |
| | écrire en dur les résultats attendus par les tests |

## Lancer les tests

Depuis la racine du dépôt, avec Node 22.18 ou plus récent (il lit le TypeScript sans compilation ni installation) :

```bash
node --test exercises/ts18-largest-offer/largest-offer.test.ts
```

Au départ, les 9 tests échouent avec `write your answer here`. Modifie seulement `largest-offer.ts`. Node retire les types sans les vérifier : une erreur de type n'arrête pas les tests.

## Indices

<details>
<summary>Indice 1 : deux bornes qui disent toujours la vérité</summary>

Garde deux nombres : un montant dont tu sais qu'il est accepté, un montant dont tu sais qu'il laisse une miette. L'énoncé te donne une valeur de départ sûre pour chacun, sans aucun appel à `quote`.

</details>

<details>
<summary>Indice 2 : resserrer, puis s'arrêter</summary>

Essaie le milieu. Selon la réponse, il remplace l'une des deux bornes, jamais les deux. La boucle continue tant qu'il reste un entier entre elles. La division entière des `bigint` arrondit déjà vers le bas.

</details>

<details>
<summary>Indice 3 : ce qui vient après la boucle</summary>

Le plafond est la borne acceptée, pas l'autre. La marge est une fraction de ce plafond : multiplie avant de diviser. Puis demande une dernière réponse, pour le montant réduit, car celle du plafond décrit un autre remboursement. Seul `crumb` envoie dans la recherche : `dust`, `nothing` et `healthy` ne sont pas des miettes.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-10-devnet-ready`) :

* `app/src/math/liquidation.ts`, lignes 59 à 76 : la recherche de l'application ;
* `app/tests/math.test.ts`, lignes 174 à 202 : ses deux tests ;
* `crates/solend-math/tests/liquidation.rs`, lignes 249 à 264 : le même plafond côté Rust.

L'application reçoit les données de la position et appelle elle même son calcul de liquidation.
