# Exercices SoLend

Réécris toi même quelques points clés du protocole, avec des tests pour te corriger.

| N° | Phase | Sujet | Difficulté | Durée | Progression |
|----|-------|-------|------------|-------|-------------|
| [01](ex01-market-address/README.md) | 2 | Dériver la PDA d'un marché | Facile | 20 min | [ ] |
| [02](ex02-utilization/README.md) | 3 | Taux d'utilisation | Facile | 15 min | [ ] |
| [03](ex03-borrow-rate/README.md) | 3 | Taux d'emprunt à kink | Moyenne | 30 min | [ ] |
| [04](ex04-interest-index/README.md) | 3 | Mise à jour de l'index d'intérêts | Moyenne à difficile | 45 min | [ ] |
| [05](ex05-deposit-shares/README.md) | 4 | Convertir un dépôt en parts | Facile à moyenne | 20 min | [ ] |
| [06](ex06-account-constraint/README.md) | 4 | Écrire une contrainte de compte Anchor | Moyenne | 30 min | [ ] |
| [07](ex07-max-borrow/README.md) | 5 | Montant maximal empruntable | Moyenne | 35 min | [ ] |
| [08](ex08-health-factor/README.md) | 5 | Health Factor | Moyenne | 30 min | [ ] |
| [09](ex09-scaled-debt/README.md) | 6 | La dette normalisée | Facile à moyenne | 25 min | [ ] |
| [10](ex10-repayment-rules/README.md) | 6 | Les règles du remboursement | Moyenne | 35 min | [ ] |
| [11](ex11-liquidation-quote/README.md) | 7 | Le calcul d'une liquidation | Difficile | 45 min | [ ] |
| [12](py12-historical-volatility/README.md) | 8 | La volatilité historique (Python) | Facile à moyenne | 25 min | [ ] |
| [13](py13-max-drawdown/README.md) | 8 | Le drawdown maximal (Python) | Moyenne | 30 min | [ ] |
| [14](ts14-parse-amount/README.md) | 8 bis | Lire un montant sans flottant (TypeScript) | Facile à moyenne | 30 min | [ ] |
| [15](ts15-compute-unit-limit/README.md) | 8 bis | Choisir la limite d'unités de calcul (TypeScript) | Facile | 20 min | [ ] |
| [16](ex16-minimum-and-crumb/README.md) | 9 | Le minimum de dette et la miette de collatéral | Moyenne à difficile | 40 min | [ ] |
| [17](ex17-missing-account-check/README.md) | 9 | Trouver la vérification de compte oubliée | Moyenne | 40 min | [ ] |
| [18](ts18-largest-offer/README.md) | 10 | La plus grande offre de liquidation acceptée (TypeScript) | Moyenne | 30 min | [ ] |
| [19](ts19-guarded-command/README.md) | 10 | Les garde-fous avant la signature (TypeScript) | Moyenne | 40 min | [ ] |

Guides associés : [phase 2](../docs/guides/02-squelette.md), [phase 3](../docs/guides/03-taux-d-interet.md), [phase 4](../docs/guides/04-pool-de-pret.md), [phase 5](../docs/guides/05-collateral-et-oracle.md), [phase 6](../docs/guides/06-emprunt.md) et [phase 7](../docs/guides/07-liquidation.md). Pour travailler sans modèle sous les yeux, fais l'exercice avant de lire les passages de code que le guide commente.

Guide des exercices Python : [phase 8](../docs/guides/08-moteur-de-risque.md). Leur mode d'emploi est [plus bas](#exercices-python-à-partir-du-12).

Guide des exercices TypeScript : [phase 8 bis](../docs/guides/08bis-interface-web.md). Leur mode d'emploi est [plus bas](#exercices-typescript-à-partir-du-14).

Guide des exercices 16 et 17 : [phase 9](../docs/guides/09-securite.md). Ils sont en Rust et suivent le mode d'emploi ci dessous. L'exercice 16 utilise `crates/solend-math` pour quelques outils, l'exercice 17 n'a aucune dépendance.

Guide des exercices 18 et 19 : [phase 10](../docs/guides/10-devnet.md). Ils sont en TypeScript et suivent [le mode d'emploi TypeScript](#exercices-typescript-à-partir-du-14). Aucun des deux ne contacte un réseau ni ne lit de clé.

## Mode d'emploi

1. Ouvre le `README.md` de l'exercice.
2. Écris ta réponse dans `src/lib.rs`, à la place de `todo!()`. Ne modifie pas les tests.
3. Lance les tests de cet exercice depuis la racine du dépôt (remplace le nom du paquet) :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml -p ex02-utilization
```

4. Pour tout lancer, sans t'arrêter au premier exercice en échec :

```bash
RUSTUP_TOOLCHAIN=stable cargo test --manifest-path exercises/Cargo.toml --no-fail-fast
```

5. Si tu bloques, déplie les indices un par un.
6. Quand tout passe, coche la case : `[x]`.

Il est normal que les tests échouent tant que `todo!()` est en place.

`RUSTUP_TOOLCHAIN=stable` utilise la version stable de Rust déjà installée au lieu de celle fixée par `rust-toolchain.toml`.

Ce dossier forme un espace de travail Cargo séparé : ton code n'entre jamais dans la compilation de l'application. Les exercices 02 à 05 et 07 à 11 utilisent `crates/solend-math` pour quelques outils. Chaque énoncé dit ce qu'il est interdit d'appeler.

## Exercices Python (à partir du 12)

Chaque exercice Python tient dans son dossier : un module à compléter, ses tests et son énoncé. Ils utilisent le Python du projet (`.venv`), sans paquet supplémentaire.

1. Ouvre le `README.md` de l'exercice.
2. Écris ta réponse dans le module (par exemple `historical_volatility.py`), à la place de `raise NotImplementedError`. Ne modifie pas le fichier de tests.
3. Lance les tests depuis la racine du dépôt (remplace le nom du dossier) :

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m pytest -p no:cacheprovider exercises/py12-historical-volatility
```

4. Quand tout passe, coche la case : `[x]`.

Il est normal que les tests échouent tant que `NotImplementedError` est levée.

Ces dossiers commencent par `py` et non par `ex` : l'espace de travail Cargo prend tout dossier `ex*` pour un paquet Rust. Ils restent aussi hors de `risk-engine/` : `scripts/check.sh` ne les lance pas, et ton code n'entre pas dans le moteur.

Tes modules Python complétés sont des réponses, au même titre que les fichiers `src/lib.rs` : les règles de la section « Tes réponses » s'appliquent à eux.

## Exercices TypeScript (à partir du 14)

Chaque exercice TypeScript tient dans son dossier : un fichier `.ts` à compléter, ses tests et son énoncé. Il suffit de Node 22.18 ou plus récent, qui lit le TypeScript directement : aucune installation, aucun paquet, aucune compilation.

1. Ouvre le `README.md` de l'exercice.
2. Écris ta réponse dans le fichier `.ts` qui ne finit pas par `.test.ts` (par exemple `parse-amount.ts`), à la place de `throw new Error("write your answer here")`. Ne modifie pas le fichier de tests.
3. Lance les tests depuis la racine du dépôt (remplace le chemin) :

```bash
node --test exercises/ts14-parse-amount/parse-amount.test.ts
```

4. Pour lancer tous les exercices TypeScript (garde les guillemets) :

```bash
node --test "exercises/ts*/*.test.ts"
```

5. Quand tout passe, coche la case : `[x]`.

Il est normal que les tests échouent tant que l'erreur `write your answer here` est levée. Node retire les types sans les vérifier : des tests réussis ne prouvent pas que les types sont justes.

Ces dossiers commencent par `ts` pour la même raison que les dossiers `py`. Ils restent hors de `app/` : les vérifications de l'application ne les lancent pas.

Tes fichiers TypeScript complétés sont aussi des réponses : les règles de la section « Tes réponses » s'appliquent à eux.

## Correction (sur demande)

Quand tu le souhaites, ouvre une **session séparée** et demande par exemple : « corrige mon exercice 03 ». Cette session :

* lance les tests de l'exercice ;
* explique chaque erreur avec des mots simples et un exemple chiffré ;
* donne **un indice avant la solution**, et ne montre la solution que si tu la demandes ensuite ;
* ne touche pas au code du projet (`crates/`, `programs/` et le reste hors de tes exercices).

## Tes réponses

Tes réponses t'appartiennent. Elles **ne sont pas commitées** et **ne sont pas écrasées** : aucune session ne doit les ajouter à Git, les remplacer ou les remettre à zéro. Avant un `git add`, vérifie que tes fichiers `src/lib.rs` n'en font pas partie.
