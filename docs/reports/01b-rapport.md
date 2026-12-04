# Rapport de la phase 1 bis : dossier `workflow/`

## Fait

Neuf fichiers dans [`workflow/`](../../workflow/README.md) : résumé, parcours chiffré, 19 user stories, 11 cas d'utilisation, classes, séquences, activités, flux de données, entités et relations.

## Décisions prises

* Le scénario chiffré a été calculé avec un script Python en arithmétique entière, avec les mêmes arrondis que ceux prévus pour le programme. Il deviendra un test de bout en bout Rust.
* Trois diagrammes ont été découpés en deux ou trois pour rester lisibles.

## Tests

Les 25 diagrammes Mermaid du dépôt ont été rendus dans le navigateur intégré avec Mermaid 11.4.1 : 25 réussis. Un premier passage avait révélé trois diagrammes avec des libellés lus comme des listes, corrigés puis rendus à nouveau.

## Limites

* Le rendu de GitHub peut différer légèrement de celui de Mermaid 11.4.1.
* Les diagrammes de classes et de flux seront réalignés sur le code à la fin des phases concernées si besoin.

## Suite

Phase 2 : squelette Anchor.
