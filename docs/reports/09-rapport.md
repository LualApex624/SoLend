# Rapport de la phase 9 : revue de sécurité

## Méthode

Skills `security-review`, `solana-dev` (liste de contrôle `security.md`) et `code-review`. Ce dernier demande des sous-agents parallèles : ses deux axes (normes, cahier des charges) ont été passés par l'agent principal, les sous-agents étant réservés aux guides et exercices. Ce n'est **pas un audit indépendant**.

## Défauts trouvés et corrigés (test écrit avant la correction)

| Gravité | Défaut | Correction |
|---------|--------|------------|
| Moyenne | Une miette de collatéral laissée par une liquidation empêchait de constater la créance perdue | `DustCollateralRemaining` (`crates/solend-math/src/liquidation.rs:94`) |
| Moyenne | Un `min_borrow` relevé bloquait les remboursements partiels et ouvrait la dette entière à la liquidation | minimum applicable (`liquidation.rs:105`, `programs/solend/src/state/loan.rs:57`) |
| Faible | Des filtres de prix trop stricts pouvaient arrêter les liquidations | planchers 30 s et 50 bps (`state/config.rs:12`) |
| Faible | Un déploiement « devnet » acceptait toute chaîne autre que le mainnet | empreinte de genèse exigée (`app/src/config/deployment.ts:72`) |
| Faible | Aucune politique de contenu dans la build web | balise CSP (`app/vite.config.ts:21`) |
| Faible | Envoi signé puis confirmation en échec : aucune signature affichée, risque de double action | signature conservée (`app/src/chain/errors.ts:53`) |
| Faible | La marge d'intérêts laissait passer un remboursement partiel que le programme refuserait | reste jugé sur la dette actuelle (`app/src/math/intents.ts:168`) |
| Faible | Solde de SOL insuffisant annoncé comme solde de token | message couvrant les deux cas |
| Faible | `apply` ne datait pas une baisse de seuil et n'avertissait pas des positions atteintes | date et avertissement (`risk-engine/solend_risk/pool_config.py:56`) |
| Faible | Le moteur acceptait des séries hebdomadaires, des colonnes en double, et plantait sur un entier géant | refus expliqués, planchers ajoutés au schéma |

Les trois défauts d'envoi, de marge et de message, ainsi que plusieurs trous de tests (propriétaire d'un compte, lecture sans flottant, branchement de la limite de calcul) ont été signalés par le sous-agent qui rédigeait le guide 08 bis, puis vérifiés ici.

## Tests

| Commande | Résultat |
|----------|----------|
| `./scripts/check.sh` (format, clippy sans avertissement, `anchor build`, tests Rust) | réussi, 166 tests Rust |
| ruff et pytest | réussis, 110 tests Python |
| lint, typecheck, tests et build web | réussis, 137 tests |
| `pnpm --dir app e2e` (Chromium, validateur local) | 9 parcours sur 9 |
| `pnpm audit` | aucune vulnérabilité connue |

Nouveau fichier `programs/solend/tests/security.rs` : 16 tests (faux coffres, autre marché, programme de token étranger, intérêts oubliés). En retirant volontairement l'accumulation des intérêts dans trois instructions, 4 tests échouaient ; le code a ensuite été rétabli.

## Vérifié sans défaut

Aucun `f64`, `unwrap`, conversion `as`, `unsafe`, `init_if_needed` ni `remaining_accounts` dans les programmes et le calcul ; contrôle des débordements actif en release ; la CI n'a qu'un droit de lecture.

## Risques acceptés ou connus

* Un prix peut être choisi parmi ceux encore frais si le pool ne fixe pas son compte de prix.
* Le close factor vaut par appel ; avec un seuil proche de 95 %, une liquidation partielle peut baisser le Health Factor.
* Le responsable du risque peut relever le bonus immédiatement et baisser le seuil de 5 points par heure.
* L'autorité de mise à jour du programme, et les autorités des mints (gel compris), sont au dessus de ces règles.
* Une dette passée sous un minimum relevé peut garder une miette de collatéral.
* Une dette totale dépassant un `u64` bloquerait un pool (montants irréalistes). Les arrondis de `min_borrow` sont favorables d'une unité à l'emprunteur.
* Le stress test ne fait chuter que l'actif moteur ; un krach d'un seul jour peut échapper au quantile à 99 % ; un CSV est toujours étiqueté « historique ».
* Le validateur local écoute sur toutes les interfaces. La CSP n'interdit l'encadrement qu'avec un en-tête HTTP à poser chez l'hébergeur.

## Écart avec le cahier des charges

« Les paramètres validés sont transmis au programme par une configuration contrôlée » n'est couvert qu'à moitié : `apply` produit un fichier, mais rien n'exporte la configuration lue sur la chaîne ni ne prépare la transaction `update_risk_config`. Prévu en phase 10, avec simulation, récapitulatif et accord explicite avant tout envoi.

## Non vérifié

* `cargo-audit` et `pip-audit` ne sont pas installés : les dépendances Rust et Python n'ont pas été contrôlées (installation à approuver).
* Aucun portefeuille d'extension réel essayé. La CI n'a jamais tourné.
* Les événements ne sont pas vérifiés par les tests.

## Documents mis à jour

ADR-0011 (nouvelle), ADR 0003, 0007 et 0008, diagrammes `workflow/02`, `03`, `05` et `06` (41 diagrammes rendus sans erreur), glossaire, architecture, `SECURITY.md`, `CHANGELOG.md`, README de l'application et du moteur. Les guides 06 et 07 et les exercices 10 et 11 décrivent les règles de leur tag, avant cette phase : ils n'ont pas été modifiés.

## Suite

Phase 10 : vérification et préparation du déploiement Devnet.
