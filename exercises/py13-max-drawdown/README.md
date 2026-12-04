# Exercice 13 : le drawdown maximal

Phase 8. Difficulté : moyenne. Durée : environ 30 minutes.

## Objectif

Savoir trouver la **pire chute sous un sommet antérieur** dans une série de prix, et dire entre quels jours elle a eu lieu.

## Énoncé

Le drawdown d'un jour est la distance relative entre sa clôture et la plus haute clôture vue jusque là :

```
drawdown = 1 − clôture / plus haute clôture jusqu'à ce jour
```

Écris la fonction qui rend le plus grand drawdown d'une série (de la plus ancienne à la plus récente), avec :

* `depth` : la chute, en proportion du sommet (`0.25` pour un quart perdu) ;
* `peak` : la position du sommet d'où part cette chute (la première clôture a la position 0) ;
* `trough` : la position du creux.

Précisions :

* le sommet précède toujours le creux : un bas niveau antérieur au sommet ne compte pas ;
* si le même sommet est atteint plusieurs fois, garde la **première** ;
* à chute égale, garde la **première** rencontrée ;
* une série qui ne baisse jamais, ou d'une seule clôture, donne `Drawdown(0.0, 0, 0)` ;
* une série vide, ou contenant une clôture nulle, négative, infinie ou `NaN`, lève une `ValueError` ;
* la liste reçue ne doit pas être modifiée.

Essaie de ne parcourir la série qu'une fois. Les tests ne le mesurent pas.

### Un exemple

Clôtures 200, 220, 165, 190, 230. La pire chute va de 220 (position 1) à 165 (position 2) : `Drawdown(0.25, 1, 2)`. Le sommet à 230 arrive ensuite et ne change rien.

## La signature

Dans `max_drawdown.py` :

```python
def find_max_drawdown(closes: Sequence[float]) -> Drawdown:
    raise NotImplementedError("write your answer here")
```

Le type `Drawdown(depth, peak, trough)` est fourni dans le même fichier.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| le module `math` et les fonctions de base de Python | `cummax` de `pandas`, `maximum.accumulate` de `numpy` |
| | tout import de `solend_risk` |

## Lancer les tests

Depuis la racine du dépôt :

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -p no:cacheprovider exercises/py13-max-drawdown
```

Les deux réglages évitent de laisser des fichiers de cache dans le dépôt. Au départ, les 19 tests échouent avec `NotImplementedError`. Modifie seulement `max_drawdown.py`.

## Indices

<details>
<summary>Indice 1 : une seule mémoire pour commencer</summary>

En avançant jour après jour, il suffit de connaître la plus haute clôture déjà vue pour calculer le drawdown du jour. Inutile de comparer toutes les paires. Pour la validation, fais la avant la boucle.

</details>

<details>
<summary>Indice 2 : deux mémoires distinctes</summary>

Garde d'un côté la position du sommet **courant**, de l'autre le **meilleur résultat** trouvé jusqu'ici. Le sommet courant peut changer après le pire creux : le résultat, lui, ne doit pas bouger tant qu'aucune chute plus profonde n'apparaît.

</details>

<details>
<summary>Indice 3 : les égalités</summary>

Les deux règles « garde la première » se traduisent par des comparaisons **strictes** : le sommet courant ne change que si la clôture le dépasse, le résultat que si la chute est plus profonde. Partir d'un résultat nul traite sans effort la série qui ne baisse jamais.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-8-risk-engine`) :

* `risk-engine/solend_risk/metrics.py`, lignes 33 à 39 : la série des drawdowns et son maximum ;
* `risk-engine/tests/test_metrics.py`, lignes 45 à 56 : les tests de l'application.

L'application ne rend que la profondeur et s'appuie sur `pandas` : ta version dit en plus quand la chute a eu lieu.
