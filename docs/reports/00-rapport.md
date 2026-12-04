# Rapport de la phase 0 : cadrage

## Fait

* Vérification de l'environnement et initialisation du dépôt Git (branche `main`, `.gitignore` dès le premier commit).
* Neuf décisions d'architecture dans [`docs/adr/`](../adr/README.md).
* [Glossaire](../GLOSSAIRE.md) et [feuille de route](../ROADMAP.md).

## Environnement constaté

| Outil | État |
|-------|------|
| Rust 1.97.1, Anchor CLI 1.2.2, Solana CLI 4.1.2 | présents |
| Node 25.2.1, pnpm 10.26.0, Python 3.13.5 avec numpy, pandas, pytest | présents |
| `clippy`, `ruff`, `surfpool` | absents |

La configuration globale de la CLI Solana pointe sur mainnet-beta. Elle n'a pas été modifiée. Le projet n'emploie que localnet et Devnet, avec une adresse de réseau explicite.

## Décisions principales

Parts internes, positions isolées, oracle Pyth avec un oracle de démonstration séparé, virgule fixe à 18 décimales, intérêts par index, close factor 50 % ou 100 %, bornes de risque codées, SPL Token seul.

## Écarts avec la demande

* Le glossaire est dans `docs/GLOSSAIRE.md` comme demandé, et non à la racine.
* La documentation de Pyth ne liste pas de flux de prix entretenus sur Devnet et Hermes demande une clé d'API. D'où l'oracle de démonstration (ADR-0003).

## Tests

Aucun : la phase ne contient pas de code.

## Limites et suite

Les bornes chiffrées sont des choix de départ, que le moteur de risque pourra discuter. Suite : phase 1, architecture.
