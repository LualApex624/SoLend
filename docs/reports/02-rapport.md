# Rapport de la phase 2 : squelette

## Fait

* Espace de travail Anchor 1.2.2 : `crates/solend-math` (vide), `programs/solend` (création d'un marché), `programs/demo-oracle` (vide).
* Harnais de test LiteSVM, script `scripts/check.sh`, contrôle des secrets `scripts/check-secrets.sh`, workflow GitHub Actions.
* `README.md`, `SECURITY.md`, `CHANGELOG.md`.
* Corrections des incohérences relevées à la relecture des guides 0 à 1 bis (formule du taux, précision de la dette normalisée, champ de date de dernière baisse du seuil, scénario chiffré, schémas).

## Décisions prises

* `anchor-spl` active `token_2022` uniquement parce que la génération de l'IDL de la version 1.2.2 l'exige. Le programme n'accepte toujours que SPL Token.
* Compilation locale avec les platform-tools v1.57 déjà installés (`--tools-version v1.57`) et `RUSTUP_TOOLCHAIN=stable` (identique à 1.97.1) pour ne rien télécharger de plus.

## Incident

Un `anchor init --help` lancé depuis le dossier d'une crate téléchargée a fait installer et activer Solana CLI 3.0.0, télécharger les platform-tools v1.51.1 (1,2 Go) et ajouter une toolchain rustup. Avec ton accord, la version 4.1.2 a été réactivée et vérifiée. Les fichiers ajoutés restent sur le disque :

* `~/.local/share/solana/install/releases/3.0.0`
* `~/.cache/solana/v1.51.1`
* la toolchain rustup `1.84.1-sbpf-solana-v1.51.1`

La CLI Solana n'a pas de fichier de configuration utilisateur sur cette machine : mainnet-beta, signalé en phase 0, est sa valeur par défaut.

## Tests

| Commande | Résultat |
|----------|----------|
| `cargo fmt --all --check` | réussi |
| `cargo clippy --all-targets -- -D warnings` | réussi |
| `anchor build --tools-version v1.57` | réussi |
| `cargo test` | 1 test, 1 réussi |
| GitHub Actions | non lancé : aucun dépôt distant |

## Suite

Phase 3 : mathématiques en virgule fixe et taux d'intérêt, tests d'abord.
