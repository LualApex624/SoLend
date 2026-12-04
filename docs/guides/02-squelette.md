# Guide de la phase 2 : le squelette

Temps de lecture : 10 à 15 minutes. Un exercice : [01, dériver la PDA d'un marché](../../exercises/ex01-market-address/README.md).

Sources : le code au tag Git `phase-2-skeleton` et le [rapport de phase](../reports/02-rapport.md). Les numéros de ligne cités valent pour ce tag (les fichiers de `programs/` sont identiques au tag `phase-3-interest`). Le code a pu évoluer depuis : `git show phase-2-skeleton:programs/solend/src/lib.rs` affiche par exemple un fichier tel qu'il était.

## 1. But de la phase et place dans le protocole

Les phases 0 et 1 ont fixé les règles et dessiné les plans. La phase 2 répond à une question : **a-t-on un projet qui compile, se teste et se vérifie, avant d'y mettre de la finance ?**

Elle livre :

* un espace de travail avec trois paquets : `programs/solend`, `programs/demo-oracle` (vide) et `crates/solend-math` (vide à ce tag) ;
* une seule instruction métier, `initialize_market` ;
* un harnais de test avec LiteSVM et un premier test ;
* des garde-fous : `scripts/check.sh`, `scripts/check-secrets.sh` et un workflow GitHub Actions.

```mermaid
flowchart LR
    T["Test Rust (tests/market.rs)"] --> H["Harnais Env (LiteSVM, dans le processus)"]
    H -->|"transaction signée"| S["Programme solend : initialize_market"]
    S -->|"CPI de création de compte"| SYS["System Program"]
    S -->|"écrit"| M["Compte Market (PDA)"]
    M -.->|"champ oracle_program"| O["Programme demo_oracle (vide)"]
    S -.->|"à relier à partir de la phase 4"| MATH["crates/solend-math"]
```

Le `Market` est la racine du protocole. Les pools, puis les positions, se rattacheront à lui. Il fixe qui administre, qui gère le risque et d'où viennent les prix.

La chaîne de vérification mérite aussi un dessin, car son ordre compte.

```mermaid
flowchart LR
    SRC["Code Rust"] -->|"anchor build"| SO["target/deploy (fichiers .so)"]
    SO -->|"chargés par LiteSVM"| TEST["cargo test"]
```

## 2. Les concepts

### Côté finance

* **Marché** (`Market`) : la configuration commune à un groupe de pools. Il ne contient aucun argent.
* **Créateur** : la personne qui appelle `initialize_market`. Elle devient le premier administrateur.
* **Administrateur** (`admin`) : le rôle qui créera les pools et réglera les taux. Il pourra être transféré en deux temps, d'où le champ `pending_admin`.
* **Responsable du risque** (`risk_authority`) : le rôle qui ajustera les paramètres de sécurité.
* **Programme d'oracle** (`oracle_program`) : le programme autorisé à fournir les prix. Il est fixé à la création, et aucune instruction prévue ne permet de le changer.

### Côté Solana

* **Programme et comptes** : le programme ne garde rien en mémoire entre deux appels. L'état vit dans des comptes passés à chaque instruction.
* **Identifiant de programme** : l'adresse du programme, déclarée dans le code avec `declare_id!`.
* **PDA** : une adresse calculée à partir de graines et de l'identifiant du programme, sans clé privée. Le **bump** est un octet ajouté aux graines pour que le résultat soit une adresse valide (hors de la courbe des clés publiques). Le **bump canonique** est le premier qui convient en partant de 255.
* **Rent** : un dépôt en lamports (1 SOL = 10^9 lamports) qui rend un compte permanent.
* **CPI** : l'appel d'un programme par un autre. Ici, `solend` demande au System Program de créer le compte.
* **Anchor** : le cadriciel qui génère les vérifications de comptes, la sérialisation et l'**IDL** (la description de l'interface).
* **Discriminateur** : 8 octets placés en tête d'un compte Anchor, calculés à partir du nom de son type. Ils empêchent de faire passer un compte d'un type pour un autre.
* **LiteSVM** : une machine Solana légère qui tourne dans le processus de test. Aucune transaction ne part sur un réseau.

### Un exemple chiffré : combien pèse un marché ?

| Champ | Type | Octets |
|-------|------|--------|
| `creator` | `Pubkey` | 32 |
| `market_id` | `u16` | 2 |
| `admin` | `Pubkey` | 32 |
| `pending_admin` | `Pubkey` | 32 |
| `risk_authority` | `Pubkey` | 32 |
| `oracle_program` | `Pubkey` | 32 |
| `bump` | `u8` | 1 |
| **Total des champs** (`Market::INIT_SPACE`) | | **163** |
| Discriminateur | | 8 |
| **Taille du compte** | | **171** |

Avec le réglage de rent par défaut des bibliothèques Solana (6 960 lamports par octet, 128 octets de métadonnées comptés en plus), le dépôt vaut :

```
(128 + 171) × 6 960 = 2 081 040 lamports, soit environ 0,0021 SOL
```

La valeur exacte sur un réseau donné se lit sur ce réseau.

Autre calcul utile : `market_id` est un `u16`, donc chaque créateur dispose de 65 536 numéros. En **little endian**, l'octet de poids faible vient en premier : le numéro 300 (soit `1 × 256 + 44`) s'écrit `[44, 1]`.

## 3. Lecture commentée des passages clés

Si tu veux faire l'exercice 01 sans modèle, fais le avant de lire le passage 3.

### Passage 1 : l'espace de travail

Fichier `Cargo.toml` à la racine.

* Lignes 1 à 4 : la liste des membres. La ligne 3 exclut `exercises/`, pour que tes essais ne cassent jamais l'application.
* Lignes 10 à 21 : les versions partagées. Le signe `=` (par exemple ligne 11) fige une version exacte, pour qu'une mise à jour soit toujours un choix.
* Lignes 23 à 26 : le profil `release`, celui du programme déployé. La ligne importante est la 24 :

```toml
overflow-checks = true
```

En mode release, Rust ne vérifie pas les dépassements par défaut : `0u64 − 1` deviendrait le plus grand entier possible. Avec ce réglage, le programme s'arrête et la transaction est annulée.

Dans `programs/solend/Cargo.toml`, la ligne 9 demande deux sorties : `cdylib` (le binaire déployable) et `lib` (pour que les tests importent les types). La ligne 29 importe `demo-oracle` avec `no-entrypoint` : les tests connaissent son identifiant sans embarquer un second point d'entrée.

### Passage 2 : la porte d'entrée du programme

Fichier `programs/solend/src/lib.rs`, lignes 10 à 25.

* Ligne 10 : `declare_id!` fixe l'adresse du programme. Elle est répétée dans `Anchor.toml`, ligne 12.
* Ligne 12 : `#[program]` transforme chaque fonction du module en instruction.
* Lignes 17 à 24 : la fonction ne fait que déléguer à `instructions`. Le fichier `lib.rs` reste ainsi un sommaire des instructions.

Les arguments (`market_id`, `risk_authority`, `oracle_program`) sont des données. Les comptes, eux, arrivent par `Context<InitializeMarket>`.

### Passage 3 : les vérifications déclaratives

Fichier `programs/solend/src/instructions/market.rs`, lignes 5 à 19.

C'est le passage le plus important de la phase. La structure `InitializeMarket` dit ce que le programme exige **avant** d'exécuter la moindre ligne métier.

| Lignes | Exigence | Ce que cela empêche |
|--------|----------|---------------------|
| 6 | `#[instruction(market_id: u16)]` rend l'argument visible dans les contraintes | |
| 8 et 9 | Le créateur signe et peut être débité | Créer un marché au nom d'un autre |
| 10 à 13 | `init` crée le compte, le créateur paie, la taille est `8 + Market::INIT_SPACE` | Réécrire un marché existant |
| 14 | Les graines : un préfixe texte, la clé du créateur, le numéro du marché en deux octets | Présenter une adresse choisie à la main |
| 15 | `bump` sans valeur : Anchor cherche le bump canonique | Plusieurs adresses valides pour le même marché |
| 18 | `Program<'info, System>` impose le vrai System Program | Une CPI vers un programme imposteur |

`initialize_market` est ouvert à tout le monde. Ce n'est pas un problème ici : comme la clé du créateur fait partie des graines, personne ne peut occuper à l'avance le marché numéro 7 d'une autre personne.

### Passage 4 : l'écriture de l'état

Même fichier, lignes 21 à 37, avec `programs/solend/src/state/market.rs`, lignes 5 à 17.

Le corps de l'instruction (lignes 27 à 35) écrit **tous** les champs en une fois avec `set_inner`. Le compilateur refuse une structure incomplète : ajouter un champ à `Market` oblige à décider de sa valeur initiale.

Trois détails à remarquer :

* ligne 30 : le créateur devient administrateur ;
* ligne 31 : `pending_admin` vaut la clé nulle (`Pubkey::default()`), ce qui signifie « aucun transfert en cours » ;
* ligne 34 : le bump est enregistré, pour que les instructions futures vérifient l'adresse sans le rechercher à nouveau.

Dans l'état, le commentaire de la ligne 8 explique une subtilité : `creator` sert à retrouver l'adresse et ne donne plus aucun droit une fois l'administration transférée. L'attribut `#[account]` (ligne 5) ajoute le discriminateur et `InitSpace` (ligne 6) calcule la taille.

### Passage 5 : le harnais de test

Fichier `programs/solend/tests/common/mod.rs`.

* Ligne 15 : les binaires sont lus dans `target/deploy`.
* Lignes 22 à 29 : `Env::new` démarre une machine neuve et charge les deux programmes. Sans compilation préalable, le message de la ligne 26 te le dit.
* Lignes 39 à 49 : `send` signe et envoie une transaction. La ligne 45 renouvelle le blockhash, sinon deux transactions identiques seraient vues comme un doublon.
* Lignes 51 à 54 : `account` relit un compte et vérifie son discriminateur.
* Lignes 70 à 79 : `assert_error` exige un refus **avec le bon nom d'erreur**. Il n'est pas encore utilisé à ce tag, il servira dès qu'un refus sera testé.

Le test de `programs/solend/tests/market.rs` (lignes 9 à 36) suit un schéma que tu reverras partout : préparer (lignes 11 à 14), construire l'instruction (16 à 28), envoyer (29), relire et vérifier (31 à 35).

## 4. Erreurs et failles à éviter

Au tag `phase-2-skeleton`, il existe **un seul test** : `creator_becomes_admin_of_a_new_market`.

| Erreur ou faille | Conséquence | Test qui la détecte |
|------------------|-------------|---------------------|
| Enregistrer un autre administrateur que le créateur | Le marché appartient à la mauvaise personne | `creator_becomes_admin_of_a_new_market` (ligne 32) |
| Intervertir `risk_authority` et `oracle_program` | Mauvais rôle, mauvaise source de prix | `creator_becomes_admin_of_a_new_market` (lignes 33 et 34) |
| Démarrer avec un transfert d'administration en cours | Un tiers pourrait accepter le rôle | `creator_becomes_admin_of_a_new_market` (ligne 35) |
| Changer l'ordre des graines ou l'encodage du numéro dans le programme | Les clients ne retrouvent plus le compte | `creator_becomes_admin_of_a_new_market` (l'envoi échoue, ligne 29) |
| Réserver un compte trop petit | La sérialisation échoue | `creator_becomes_admin_of_a_new_market` (ligne 29) |

Ce qu'**aucun test existant** ne détecte à ce tag, et qu'il faut surveiller à la relecture :

* les champs `creator`, `market_id` et `bump` ne sont pas vérifiés après écriture ;
* aucune seconde initialisation du même marché n'est tentée ;
* un marché peut être créé avec n'importe quelle adresse comme `oracle_program` ou `risk_authority`, y compris la clé nulle ;
* retirer `overflow-checks` ne ferait échouer aucun test ;
* modifier le programme sans relancer `anchor build` laisse les tests tourner sur **l'ancien binaire**. C'est pour cela que `scripts/check.sh` compile (ligne 13) avant de tester (ligne 15).

Une leçon d'environnement figure dans le rapport de phase : un `anchor init --help` lancé depuis le dossier d'une crate téléchargée a installé et activé une autre version de la CLI Solana. `Anchor.toml` fixe des versions (lignes 2 et 3) et la commande `anchor` agit dessus. Il faut savoir dans quel dossier on la lance. Le rapport note aussi que le workflow GitHub Actions n'a pas encore tourné, faute de dépôt distant.

## 5. À retenir

1. La phase 2 construit l'atelier : trois paquets, une instruction, un test, des vérifications automatiques.
2. Les contraintes de la structure `#[derive(Accounts)]` sont la première ligne de défense.
3. Une PDA est une règle d'unicité : mêmes graines, même adresse. L'ordre et l'encodage comptent à l'octet près.
4. Tout compte a une taille à prévoir (8 octets de discriminateur plus les champs) et un rent à payer.
5. LiteSVM teste le binaire compilé : on compile, puis on teste.

## 6. Questions d'auto évaluation

1. Pourquoi la clé du créateur fait-elle partie des graines, et pourquoi la garder dans le compte après un transfert d'administration ?
2. Si l'on ajoute un champ `u64` à `Market`, quelle devient la taille du compte ?
3. Quels sont les deux octets de graine pour le marché numéro 513 ?
4. Que se passe-t-il si le même créateur appelle deux fois `initialize_market` avec le même numéro ?
5. Tu corriges une ligne du programme, tu lances seulement `cargo test` et tout passe. Que peux tu en conclure ?

## Réponses

1. Elle réserve à chaque créateur son propre espace de numéros, donc personne ne peut lui prendre une adresse. Elle reste nécessaire pour recalculer l'adresse, qui ne change pas quand l'administrateur change.
2. `8 + 163 + 8 = 179` octets.
3. `513 = 2 × 256 + 1`, donc `[1, 2]` en little endian.
4. Le second appel échoue : `init` ne peut pas créer un compte qui existe déjà. Aucun test ne le vérifie à ce tag.
5. Rien sur ta correction : LiteSVM a chargé l'ancien fichier `.so`. Il faut reconstruire les programmes avant de tester.
