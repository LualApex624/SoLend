# Rapport de la phase 1 : architecture

## Fait

* [`docs/architecture.md`](../architecture.md) : comptes, PDA et seeds, vingt et une instructions, invariants, découpage en modules.
* [`docs/plan.md`](../plan.md) : étapes, dépendances, critères de sortie.
* Contrats JSON entre le moteur de risque, l'interface et le script d'application, dans `contracts/`.

## Décisions prises

* Les calculs financiers vivent dans une bibliothèque Rust pure, `solend-math`, sans compte ni Anchor. Elle se teste vite et servira de référence aux exercices.
* L'interface du programme est l'IDL produit par Anchor. Le client web en sera généré.
* Les contrats du moteur de risque sont écrits avant le moteur.

## Tests

Les deux schémas JSON ont été relus par l'analyseur JSON de Python : valides. Aucun autre test, la phase ne contient pas de code.

## Limites et suite

La relecture du plan a été faite par l'agent principal seul. Suite : dossier `workflow/`.
