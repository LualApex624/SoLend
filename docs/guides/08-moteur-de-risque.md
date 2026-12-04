# Guide de la phase 8 : le moteur de risque

Temps de lecture : 10 à 15 minutes. Deux exercices en Python : [12, la volatilité historique](../../exercises/py12-historical-volatility/README.md) et [13, le drawdown maximal](../../exercises/py13-max-drawdown/README.md).

Sources : le code au tag Git `phase-8-risk-engine`, le [rapport de phase](../reports/08-rapport.md) et les décisions [ADR 0008](../adr/0008-governance-and-risk-bounds.md) et [ADR 0010](../adr/0010-risk-heuristics.md). Les numéros de ligne cités valent pour ce tag : `git show phase-8-risk-engine:risk-engine/solend_risk/metrics.py` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis.

> Les prix fournis avec le moteur sont **synthétiques**, donc inventés. Aucun chiffre de ce guide ne décrit un marché ni ne constitue un conseil.

## 1. Objectif de la phase

Jusqu'ici, les paramètres de risque d'un pool (LTV, seuil, bonus) étaient choisis à la main. La phase 8 répond à : **comment passer d'une série de prix à des paramètres proposés et vérifiables, sans donner à un script le pouvoir de les appliquer ?**

Elle livre dans `risk-engine/` :

* des prix synthétiques à graine fixe, ou lus dans un fichier CSV ;
* la volatilité, le drawdown maximal, les corrélations, le bêta et une note de risque ;
* des stress tests sur un instantané de positions ;
* une proposition de LTV, de seuil et de bonus ;
* la commande `apply`, qui produit la configuration suivante d'un pool, et deux graphiques SVG.

```mermaid
flowchart LR
    HIST["Historique de prix"] --> ENG(["Moteur de risque Python"])
    SNAP[("Instantané des positions")] --> ENG
    ENG -->|"rapport JSON"| REP[("risk-report.json")]
    ENG -->|"proposition JSON"| PRO[("risk-proposal.json")]
    PRO --> CMD(["Commande apply"])
    CONF[("pool-config.json")] --> CMD
    CMD -->|"configuration suivante"| REV(["Relecture et signature humaine"])
    REV -.->|"update_risk_config"| PRG(["Programme solend"])
```

**Comment le lire.** Les flèches pleines sont des données et des fichiers, entièrement hors chaîne. La seule flèche pointillée est une transaction : une personne la signe avec son propre portefeuille. Aucune flèche ne part du moteur vers le programme. L'export des positions et de la configuration depuis la chaîne n'existe pas encore : des fichiers de `risk-engine/examples/` les remplacent.

## 2. Les concepts

### Côté finance

* **Rendement logarithmique** : `ln(clôture du jour / clôture de la veille)`.
* **Volatilité historique** : la dispersion de ces rendements, ramenée à une année.
* **Drawdown** : la chute d'un prix sous son plus haut atteint jusque là. Le **drawdown maximal** est la pire.
* **Corrélation et bêta** : la corrélation dit si deux actifs bougent ensemble, le bêta de combien l'un bouge en moyenne quand l'autre bouge de 1.
* **Stress test** : « si les prix bougeaient ainsi maintenant, que deviendraient les positions ? »
* **Proposition de paramètres** : une suggestion argumentée. Elle ne change rien par elle même.

### Côté logiciel

* **Graine** : avec la même graine, les prix synthétiques sont identiques d'un lancement à l'autre.
* **Contrat** : un schéma JSON de `contracts/` qui fixe la forme d'un fichier échangé.
* **Étiquette des données** : chaque rapport dit si ses prix sont `synthetic` ou `historical`.

### La volatilité historique annualisée, en chiffres

Quatre clôtures : 100, 104, 101, 105.

```
rendements logarithmiques    : +3,922 %   −2,927 %   +3,884 %
moyenne                      : +1,626 %
écarts à la moyenne          : +2,296     −4,553     +2,258      (en %)
variance d'échantillon       : somme des carrés / (3 − 1)  = 15,55 en %²
écart type quotidien         : 3,943 %
volatilité annualisée        : 3,943 % × racine(365)       = 75,3 %
```

Trois choix à retenir : rendements logarithmiques, division par `n − 1`, et 365 jours car les marchés crypto ne ferment jamais. Diviser par `n` donnerait 61,5 %, compter 252 jours donnerait 62,6 %. Et trois rendements ne prouvent évidemment rien : le moteur en génère 364 par défaut.

### Le drawdown maximal, en chiffres

```
clôtures             : 120   150   105   135   160   128
plus haut jusque là  : 120   150   150   150   160   160
drawdown             :   0 %   0 %  30 %  10 %   0 %  20 %     maximum : 30 %
```

L'ordre compte. L'écart entre le plus haut et le plus bas de toute la série vaudrait `(160 − 105) / 160 = 34,4 %`, mais personne n'a subi cette chute : le creux à 105 précède le sommet à 160.

### La note de risque

La note va de 0 à 100 : moitié volatilité (saturée à 150 %), moitié drawdown maximal (saturé à 80 %). Pour le SOL synthétique de graine 7, volatilité 78,7 % et drawdown 89,3 % :

```
partie volatilité = 78,7 / 150                 = 0,525
partie drawdown   = min(89,3 / 80 ; 1)         = 1
note              = 50 × (0,525 + 1)           = 76     donc « extreme »
```

Les classes sont `low` sous 20, `medium` sous 45, `high` sous 70, `extreme` au delà. C'est une heuristique lisible, pas une probabilité calibrée.

### Le stress test

Position `sample-bob` des exemples : 100 SOL de collatéral, 8 000 USDC de dette, seuil 80 %, bonus 5 %. Le dernier prix synthétique de SOL est 150 $.

| Choc sur SOL | Prix | Health Factor | Créance irrécouvrable `max(0 ; dette − collatéral / 1,05)` |
|--------------|------|---------------|-----------------------------------------------------------|
| 40 % de baisse | 90 $ | 0,90 : liquidable | `8 000 − 9 000 / 1,05` est négatif : 0 |
| 50 % de baisse | 75 $ | 0,75 : liquidable | `8 000 − 7 500 / 1,05 = 857,14` $ |

Sur les six positions d'exemple, une baisse de 40 % de SOL ouvre 31 550 $ de dette à la liquidation et laisse 835,71 $ irrécouvrables. Le moteur produit une **échelle** de chutes de 10 % à 90 % et un **scénario corrélé** : le meneur tombe de 30 % et les autres actifs bougent selon leur bêta passé.

### La proposition de paramètres

La question est : « si le prix chute comme dans un mauvais cas sur trois jours, le collatéral couvre t il encore la dette et le bonus ? » Pour le SOL synthétique :

```
choc selon la loi normale   = 2,326 × 78,7 % × racine(3 / 365)  = 16,59 %
choc observé (quantile 99 % des pertes sur 3 jours)             = 16,61 %
choc retenu                 = le plus grand                     = 16,6 %
bonus (note extreme)                                            = 10 %
seuil  = (1 − 0,1661) / 1,10 = 75,8 %, arrondi vers le bas      = 75 %
marge  = max(5 points ; 16,6 / 2 arrondi vers le haut)          = 9 points
LTV    = 75 − 9                                                 = 66 %
```

Appliquée au SOL de `examples/pool-config.json`, elle fait passer le LTV de 70 à 66 %, le seuil de 80 à 75 % et le bonus de 5 à 10 %. La baisse du seuil vaut tout juste la limite de 500 points de base par mise à jour.

### Pourquoi le moteur ne signe rien

* La proposition est une heuristique sans calibration, ici calculée sur des prix inventés.
* Baisser un seuil peut rendre liquidables des positions saines. Cette décision engage des tiers : elle revient au `risk_authority`.
* Un fichier de prix faux ou trafiqué produit une proposition fausse. La relecture est la barrière entre ce fichier et la chaîne.
* Un script qui ne lit aucune clé ne peut pas la faire fuiter. Le moteur n'importe aucune bibliothèque Solana ni réseau.
* Le programme revérifie les bornes quoi qu'on lui envoie (ADR 0008). Il sait refuser une valeur interdite, pas juger si une valeur autorisée est sage.

## 3. Lecture commentée des passages clés

Le passage 1 donne la réponse des exercices 12 et 13. Pour les écrire sans modèle, fais les d'abord. Les chemins sont relatifs à `risk-engine/solend_risk/`.

### Passage 1 : mesurer le passé

Fichiers `data.py`, lignes 29 et 30, et `metrics.py`, lignes 26 à 39.

* `data.py` 29 et 30 : chaque clôture est divisée par la précédente (`shift(1)`), puis `dropna` retire la première ligne, qui n'a pas de veille.
* `metrics.py` 28 et 29 : il faut au moins deux rendements, donc trois clôtures. Un seul rendement n'a pas de dispersion.
* Ligne 30 : `ddof=1` demande la division par `n − 1`. `DAYS_PER_YEAR` vaut 365 (lignes 10 et 11).
* Lignes 33 à 35 : `cummax` est le plus haut vu jusqu'à chaque date. La fonction rend toute la série, que `charts.py` (ligne 70) réutilise pour le graphique.
* Lignes 38 et 39 : le drawdown maximal n'en est que le maximum.

Ces fonctions supposent des prix déjà valides. C'est `load_csv` (`data.py`, lignes 90 à 101) qui refuse les prix manquants, nuls, négatifs ou infinis et les dates désordonnées.

### Passage 2 : du choc aux paramètres

Fichier `proposal.py`, lignes 51 à 71.

```python
return min(1.0, max(modelled, observed, 0.0))
```

| Lignes | Étape | Pourquoi |
|--------|-------|----------|
| 53 | Chute « loi normale » sur 3 jours | La volatilité grandit comme la racine du temps |
| 54 et 55 | Pertes réellement observées sur 3 jours, quantile à 99 % | Les vraies queues sont plus épaisses |
| 56 | Le plus grand des deux, au plus 100 % | Prudence |
| 61 | Bonus tiré de la note | Plus c'est risqué, mieux le liquidateur est payé |
| 62 à 64 | Seuil couvrant dette et bonus après le choc, arrondi **vers le bas**, au plus 95 % | L'arrondi protège les prêteurs |
| 65 et 66 | Marge entre LTV et seuil | Un emprunt neuf ne doit pas être liquidable au premier frisson |
| 68 et 69 | Seuil inférieur ou égal à la marge : (0, 0, 0) | L'actif ne peut pas servir de collatéral |
| 70 | LTV plafonné à 90 % | Borne du programme |

La constante `EPSILON` (lignes 19 et 20) absorbe le bruit des flottants : pour un choc de 79,2 % noté `low`, le calcul donne 19,999999999999996 pas de 1 % là où il en faut 20. `ParameterProposal.validate` (lignes 35 à 48) recopie les règles de `RiskConfig::validate` du programme (`programs/solend/src/state/config.rs`, lignes 41 à 61) pour les trois champs proposés.

### Passage 3 : le stress test

Fichier `stress.py`, lignes 40 à 56 et 66 à 76.

* Ligne 43 : les prix sont choqués une fois, puis chaque position est jugée.
* Lignes 48 à 50 : sans dette, ou avec `HF >= 1`, la position est ignorée. À 1 exactement, elle est saine, comme sur la chaîne.
* Lignes 54 et 55 : saisir tout le collatéral rembourse au plus `collatéral / (1 + bonus)`. C'est la frontière vue à la phase 7.
* Le modèle suppose que toute position liquidable finit liquidée au prix choqué. Ni close factor, ni liquidité, ni glissement.
* Lignes 69 à 73 : dans le scénario corrélé, chaque autre actif reçoit `bêta × choc`, jamais moins qu'une perte de 100 %.

À comparer avec `price_drop_ladder` (lignes 59 à 63), qui ne bouge **que** le meneur. La section 4 montre pourquoi c'est important.

### Passage 4 : appliquer sans signer

Fichier `pool_config.py`, lignes 29 à 49 et 59 à 77, puis `cli.py`, lignes 104 à 127.

| Lignes de `pool_config.py` | Étape |
|----------------------------|-------|
| 32 à 35 | La configuration actuelle suit son contrat |
| 36 | Copie : l'entrée n'est jamais modifiée |
| 37 à 39 | Le pool nommé existe |
| 40 | La proposition respecte les bornes |
| 64 et 65 | Une hausse du seuil, ou un seuil inchangé, passe sans délai |
| 66 à 69 | Une heure depuis la baisse précédente (`ThresholdCooldownActive`) |
| 70 à 77 | Baisse de 500 points au plus. Au delà : refus, ou un seul pas avec `--step` |
| 43 à 45 | En route vers un seuil nul, le bonus actuel est conservé pour les positions existantes |
| 46 | Le résultat fusionné est revérifié : un pas intermédiaire peut violer une règle croisée |
| 47 à 49 | Seuls les trois champs proposés changent |

Dans `cli.py`, `run_apply` lit deux fichiers, en écrit un (ligne 118) et le dit : « Nothing was signed or sent » (ligne 126). La signature de `update_risk_config` est une action séparée (ligne 127).

## 4. Erreurs et failles possibles

Les noms ci dessous sont ceux des tests de `risk-engine/tests`. Les 98 tests passent sur le code du tag. **Mutation** : l'erreur a été introduite dans une copie du moteur et le test cité a échoué. **Lecture** : la correspondance vient de la lecture du test.

| Erreur ou faille | Test qui la détecte | Preuve |
|------------------|---------------------|--------|
| Diviser par `n` au lieu de `n − 1` | `test_volatility_is_the_annualized_sample_deviation_of_log_returns` | Mutation |
| Annualiser sur 252 jours | le même, et `test_a_calm_price_keeps_the_normal_law_estimate` | Mutation |
| Utiliser des rendements simples | `test_log_returns` | Mutation |
| Mesurer le drawdown contre le maximum de toute la série | `test_max_drawdown` | Mutation |
| Ne pas saturer la note | `test_risk_score` | Mutation |
| Décaler une borne de classe | `test_risk_grade` | Mutation |
| Ignorer les chutes observées | `test_an_observed_crash_outweighs_the_normal_law` | Mutation |
| Changer l'horizon de 3 jours | `test_a_calm_price_keeps_the_normal_law_estimate` | Mutation |
| Arrondir le seuil vers le haut, oublier le bonus | `test_derive_parameters`, `test_every_derived_proposal_respects_the_program_bounds` | Mutation |
| Oublier `seuil × (1 + bonus) < 100 %` | `test_a_proposal_outside_the_bounds_is_refused` | Mutation |
| Liquider à `HF = 1` | `test_a_health_factor_of_exactly_one_is_not_liquidatable` | Mutation |
| Oublier le bonus dans la créance perdue | `test_bad_debt_matches_the_walkthrough_variant` | Mutation |
| Compter le collatéral comme dette exposée | `test_a_shock_exposes_debt_and_may_leave_bad_debt` | Mutation |
| Ne pas faire suivre les actifs corrélés | `test_a_correlated_scenario_moves_followers_with_the_driver` | Mutation |
| Corréler un prix constant | `test_a_constant_asset_correlates_with_nothing_but_itself` | Mutation |
| Ignorer le délai entre deux baisses | `test_a_second_decrease_waits_for_the_cooldown` | Mutation |
| Accepter une trop grande baisse | `test_a_large_threshold_decrease_is_refused` | Mutation |
| Ne pas revérifier le pas intermédiaire | `test_a_step_that_breaks_a_cross_field_rule_is_refused` | Mutation |
| Modifier la configuration reçue | `test_only_the_three_proposed_parameters_change` | Mutation |
| Accepter `NaN` ou `Infinity` dans un JSON | `test_an_amount_that_is_not_a_finite_number_is_refused` | Mutation |
| Accepter deux fois la même date | `test_unusable_csv_is_refused` | Mutation |
| Diverger des bornes du programme | `test_bounds_match_the_program` | Lecture |
| Perdre l'étiquette des données inventées | `test_synthetic_data_is_labelled` | Lecture |
| Analyser un CSV sans dire d'où il vient | `test_csv_prices_need_a_description` | Lecture |

**Trous dans les tests.** Ces erreurs, introduites une par une, laissent les 98 tests au vert :

* `propose` remplace la note par `low`, ou le choc par zéro : aucun test ne vérifie les valeurs qu'elle rend ;
* `analyse` passe volatilité et drawdown dans le mauvais ordre à `risk_score` ;
* le quantile passe de 99 % à 95 %, ou le bonus `extreme` de 10 % à 1 % ;
* `EPSILON` disparaît, du seuil comme de la marge. Le cas de `test_derive_parameters` censé le protéger (choc 16 %) calcule exactement 8 000 sans lui ;
* `threshold <= gap` devient `threshold < gap` ;
* l'échelle s'arrête à 80 %, le meneur devient toujours le premier actif, ou le scénario corrélé perd sa borne de 100 % ;
* `apply` refuse une baisse directe d'exactement 500 points, ne conserve plus le bonus en route vers un seuil nul, ou ne vérifie plus la proposition avant de calculer le pas ;
* un prix infini passe dans un CSV.

**Limites constatées** par des essais sur une copie du moteur :

* **L'échelle oublie les actifs corrélés.** Avec SOL en baisse de 90 %, le rapport d'exemple compte 4 positions liquidables et 27 264 $ perdus. Les deux positions en mSOL restent au prix du jour. Si mSOL suivait, il y en aurait 6 et 35 314 $. `exposure.svg` ne trace que cette échelle.
* **Un krach isolé échappe au quantile.** 365 clôtures à 100 puis 50 à partir du jour 201 : seules 3 fenêtres sur 362 contiennent la chute, moins de 1 %. Le choc retenu est 14,6 % et la proposition est LTV 71 %, seuil 79 %, pour un actif qui a perdu la moitié en un jour.
* **L'espacement des dates n'est pas vérifié.** Un CSV hebdomadaire est accepté et traité comme quotidien : une série d'essai affiche 96 % de volatilité au lieu de 36 %.
* **`apply` ne note pas sa propre baisse.** Il ne met pas à jour `lastThresholdDecreaseAt` : relancé sur son fichier de sortie une seconde plus tard, il descend encore de 5 points. Le programme refuserait.
* **`apply` ne regarde pas les positions.** Avec 100 SOL et 11 500 USDC de dette à 150 $, passer le seuil de 80 à 75 % fait tomber le HF de 1,04 à 0,98, sans avertissement.
* **Autres points.** Tout CSV chargé par la commande est étiqueté `historical`, même inventé. Deux colonnes `SOL` deviennent `SOL` et `SOL.1`. Un entier démesuré (10 puissance 400) dans un instantané provoque une trace `OverflowError` au lieu d'un message. `--step` peut rester bloqué si le seuil intermédiaire multiplié par le nouveau bonus atteint 100 %. Une volatilité de 60 % avec un drawdown de 40 % vaut 45 sur le papier mais 44,999… en flottants, donc `medium`.

## 5. À retenir

1. Volatilité : écart type d'échantillon des rendements logarithmiques, multiplié par la racine de 365.
2. Drawdown maximal : la pire chute sous un sommet **antérieur**. L'ordre des prix compte.
3. La proposition part d'un choc sur 3 jours : le seuil doit encore couvrir dette et bonus après lui, et le LTV laisse une marge.
4. Un stress test et une note décrivent un modèle. Ses hypothèses (actifs immobiles, passé représentatif, données justes) comptent autant que ses chiffres.
5. Le moteur écrit des fichiers. Une personne relit et signe, puis le programme revérifie.

## 6. Questions d'auto évaluation

1. Clôtures 100, 80, 100, 90, 120. Quel est le drawdown maximal ?
2. Volatilité 45 %, drawdown maximal 16 %. Quelle note et quelle classe ?
3. Choc estimé à 25 %, classe `high` (bonus 7 %). Quels seuil et LTV ?
4. 200 SOL de collatéral, 18 000 USDC de dette, seuil 80 %, bonus 5 %. SOL passe de 150 à 75 $. Quel HF et quelle créance irrécouvrable ?
5. Le seuil actuel est 80 % et la proposition 60 %. Que fait `apply --step`, et combien de temps faut il au moins pour arriver au bout ?

## Réponses

1. 20 %, de 100 à 80. La seconde chute, de 100 à 90, ne fait que 10 %.
2. `50 × (45 / 150 + 16 / 80) = 50 × (0,3 + 0,2) = 25` : `medium`.
3. `0,75 / 1,07 = 70,09 %`, donc seuil 70 %. Marge `12,5` arrondie à 13 points, donc LTV 57 %.
4. `HF = 200 × 75 × 80 % / 18 000 = 0,667`. Perte : `18 000 − 15 000 / 1,05 = 3 714,29` $.
5. Il écrit un seuil de 75 % seulement et signale que la proposition n'est pas atteinte. Il faut 4 mises à jour signées, espacées d'au moins une heure : au moins 3 heures entre la première et la dernière. Avant chaque pas, on repart d'un export frais de la configuration.
