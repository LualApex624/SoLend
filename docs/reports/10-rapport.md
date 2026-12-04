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

## Corrections après la relecture

Le sous-agent qui rédigeait le guide 10 a signalé ces défauts. Chaque défaut de comportement a été reproduit par un test avant d'être corrigé (pour la boucle, après l'avoir déplacée telle quelle dans un module).

| Gravité | Défaut | Correction |
|---------|--------|------------|
| Moyenne | Une seule lecture ratée arrêtait `prices --every`, et les prix périmaient en cinq minutes | la lecture est dans la partie protégée de la boucle |
| Moyenne | `--every` sans plafond : au delà de 300 s les prix périmaient, et une valeur énorme faisait envoyer en rafale | entre 30 et 240 secondes |
| Moyenne | `pause --pool ""` visait tous les pools, reprise comprise | un nom vide n'est plus un nom absent |
| Faible | `risk-update` acceptait une autre `version` et un pool en double | refus expliqués |
| Faible | Un `--cluster` inconnu n'était refusé qu'après lecture de la clé | refusé en premier |
| Faible | Le commentaire de la marge de liquidation promettait plus qu'elle n'absorbe | commentaire corrigé, comportement inchangé |

Des tests couvrent aussi le choix du signataire, l'exigence d'un terminal, le contrôle de genèse face à un faux nœud local, l'arrêt après un envoi incertain et la lecture du minimum accepté.

## Tests

| Commande | Résultat |
|----------|----------|
| `./scripts/check.sh` (format, clippy sans avertissement, `anchor build`, tests Rust) | réussi, 173 tests Rust |
| ruff et pytest | réussis, 110 tests Python |
| lint, typecheck, tests et build web | réussis, 197 tests |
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
* Aucun test ne vérifie que les vues transmettent le bon minimum aux calculs, ni la ligne de commande `main.ts` (options, écriture des fichiers). Le programme reste l'autorité.

## Contrôles complémentaires (après ton feu vert)

Installés : `cargo-audit` 0.23.0, `cargo-llvm-cov` 0.9.3 avec le composant `llvm-tools-preview`, `pip-audit` 2.10.1, `pytest-cov` 7.1.0, `@vitest/coverage-v8` 5.1.2.

### Dépendances (`./scripts/audit.sh`)

| Périmètre | Résultat |
|-----------|----------|
| Web et Python | aucune vulnérabilité connue |
| Rust | 1 vulnérabilité, acceptée avec sa justification dans `.cargo/audit.toml` : RUSTSEC-2026-0620 (`curve25519-dalek` 4.1.3), limitée aux builds x86_64 compilés en nightly avec AVX-512 |
| Rust, avertissements | `bincode` non maintenu et `borsh` 0.9.3 (types de taille nulle) viennent des dépendances des programmes ; `ansi_term`, `derivative`, `libsecp256k1` et `paste` ne viennent que de LiteSVM, utilisé par les tests |

### Couverture (`./scripts/coverage.sh`, lignes exécutées par les tests unitaires)

| Périmètre | Lignes |
|-----------|--------|
| `crates/solend-math` | 95,9 % |
| moteur de risque Python (lignes et branches) | 98 % |
| web, `src` et `scripts/ops` | 47,3 % |

Les programmes tournent dans LiteSVM sous forme de binaires SBF : leur couverture **n'est pas mesurable** avec cet outil. Côté web, les vues et les composants ne sont exécutés que par les parcours navigateur, absents de ce chiffre.

### Tests ajoutés

* La ligne de commande est passée de `main.ts` à `cli.ts` pour pouvoir être testée, sans changement des commandes. Seule différence : une option inconnue donne un message au lieu d'une trace d'erreur.
* `app/tests/ops-cli.test.ts` (options, refus, lancement du script) et `app/e2e/cli.spec.ts` (fichiers écrits, refus sans confirmation, refus d'une confirmation arrivant par un tube).
* `app/e2e/minimum.spec.ts` : un pool relève son minimum après un emprunt, les vues Emprunt et Liquidations gardent le minimum accepté. Vérifié en remettant le minimum du pool dans chaque vue : le test échoue dans les deux cas.

Aucun défaut de comportement trouvé par ces tests.

## Ce qui attend une décision de ta part

1. Le déploiement Devnet : de préférence en lançant toi même les commandes du guide avec ton portefeuille.
2. La licence, avant toute publication.
3. L'adresse des commits : tous portent `154329494+LualApex624@users.noreply.github.com`.
4. L'installation éventuelle de `cargo-audit` et `pip-audit`.
