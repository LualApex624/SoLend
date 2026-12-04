# ADR-0003 : oracle Pyth et validité des prix

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Le protocole a besoin de prix en dollars pour mesurer le collatéral et la dette. Un prix faux, périmé ou trop incertain permet de vider un pool. En août 2026, Pyth Core a été mis à niveau, Hermes exige désormais une clé d'API, et la documentation ne liste des comptes de prix entretenus que sur mainnet (sources en bas de page).

## Décision

Le programme lit le format Pyth `PriceUpdateV2` et refuse le prix si une seule règle échoue :

| Règle | Valeur |
|-------|--------|
| Propriétaire du compte | égal à `market.oracle_program`, fixé à la création du marché |
| Identifiant du flux | égal à `pool.price_feed_id` |
| Niveau de vérification | `Full` |
| Fraîcheur | `now − publish_time ≤ max_price_age_secs` (réglable de 30 à 300 s, 60 par défaut, voir [ADR-0011](0011-minimum-after-change-and-filter-floors.md)) |
| Prix | strictement positif, exposant entre −18 et 12 |
| Incertitude | `confidence / price ≤ max_confidence_bps` (2 % par défaut, entre 0,5 % et 5 %) |

Le pool peut aussi fixer l'adresse exacte du compte de prix (`price_account`). Cette fixation est **obligatoire** quand `oracle_program` n'est pas un récepteur Pyth officiel.

Emploi de l'intervalle de confiance :

* emprunt et retrait de collatéral : collatéral évalué à `price − confidence`, dette à `price + confidence` ;
* liquidation : prix central, pour ne pas liquider quelqu'un à cause de la seule incertitude.

Un second programme, `demo_oracle`, écrit des prix au même format pour les tests, le localnet et la démonstration sur Devnet. Il ne contient aucune logique financière et l'interface doit l'afficher comme oracle de démonstration.

Un dépôt, un remboursement, et le retrait d'un collatéral sans dette n'exigent aucun prix.

## En clair

On n'agit que sur un prix récent, vérifié et précis. Dans le doute, on prête moins. Mais on laisse toujours l'utilisateur rembourser et sortir quand il ne doit rien, même si l'oracle est en panne.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Switchboard | Flux personnalisables | Moins de documentation autour d'Anchor, un second modèle à apprendre |
| Toujours imposer une adresse de compte de prix | Empêche de choisir un prix favorable dans la fenêtre | Incompatible avec le mode pull de Pyth, où chaque mise à jour crée un compte |
| Prix mock compilé dans le programme principal | Pratique pour tester | Une porte dérobée de prix dans le binaire déployé |
| Prix central partout | Plus lisible | Ignore l'incertitude au moment de prêter |

## Conséquences et risques

* En mode pull non fixé, un utilisateur peut choisir la mise à jour la plus favorable parmi celles des dernières secondes. La fenêtre courte et la marge entre LTV et seuil de liquidation limitent le gain.
* Un marché branché sur `demo_oracle` fait confiance à la personne qui écrit les prix. C'est acceptable sur Devnet, jamais avec des fonds.
* Brancher de vrais prix Pyth sur Devnet demande un service qui publie les mises à jour avec une clé d'API que tu détiens. Ce n'est pas inclus.

Sources : [intégration Pyth sur Solana](https://docs.pyth.network/price-feeds/core/use-real-time-data/pull-integration/solana), [adresses des contrats](https://docs.pyth.network/pro/contract-addresses), [flux sponsorisés](https://docs.pyth.network/pro/sponsored-feeds), consultées le 2026-12-04.
