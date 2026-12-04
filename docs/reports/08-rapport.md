# Rapport de la phase 8 : moteur de risque Python

## Fait

* Dossier `risk-engine/` : prix synthétiques à graine fixe ou fichier CSV, volatilité, maximum drawdown, corrélations, bêta, note de risque.
* Stress tests sur un instantané de positions : échelle de chutes de 10 % à 90 % et choc corrélé, avec dette liquidable et créance irrécouvrable.
* Proposition de LTV, seuil et bonus, vérifiée contre les mêmes bornes que le programme.
* Commande `apply` : fusionne une proposition relue dans la configuration d'un pool et refuse ce que le programme refuserait. Elle ne signe rien.
* Deux graphiques SVG (drawdown, exposition aux liquidations), clairs et sombres.
* Nouveau contrat `contracts/pool-config.schema.json`, job Python dans la CI.

## Décisions prises

* [ADR-0010](../adr/0010-risk-heuristics.md) : règles lisibles plutôt qu'un modèle statistique non calibrable.
* Graphiques écrits en SVG à la main : `matplotlib` ne faisait pas partie des paquets Python que tu avais approuvés.
* Un test compare les bornes Python avec les constantes de `state/config.rs`, pour détecter toute dérive.

## Tests

| Commande | Résultat |
|----------|----------|
| `pytest -q risk-engine` | 98 tests, 98 réussis |
| `ruff check` et `ruff format --check` | réussis |
| `./scripts/check.sh` | réussi (139 tests Rust, 98 tests Python) |
| Palette des graphiques (validateur du skill `dataviz`) | réussie en clair et en sombre, avec un avertissement de contraste sur l'orange en clair, compensé par une légende, une note chiffrée et le rapport JSON |
| Rendu des graphiques dans le navigateur | vérifié en clair et en sombre |

Les tests ont été écrits avant le code et vus échouer faute de modules. Deux valeurs attendues dans mes tests étaient fausses (erreurs de calcul à la main sur un LTV et un Health Factor) : je les ai recalculées et corrigées. Cinq tests ajoutés ensuite pour des entrées invalides (`NaN` dans un instantané, série trop courte) ont d'abord échoué, puis réussi après correction.

Le job Python de la CI n'a jamais été exécuté : aucun dépôt distant n'existe.

## Résultat sur les données synthétiques (graine 7)

| Actif | Volatilité | Max drawdown | Note |
|-------|-----------|--------------|------|
| SOL | 78,7 % | 89,3 % | extrême |
| mSOL | 78,7 % | 89,2 % | extrême |
| USDC | 1,4 % | 0,3 % | faible |

Proposition pour SOL : LTV 66 %, seuil 75 %, bonus 10 %. Ces chiffres décrivent des prix inventés. Ils diffèrent du scénario de `workflow/01`, qui reste un exemple illustratif.

## Diagrammes mis à jour

`workflow/04` (classes Python), `workflow/05` (commande `apply` dans la mise à jour des paramètres), `workflow/07` (flux de la configuration des pools).

## Limites

* La note et la proposition sont des heuristiques, sans calibration.
* Le bonus saute d'un palier à l'autre quand la note change.
* Ni liquidité, ni panne d'oracle, ni glissement pendant un krach ne sont modélisés.
* L'export des positions et de la configuration depuis la chaîne n'existe pas encore : des fichiers d'exemple les remplacent. L'interface pourra le fournir en phase 8 bis.
* L'envoi de `update_risk_config` reste à la charge du responsable du risque.

## Suite

Phase 8 bis : interface web.
