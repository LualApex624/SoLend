# Rapport de la phase 10 : Devnet

**Les programmes et un marché de démonstration sont déployés sur Devnet depuis le 2026-12-05** ([détails](#déploiement-sur-devnet-2026-12-05)). Les premières sections décrivent la préparation, faite avant toute transaction sur un réseau public.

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

## Non vérifié à la fin de la préparation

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

## Déploiement sur Devnet (2026-12-05)

Fait après ton feu vert, avec un portefeuille réservé à Devnet. Chaque envoi par les commandes opérateur a été confirmé par toi au terminal.

### Programmes

| Programme | Adresse | Signature du déploiement | Loyer |
|-----------|---------|--------------------------|-------|
| `solend` | `2iGjHE4R6AQgN86vrEeiYaHJqTfCrWe3W77CnmJPVtcz` | `5zapp41Y2mW925oNsBkVu7Ryw4bAgMm4AJjGAF2nhXZRAnEw1RpEMd8D79BiwPTzp47NDAwnnH9vsMG7V25ZToWq` | 1,19 SOL |
| `demo_oracle` | `38CVrSmnQGWNV9fgQAuc1yGLrtj6yQFFaWPWYGRRBTVk` | `3c3aiMqLDZBwGFTF4dphY9t7PNK8xpLspJD3Zsc4m5gak5nbedaHvNPXoq7c5Tp2b4VRyNWNYe9emvAbWKssWfyS` | 0,29 SOL |

Le code relu sur la chaîne est identique, octet pour octet, aux binaires compilés ici. L'autorité de mise à jour des deux programmes est le portefeuille de déploiement. Aucun buffer n'a gardé de SOL.

### Marché

* Marché de démonstration numéro 1 : `EjVxtN4mMA47HUzcRLSX7aGg7RFtLJg8tqFbZYkCv63M`, 10 transactions sur 10, environ 0,013 SOL. Relu par `export` : les trois pools ont les paramètres prévus, aucune position.
* Le marché numéro 0 (`4eaAPLKEGMbX5tE1nTU8aBhEv7enNFCN8RDLAfCRYenb`) est resté incomplet : 7 transactions sur 10, environ 0,009 SOL. Les marchés ne se suppriment pas.
* `prices --every 120` a republié les prix à plusieurs reprises.
* L'application lancée en local a chargé le marché, indiqué « Devnet » et affiché les vues Marchés, Liquidations et Risque sans erreur en console, sans portefeuille connecté.

### Défaut trouvé et corrigé

| Gravité | Défaut | Correction |
|---------|--------|------------|
| Moyenne | Un refus du nœud public pour excès de requêtes (HTTP 429) arrêtait la création du marché à mi chemin, et pouvait laisser un envoi à l'issue inconnue | `app/src/chain/rpc.ts` attend puis repose la requête, au plus cinq fois, pour ce code seulement. Utilisé par les commandes opérateur et par tout envoi, application comprise |

Reproduit avant la correction derrière un relais local qui refuse une requête sur cinq (`app/e2e/rate-limit.spec.ts`). Après la correction : `./scripts/check.sh` réussi (173 tests Rust, 110 tests Python, 211 tests web) et 13 parcours `pnpm --dir app e2e` sur 13.

### Parcours avec un portefeuille d'extension

Tu as signé depuis l'application, avec ton extension. Relu sur la chaîne : les six transactions ont réussi.

| Action | Instructions du programme | Montant | Signature |
|--------|---------------------------|---------|-----------|
| Dépôt | `OpenLenderPosition`, `Deposit` | 1 000 tUSDC | `3ajRMC7NT8rp3i2LskwrdP5KJGS2PMZqR3smTHcPwYQo4kMnQYVxYZ1go9PTHaoZsStw7Bu9VWheaLMTNxSRd9Nn` |
| Retrait partiel | `Withdraw` | 400 tUSDC | `4RhMQCQi8P9aCCobsYXtm7CG8dp8S5zehmELoCjBd8WeUqr4vY4Kqjo1KDjbLYK4fnihxjusxMkPPMepPaH64VA5` |
| Collatéral | `OpenBorrowPosition`, `DepositCollateral` | 10 tSOL | `2AyUhGumstccdyhQRKPoUJxCVAak2gfVywYagj8aR9Ygs3fAXqnh1ynLazKb8h4J3nW4yf1puxBecdKp4ccA8Zjz` |
| Emprunt | `Borrow` | 500 tUSDC | `3ovxfza7VT6mx4by5fNukgpXkvGUzN7XfWxWLHNabR5L9FWzWeRVCm2jc7ADLeJ25XzWVP5ovwHEQg63RydhnoCC` |
| Remboursement total | `Repay` | 500,000229 tUSDC | `3BYdSDxZdqF22KN1ukxEfiCp2coSBh7BZXonWWberZMzfx6QosSxhyWRTUcKgAoVkt4oTr2pdzHWj77JF4pkjMJ` |
| Retrait du collatéral | `WithdrawCollateral`, `CloseBorrowPosition` | 10 tSOL | `F9n2GWJMjy7ZFE9429LtazvfREU2Ha8fstzE1cEmdw4i8CddPeQUjsAMq97MyGq53ZwQ7JrYverL36oNKFigrjq` |

Les jetons de test venaient de `give-tokens` (200 tSOL, 100 tmSOL, 20 000 tUSDC), signature `3UCAofeEKpGjtdvC3RjBpBjDGBgnZZhfHT1fmVzrTQojwk3SDytHUwYQeHzm24gtoxV1TpVPyt9XMzWwdQ2KwoWE`. Après le parcours : aucune position d'emprunt (`export`), 600 tUSDC déposés dans le pool d'après l'application, et le portefeuille a retrouvé ses 200 tSOL. Les 0,000229 tUSDC manquants sont les intérêts payés. L'application a envoyé des transactions de version 0, son repli quand le portefeuille n'annonce pas la version 1.

Tu as aussi confirmé que le récapitulatif s'affichait avant chaque signature, dans l'application, pour ces six actions.

### Liquidation sur Devnet

Deux comptes de ton extension : le premier emprunte, le second liquide. Relu sur la chaîne : toutes les transactions ont réussi.

| Étape | Qui signe | Instructions | Signature |
|-------|-----------|--------------|-----------|
| Collatéral 10 tSOL | compte 1 | `OpenBorrowPosition`, `DepositCollateral` | `vMoG9Gx6nzmsEfx5UG7yWd7gcCw71Txm1YTCpvr6zQzmoZJ9u19sod9RBRxkc9syrLftjeufXSUtU2UPERPfVxM` |
| Second dépôt de 10 tSOL | compte 1 | `DepositCollateral` | `2niAXNfEtDtpsBiomgBRK9Ckaa2rEdE49keJrJB2oVZeHxZKissXCechTLYZVXxCiLzG4ErmGGBPaPryR6Tv6PQh` |
| Emprunt de 500 tUSDC | compte 1 | `Borrow` | `jFypgCaSkTg9yYS8kGWCBtWLdBDH7WxTeYUqLNAXk9qYWJ8rKZkV4bNMPYQGAfrr4t2EfezoUbVuRM3uvZWhEDf` |
| Prix du tSOL à 30 dollars | portefeuille de déploiement | `SetPrice` du `demo_oracle` | `47LTxURUrdBLAjuoM9NQ4qdiruGzB6x1zhHtTZCeZdwkMXqiz5of4oL2P7kTrQ76a7NwDScfFWfRGoajKrmrtAE4` |
| Liquidation | compte 2 | `Liquidate` | `4s3nhbjBZEz1UjSqB5V51zu7SzquYKfvjrKq3cf8rjEjWFDSJY5CpUg4SsXRnKt5nP1op8DSNFuhFcAK7P5E7cwZ` |
| Prix du tSOL remis à 150 dollars | portefeuille de déploiement | `SetPrice` du `demo_oracle` | `9i1zoTbXMWdb2VPMYSNoRVneepwXjkTgTemgf8jc9f4VM7Bf7xU6JZSMPn3UtbkFJ8cdMtYeTJ8HvUWJ6fej74Y` |

Les jetons du compte 2 venaient de `give-tokens` (signature `qV1XgyLgoj1c4n6sLzaNNEDU9xjz8MLHokio2DuyUPVUmbBt1upnjrTbLv8oWmR7gfgAji7ZxhymgmL382XsMmw`). Le second dépôt de 10 tSOL est venu d'un message d'erreur trompeur (voir plus bas) : le premier avait déjà abouti, d'où 20 tSOL verrouillés au lieu de 10. Le prix cible est donc passé de 60 à 30 dollars, pour garder la même santé.

| | Avant la liquidation | Après (relu avec `export`) |
|---|---|---|
| Collatéral du compte 1 | 20 tSOL | 11,249968465 tSOL |
| Dette du compte 1 | 500,0009 tUSDC | 250,000924 tUSDC |
| tSOL du compte 2 | 200 | 208,750031535 |
| tUSDC du compte 2 | 20 000 | 19 749,999099 |
| Facteur de santé | 0,96 environ | 1,08 environ, recalculé à 30 dollars |

Les valeurs correspondent au calcul du code. À 30 dollars, la santé valait environ 0,96, au dessus du seuil de 0,95 sous lequel toute la dette serait remboursable : le facteur de clôture de 50 % s'appliquait, et l'application proposait au plus 250,000457 tUSDC. Le compte 2 a reçu 8,75 tSOL pour environ 250 tUSDC payés, soit 262,50 dollars pour 250, donc le bonus de 5 %. La transaction de liquidation est de version 0 et a consommé 76 314 unités de calcul. Le prix de 150 dollars est de nouveau celui que montre l'application. Le compte 1 garde 11,25 tSOL verrouillés et 250 tUSDC de dette, qu'il peut rembourser avec la même application.

### Une erreur de WebSocket qui n'en était pas une

À trois reprises ce jour là, le nœud public a refusé la connexion WebSocket (une fois dans l'application, deux fois dans `prices --send`). Les trois messages parlaient d'un échec, alors que les transactions avaient abouti : le message disait seulement qu'elles pouvaient encore passer. L'application et les commandes déclarent donc un échec quand la chaîne a déjà tout accepté, et c'est ce qui a provoqué le second dépôt. 

Correction : quand une transaction signée échoue sans que son sort soit connu, `send` (`app/src/chain/send.ts`) interroge le nœud avec `getSignatureStatuses` toutes les 2 secondes, pendant 90 secondes au plus. Si la transaction est confirmée, l'envoi réussit. Si le nœud la dit traitée et refusée, l'erreur le dit. Si elle n'apparaît jamais, l'erreur d'origine est rendue avec sa signature. Une transaction dont le blockhash a expiré n'est pas suivie, puisqu'elle ne peut plus passer. L'application et les commandes opérateur passent par la même fonction. Vérifié : trois tests unitaires du suivi, trois tests de `send` (dont un rouge sans la correction) et un parcours `pnpm --dir app e2e` qui crée un marché complet sur un validateur local avec un WebSocket refusé (rouge sans la correction, 10 transactions réussies avec). Après la correction : `./scripts/check.sh` réussi (217 tests web) et 14 parcours `pnpm --dir app e2e` sur 14. Pas rejoué sur Devnet.

### Non vérifié

* Un seul type de portefeuille d'extension, dont le nom n'a pas été relevé, et aucune transaction de version 1 depuis une extension.
* `risk-update`, `pause` et la mise à jour d'un programme n'ont pas tourné sur Devnet.
* Les lectures de l'application ne reposent pas une requête refusée, seuls les envois le font.
* Le suivi d'une transaction après un refus de WebSocket n'a été éprouvé que sur un validateur local. Sur Devnet, le refus a été observé trois fois le 2026-12-06, avant la correction.

## Publication

Décidé le 2026-12-06 : licence MIT (titulaire : Paul-Alex YAO #LualApex624), dépôt public `LualApex624/SoLend`, adresse des commits `154329494+LualApex624@users.noreply.github.com` (l'adresse privée de GitHub, qui correspond à ton compte). Avant de pousser, une recherche de secrets et de données personnelles dans les 96 commits n'a rien trouvé : pas de clé, pas de jeton, pas de chemin personnel, aucun fichier de keypair ni `.env` dans l'historique, aucun fichier de plus d'un mégaoctet, et aucune de tes adresses de portefeuille dans les fichiers suivis. Elle ne distingue pas une clé secrète en base58 d'une signature de transaction, qui lui ressemble : les signatures du rapport sont publiques, et aucune clé n'a jamais été affichée dans cette session. La branche `main` et les tags ont été poussés. Les branches de travail restent locales.
