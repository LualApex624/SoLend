# Rapport de la phase 10 : préparation de Devnet

**Le déploiement sur Devnet n'est pas fait.** Aucune transaction n'a été signée ni envoyée sur un réseau public : elle attend ton accord explicite.

## Livré

* Commandes opérateur `pnpm --dir app ops` : `export`, `risk-update`, `pause`, `create-market`, `prices`, `give-tokens`. Répétition par défaut, envoi confirmé en tapant le nom du réseau ([ADR 0013](../adr/0013-operator-commands.md)). L'écart signalé au rapport 09 est comblé : la configuration lue sur la chaîne va au moteur de risque, et le fichier relu revient par `risk-update`.
* Guide d'exploitation en anglais : [`docs/devnet.md`](../devnet.md).
* README, SECURITY.md, CHANGELOG, architecture, ADR 0012 et 0013, glossaire.
* Diagrammes mis à jour parce que le code a changé : `workflow/02` à `08` (minimum accepté, exports désormais écrits, circuit de mise à jour des paramètres). Les 42 diagrammes du dépôt se rendent.

## Deux défauts corrigés (test rouge avant la correction)

Signalés par le sous-agent qui préparait les exercices de la phase 9.

| Gravité | Défaut | Correction |
|---------|--------|------------|
| Moyenne | Un `min_borrow` relevé à un peu plus de la moitié d'une dette l'ouvrait entièrement à la liquidation ; égal à la dette, il bloquait tout remboursement partiel | la position retient le minimum accepté à l'emprunt ([ADR 0012](../adr/0012-minimum-agreed-at-borrow.md)). Le format du compte change, avant tout déploiement |
| Faible | Sous le close factor, l'offre maximale pouvait être refusée : l'application affichait « Nothing » et conseillait de rembourser plus | l'application cherche le plus grand montant accepté et conseille de rembourser moins. Le programme n'est pas modifié |

Des tests couvrent aussi les deux bornes de la liquidation (vérifiées en introduisant l'erreur) et le refus avant diffusion.

## Tests

| Commande | Résultat |
|----------|----------|
| `./scripts/check.sh` (format, clippy sans avertissement, `anchor build`, tests Rust) | réussi, 173 tests Rust |
| ruff et pytest | réussis, 110 tests Python |
| lint, typecheck, tests et build web | réussis, 171 tests |
| `pnpm --dir app e2e` (Chromium, validateur local) | 10 parcours sur 10 |
| `pnpm audit` | aucune vulnérabilité connue |
| recherche de secrets dans tout l'historique Git | aucun trouvé |

## Répétition sur un validateur local (clés jetables)

* `solana program deploy` du programme `solend`, puis mise à jour à la même adresse : réussis.
* Une mise à jour exige de nouveau, le temps de l'opération, le rent complet du programme.
* Un déploiement qui échoue **sans** `--buffer` affiche une phrase de récupération. Le guide impose `--buffer` et demande de ne jamais coller cette sortie quelque part.

## Coût estimé sur Devnet (rent lu le 2026-12-04, en lecture seule)

Environ 1,48 SOL pour les deux programmes et 0,013 SOL pour le marché. Prévois 3 SOL pour pouvoir mettre à jour.

## Non vérifié

* Rien n'a tourné sur Devnet : ni déploiement, ni commandes opérateur.
* La reprise d'un déploiement interrompu à mi chemin et `solana program close --buffers`.
* Aucun portefeuille d'extension réel. La CI n'a jamais tourné (aucun dépôt distant).
* La couverture de tests n'est pas mesurée, aucun outil n'est installé.
* `cargo-audit` et `pip-audit` ne sont pas installés : dépendances Rust et Python non contrôlées.
* Dans l'application, aucun test ne vérifie que les vues transmettent le bon minimum aux calculs. Le programme reste l'autorité.

## Ce qui attend une décision de ta part

1. Le déploiement Devnet : de préférence en lançant toi même les commandes du guide avec ton portefeuille.
2. La licence, avant toute publication.
3. L'adresse des commits : tous portent `154329494+LualApex624@users.noreply.github.com`.
4. L'installation éventuelle de `cargo-audit` et `pip-audit`.
