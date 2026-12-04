# Guide de la phase 5 : collatéral et oracle

Temps de lecture : 10 à 15 minutes. Deux exercices : [07, montant maximal empruntable](../../exercises/ex07-max-borrow/README.md) et [08, Health Factor](../../exercises/ex08-health-factor/README.md).

Sources : le code au tag Git `phase-5-collateral-oracle`, le [rapport de phase](../reports/05-rapport.md) et les décisions [ADR 0002](../adr/0002-isolated-positions.md), [ADR 0003](../adr/0003-pyth-oracle-and-price-validity.md) et [ADR 0008](../adr/0008-governance-and-risk-bounds.md). Les numéros de ligne cités valent pour ce tag : `git show phase-5-collateral-oracle:programs/solend/src/oracle.rs` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis.

## 1. Objectif de la phase

Avant de prêter à quelqu'un, il faut une garantie et un moyen de la mesurer. La phase 5 répond à : **comment bloquer un collatéral, lire un prix digne de confiance et refuser tout retrait qui laisserait la dette mal couverte ?**

Elle livre :

* le compte `BorrowPosition` et les instructions `open_borrow_position`, `deposit_collateral`, `withdraw_collateral`, `close_borrow_position` ;
* les modules `oracle` (la seule porte d'entrée d'un prix) et `solvency` (la règle de LTV) ;
* `solend_math::health` : valeur en dollars, limite d'emprunt, Health Factor ;
* `update_risk_config`, et le programme `demo_oracle` qui publie des prix de test.

L'instruction `borrow` n'existe pas encore : elle arrive en phase 6.

```mermaid
flowchart LR
    B["Emprunteur"] -->|"open_borrow_position"| POS["Compte BorrowPosition (PDA)"]
    B -->|"deposit_collateral"| CV["Coffre collateral_vault"]
    CV -->|"withdraw_collateral"| B
    ORA["Comptes de prix de l'oracle du marché"] -.->|"PriceUpdateV2"| L["oracle::load_asset"]
    L -.->|"prix validés"| S["solvency : règle de LTV"]
    POS -.->|"collatéral et dette"| S
    S -.->|"autorise ou refuse le retrait avec dette"| CV
    R["admin ou risk_authority"] -->|"update_risk_config"| P["Pool : paramètres de risque"]
    P -.->|"LTV, âge et confiance des prix"| S
```

**Comment le lire.** Les flèches pleines sont des instructions ou des mouvements de tokens. Les flèches pointillées montrent quelles informations alimentent la décision.

Déposer une garantie ne crée aucun risque, donc aucun prix n'est lu. La retirer quand on doit de l'argent en crée un : le programme exige alors deux prix valides.

## 2. Les concepts

### Côté finance

* **Collatéral** : l'actif laissé en garantie. Il n'est jamais prêté et ne rapporte rien (ADR 0002).
* **Position isolée** : une `BorrowPosition` lie un seul pool de collatéral à un seul pool de dette.
* **LTV** : la part de la valeur du collatéral que l'on peut emprunter.
* **Seuil de liquidation** : la part de cette valeur comptée dans le Health Factor. Il est plus haut que le LTV, ce qui laisse une marge.
* **Health Factor** (HF) : `valeur collatéral × seuil / valeur dette`. Sous 1, la position est liquidable (phase 7).
* **Intervalle de confiance** : l'incertitude publiée avec un prix. `150,00 ± 0,15` signifie que le vrai prix est incertain à 15 cents près.
* **Prix périmé** : un prix plus vieux que `max_price_age_secs`.

### Côté Solana

* **Oracle** : un programme qui écrit des prix dans des comptes. Notre programme ne les « appelle » pas, il **lit leurs données** dans la même transaction.
* **Tout compte est fourni par l'appelant.** Un compte de prix peut donc être faux : il faut vérifier son propriétaire, son adresse, son format et son contenu.
* **`UncheckedAccount`** : un compte qu'Anchor ne vérifie pas. Le commentaire `CHECK` dit où la vérification est faite.
* **`Option<...>`** : un compte facultatif dans la liste des comptes d'une instruction.
* **`demo_oracle`** : un programme de démonstration qui écrit des prix au format Pyth. Il fait confiance à celui qui publie : jamais avec de vrais fonds.

### Un exemple chiffré : Bob et ses 100 SOL

Prix publiés : SOL à `150,00 ± 0,15` $ et USDC à `1,000 ± 0,001` $. LTV 70 %, seuil 80 %.

```
valeur collatéral (cas bas)   = 100 × (150,00 − 0,15)    = 14 985,00 $
dette maximale en dollars     = 14 985,00 × 70 %         = 10 489,50 $
en USDC (dette au cas haut)   = 10 489,50 / 1,001        = 10 479,020979 USDC
HF après emprunt de 8 000     = 100 × 150 × 80 % / 8 000 = 1,50
```

Pour **prendre du risque**, le collatéral est évalué au bas de l'intervalle et la dette au haut. Le HF, lui, utilise les prix centraux, pour ne pas liquider quelqu'un à cause de la seule incertitude.

Bob doit 8 000 USDC : il peut reprendre jusqu'à 23,656990323 SOL. Il lui en reste alors 76,343009677, qui autorisent exactement 8 000 USDC.

Au jour 210 du [scénario](../../workflow/01-workflow-complet.md), SOL tombe à 78 $ et la dette vaut 6 440,806274 USDC : `HF = 100 × 78 × 80 % / 6 440,806274 = 0,9688`. La position serait liquidable.

## 3. Lecture commentée des passages clés

Le passage 4 contient les réponses des exercices 07 et 08. Pour les écrire sans modèle, fais les d'abord.

### Passage 1 : ouvrir une position isolée

Fichier `programs/solend/src/instructions/borrow_position.rs`, lignes 5 à 29 et 44 à 62.

| Lignes | Exigence | Ce que cela empêche |
|--------|----------|---------------------|
| 11 | Les deux pools sont différents (`SamePool`) | Se garantir avec le token que l'on emprunte |
| 12 | Les deux pools sont du même marché (`PoolMismatch`) | Mêler des règles ou des oracles différents |
| 15 à 26 | La position est une PDA de `"borrow"`, des deux pools et du propriétaire | Deux positions pour la même paire, ou une adresse choisie |
| 57 à 59 | Fermeture seulement sans collatéral ni dette | Effacer une dette en fermant son dossier |

Le compte lui même (`programs/solend/src/state/borrow.rs`, lignes 6 à 17) tient en quelques champs, dont `collateral_amount` et `scaled_debt`.

### Passage 2 : retirer du collatéral

Fichier `programs/solend/src/instructions/collateral.rs`, lignes 57 à 126, avec `programs/solend/src/state/collateral.rs`, lignes 34 à 47.

```rust
// Without debt the collateral is the owner's alone: no oracle may hold it back.
if accounts.position.scaled_debt > 0 {
```

1. Lignes 90 à 92 : `release_collateral` diminue la position et le total du pool. Elle ne regarde pas la dette, son commentaire le dit.
2. Ligne 94 : sans dette, on passe directement au transfert. Ni prix ni pause ne retiennent l'utilisateur.
3. Lignes 95 à 99 : avec dette, les deux comptes de prix sont obligatoires (`MissingOracleAccounts`).
4. Lignes 100 et 101 : le pool de dette accumule ses intérêts **avant** le contrôle.
5. Lignes 102 à 110 : la règle de LTV porte sur le collatéral **restant**.
6. Lignes 112 à 119 : le pool signe la sortie des tokens. En cas de refus plus haut, la transaction est annulée et la diminution de la ligne 90 disparaît avec elle.

Dans la liste des comptes, `has_one = market` sur les deux pools (lignes 61 à 64) interdit de présenter un autre marché, donc un autre oracle.

Le dépôt (lignes 12 à 55) est plus simple. `lock_collateral` (`state/collateral.rs`, lignes 11 à 32) refuse la pause, le montant nul, un actif sans seuil et le dépassement de `collateral_cap`.

### Passage 3 : accepter un prix

Fichier `programs/solend/src/oracle.rs`, lignes 16 à 68. C'est la défense la plus importante de la phase.

| Lignes | Règle | Erreur |
|--------|-------|--------|
| 23 à 27 | Le compte appartient à `market.oracle_program` | `InvalidOracleAccount` |
| 28 à 31 | C'est le compte fixé par le pool, s'il y en a un | `InvalidOracleAccount` |
| 32 à 34 | Les données se lisent comme un `PriceUpdateV2` | `InvalidOracleAccount` |
| 35 à 38 | Vérification `Full` | `PriceNotVerified` |
| 41 à 44 | Bon identifiant de flux | `PriceFeedMismatch` |
| 45 à 51 | Pas plus vieux que `max_price_age_secs` | `StalePrice` |
| 52 à 55 | Prix positif, exposant entre −18 et 12 | `InvalidPrice` |
| 57 à 61 | Incertitude sous `max_confidence_bps` | `ConfidenceTooWide` |

Le propriétaire est vérifié à la main (commentaire de la ligne 22) parce que le programme d'oracle de confiance change d'un marché à l'autre. La ligne 28 accepte toute adresse quand `price_account` vaut la clé nulle, ce que la création de pool n'autorise que pour les récepteurs Pyth connus.

La confiance est comparée sans division : `conf × 10 000 <= price × max_confidence_bps`.

### Passage 4 : la règle de solvabilité

Fichier `programs/solend/src/solvency.rs`, lignes 14 à 36, et `crates/solend-math/src/health.rs`, lignes 60 à 110.

`require_within_borrow_limit` lit les deux prix (lignes 23 à 25), calcule la dette actuelle avec l'index du pool de dette (ligne 26), puis la limite (lignes 27 à 33) et exige `dette <= limite` (ligne 34). La phase 6 pourra réutiliser la même règle pour l'emprunt.

La limite (`borrow_limit`, lignes 62 à 82 de `health.rs`) est un montant en unités du token emprunté. Toutes les divisions arrondissent vers le bas, le collatéral prend le prix bas (ligne 70) et la dette le prix haut (ligne 78). Un résultat trop grand devient `u64::MAX`.

`health_factor` (lignes 86 à 110) rend `None` sans dette (lignes 93 à 95), utilise les prix centraux, arrondit le collatéral et le rapport vers le bas, la dette vers le haut. À ce tag, aucune instruction ne l'appelle : la liquidation s'en servira.

### Passage 5 : changer les paramètres de risque

Fichier `programs/solend/src/state/config.rs`, lignes 64 à 87. L'instruction et ses signataires autorisés sont dans `instructions/pool_admin.rs`, lignes 120 à 142.

D'abord les bornes (`validate`, ligne 68). Ensuite, seulement si le seuil **baisse** : 5 points au plus (lignes 74 à 77), et une heure depuis la baisse précédente (lignes 78 à 81). La raison est dans le commentaire des lignes 65 et 66 : baisser le seuil peut rendre liquidable une position saine. Le monter n'est pas freiné.

## 4. Erreurs et failles possibles

**Comment la dette est créée dans les tests.** `borrow` n'existant pas encore, la fonction `force_debt` (`programs/solend/tests/common/borrower.rs`, lignes 193 à 203) écrit directement l'état des comptes : `scaled_debt` de la position, `total_scaled_debt` et `cash` du pool. Aucun token ne quitte le coffre de liquidités. Ces tests vérifient donc la règle de retrait, pas le chemin d'un emprunt.

Les tests ci dessous sont dans `programs/solend/tests`, sauf mention. Cette correspondance vient de la lecture des tests : chaque erreur n'a pas été introduite dans le code pour la confirmer.

| Erreur ou faille | Test qui la détecte |
|------------------|---------------------|
| Emprunter le token mis en garantie | `a_position_needs_two_different_pools` (`collateral.rs`) |
| Lier des pools de deux marchés | `both_pools_of_a_position_belong_to_one_market` |
| Ranger le collatéral avec les liquidités prêtables | `deposited_collateral_sits_in_its_own_vault` |
| Accepter un dépôt nul | `an_empty_collateral_deposit_is_refused` |
| Accepter en garantie un actif sans seuil | `an_asset_without_threshold_cannot_secure_a_loan` |
| Ignorer `collateral_cap` | `the_collateral_cap_is_enforced` |
| Laisser la pause bloquer les retraits | `pausing_collateral_blocks_new_deposits_only` |
| Exiger un prix alors qu'il n'y a pas de dette | `without_debt_collateral_leaves_with_no_price_even_when_paused` |
| Retirer plus que déposé | `nobody_withdraws_more_than_they_deposited` |
| Retirer depuis la position d'un autre | `a_stranger_cannot_withdraw_from_a_position` |
| Calculer la limite avec les prix centraux ou refuser le montant exact | `an_indebted_borrower_may_withdraw_exactly_down_to_the_loan_to_value` |
| Prendre un prix du mauvais côté de l'intervalle | `the_borrow_limit_uses_prices_that_disfavour_the_borrower` (`crates/solend-math/tests/health.rs`) |
| Oublier d'accumuler les intérêts avant le contrôle | `interest_is_accrued_before_the_limit_is_checked` |
| Fermer une position avec collatéral ou dette | `only_an_empty_position_can_be_closed`, `a_position_with_debt_cannot_be_closed` |
| Contrôler la dette sans les deux prix | `a_debt_cannot_be_checked_without_both_prices` (`oracle.rs`) |
| Ne pas vérifier le propriétaire du compte de prix | `a_price_account_owned_by_another_program_is_refused` |
| Ignorer le compte de prix fixé | `only_the_pinned_price_account_is_accepted` |
| Lire n'importe quels octets comme un prix | `an_account_that_is_not_a_price_update_is_refused` |
| Accepter une vérification partielle | `a_partially_verified_price_is_refused` |
| Accepter le prix d'un autre actif | `a_price_of_another_feed_is_refused` |
| Accepter un prix trop vieux | `a_price_is_usable_for_sixty_seconds`, `the_debt_price_must_be_fresh_too` |
| Accepter un prix nul ou négatif | `a_price_must_be_positive` |
| Accepter un exposant extravagant | `an_unreasonable_exponent_is_refused` |
| Accepter un prix trop incertain | `an_uncertain_price_is_refused_beyond_two_percent` |
| Laisser un inconnu réécrire un prix de démonstration | `only_its_authority_rewrites_a_demo_price` |
| Laisser un inconnu régler le risque | `strangers_cannot_tune_a_pool` (`risk_config.rs`) |
| Sortir des bornes à la mise à jour | `bounds_apply_to_updates` (`risk_config.rs`) |
| Baisser le seuil trop fort ou trop vite | `a_threshold_cannot_drop_by_more_than_five_points`, `two_threshold_drops_are_an_hour_apart` (`risk_config.rs`) |
| Freiner aussi les hausses de seuil | `raising_a_threshold_is_not_throttled` (`risk_config.rs`) |
| Créer un marché sans programme d'oracle | `a_market_needs_an_oracle_program` (`market.rs`) |
| Calculer le HF avec les prix prudents au lieu des prix centraux | `the_health_factor_uses_mid_prices` (`crates/solend-math/tests/health.rs`) |
| Diviser par un prix de dette nul | `a_zero_debt_price_cannot_set_a_limit` (`health.rs` de `solend-math`) |

**Trous et limites repérés à la lecture.**

* Aucun test ne présente un autre `Market` à `withdraw_collateral`, alors que `has_one = market` protège contre le choix de l'oracle.
* Aucun test ne présente un faux coffre ou un faux mint aux instructions de collatéral.
* La règle de fraîcheur refuse un prix trop vieux, mais pas une date de publication située dans le futur.
* Tous les pools de test fixent un compte de prix : le mode Pyth sans compte fixé n'est pas exercé. L'ADR 0003 signale qu'un utilisateur peut alors choisir la mise à jour la plus favorable des dernières secondes.

## 5. À retenir

1. Une position lie un collatéral et une dette. Le collatéral dort dans son propre coffre.
2. Un compte de prix est une donnée fournie par l'appelant : une seule règle non remplie et il est refusé.
3. Pour prendre du risque, on évalue le collatéral au plus bas et la dette au plus haut.
4. Sans dette, aucun oracle ni aucune pause ne retient le collatéral.
5. Les paramètres de risque ont des bornes, et le seuil de liquidation ne peut baisser que lentement.

## 6. Questions d'auto évaluation

1. Avec les prix de l'exemple et un LTV de 70 %, combien d'USDC peut au plus devoir quelqu'un qui dépose 50 SOL ?
2. SOL à 120 $, USDC à 1 $, 100 SOL de collatéral, 8 000 USDC de dette, seuil 80 %. Quel est le HF ?
3. L'oracle tombe en panne. Bob, sans dette, peut il récupérer son collatéral ? Et s'il doit 10 USDC ?
4. Un pool a un LTV de 70 % et un seuil de 80 %. Le seuil peut il passer à 74 % ? À 75 %, puis à 72 % trente minutes plus tard ?
5. Pourquoi le propriétaire du compte de prix n'est il pas imposé par le type du compte ?

## Réponses

1. `50 × 149,85 = 7 492,50` $, `× 70 % = 5 244,75` $, `/ 1,001 = 5 239,510489` USDC.
2. `100 × 120 × 80 % / 8 000 = 1,20`.
3. Sans dette, oui : aucun prix n'est lu. Avec une dette, même petite, le retrait est refusé tant qu'il n'y a pas deux prix valides.
4. 74 % est refusé (`ThresholdDecreaseTooLarge`, 6 points). 75 % est accepté, puis 72 % est refusé pendant une heure (`ThresholdCooldownActive`).
5. Le programme d'oracle autorisé est une donnée du `Market`, différente d'un marché à l'autre. Il faut donc comparer le propriétaire à cette valeur pendant l'instruction.
