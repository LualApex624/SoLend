# Exercice 12 : la volatilité historique

Phase 8. Difficulté : facile à moyenne. Durée : environ 25 minutes.

## Objectif

Savoir calculer toi même la **volatilité historique annualisée**, le premier indicateur du moteur de risque, et savoir expliquer chacun de ses choix.

## Énoncé

La volatilité mesure à quel point les rendements quotidiens d'un actif se dispersent. Écris la fonction qui la calcule à partir de clôtures quotidiennes, de la plus ancienne à la plus récente :

1. un rendement par paire de jours consécutifs : `ln(clôture du jour / clôture de la veille)` ;
2. l'écart type **d'échantillon** de ces rendements : la somme des carrés des écarts à la moyenne est divisée par `nombre de rendements − 1` ;
3. l'annualisation : multiplier par la racine carrée de `days_per_year` (365 par défaut, les marchés crypto ne ferment pas).

Entrées refusées avec une `ValueError` :

* moins de trois clôtures (un seul rendement n'a pas de dispersion) ;
* une clôture nulle, négative, infinie ou `NaN`.

La liste reçue ne doit pas être modifiée. Le résultat est un `float` : `0.8` signifie 80 % par an.

### Un exemple

Clôtures 100, 110, 99. Les rendements valent environ `+0,09531` et `−0,10536`, leur moyenne `−0,00503`. La variance d'échantillon vaut environ `0,020134` et l'écart type quotidien `0,14190`. Annualisé : environ `2,7109`, soit 271 %.

## La signature

Dans `historical_volatility.py` :

```python
def historical_volatility(closes: Sequence[float], days_per_year: int = 365) -> float:
    raise NotImplementedError("write your answer here")
```

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| le module `math` et les fonctions de base de Python | le module `statistics` |
| | les calculs d'écart type ou de variance de `numpy` et `pandas` |
| | tout import de `solend_risk` |

## Lancer les tests

Depuis la racine du dépôt :

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -p no:cacheprovider exercises/py12-historical-volatility
```

Les deux réglages évitent de laisser des fichiers de cache dans le dépôt. Au départ, les 18 tests échouent avec `NotImplementedError`. Modifie seulement `historical_volatility.py`.

## Indices

<details>
<summary>Indice 1 : des prix aux rendements</summary>

Avec `n` clôtures, tu obtiens `n − 1` rendements. `zip(closes, closes[1:])` donne les paires de jours consécutifs. Le logarithme naturel est `math.log`.

</details>

<details>
<summary>Indice 2 : la dispersion</summary>

Trois temps : la moyenne des rendements, puis la somme des carrés des écarts à cette moyenne, puis la division par le nombre de rendements **moins un**. La racine carrée de ce résultat est l'écart type quotidien.

</details>

<details>
<summary>Indice 3 : refuser et annualiser</summary>

Vérifie les entrées **avant** tout calcul. Le logarithme ne suffit pas à les filtrer : le rapport de deux prix négatifs est positif, et `NaN` se propage sans erreur. `math.isfinite` et une comparaison avec zéro règlent la question. Pour finir, la variance grandit avec le temps, l'écart type avec sa racine.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-8-risk-engine`) :

* `risk-engine/solend_risk/data.py`, lignes 29 et 30 : les rendements ;
* `risk-engine/solend_risk/metrics.py`, lignes 26 à 30 : la volatilité ;
* `risk-engine/tests/test_metrics.py`, lignes 22 à 42 : les tests de l'application.

Compare les refus : dans l'application, la validité des prix est surtout contrôlée à la lecture du fichier, pas dans le calcul.
