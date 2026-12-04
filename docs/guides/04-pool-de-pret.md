# Guide de la phase 4 : le pool de prêt

Temps de lecture : 10 à 15 minutes. Deux exercices : [05, convertir un dépôt en parts](../../exercises/ex05-deposit-shares/README.md) et [06, écrire une contrainte de compte](../../exercises/ex06-account-constraint/README.md).

Sources : le code au tag Git `phase-4-lending-pool`, le [rapport de phase](../reports/04-rapport.md) et les décisions [ADR 0001](../adr/0001-pool-shares-internal-accounting.md), [ADR 0006](../adr/0006-reserves-and-utilization.md) et [ADR 0009](../adr/0009-spl-token-only.md). Les numéros de ligne cités valent pour ce tag : `git show phase-4-lending-pool:programs/solend/src/state/pool.rs` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis.

## 1. Objectif de la phase

La phase 3 savait calculer des intérêts, sans aucun argent. La phase 4 répond à la question : **comment accueillir de vrais tokens, savoir à qui ils appartiennent et les rendre ?**

Elle livre :

* les comptes `Pool` et `LenderPosition`, et deux coffres par pool ;
* les instructions de gestion (`initialize_pool`, `update_rate_model`, `set_pause`, `collect_reserves`, transfert d'administration, `set_risk_authority`) ;
* les instructions du prêteur (`open_lender_position`, `deposit`, `withdraw`, `close_lender_position`) et `accrue_interest`, ouverte à tous ;
* le module `solend_math::shares`.

```mermaid
flowchart LR
    ADM["Admin"] -->|"initialize_pool"| P["Compte Pool (PDA)"]
    P -.->|"autorité"| LV["Coffre liquidity_vault"]
    P -.->|"autorité"| CV["Coffre collateral_vault, pas encore utilisé"]
    L["Prêteur"] -->|"open_lender_position"| POS["Compte LenderPosition (PDA)"]
    L -->|"deposit : des tokens entrent"| LV
    P -.->|"calcule les parts écrites dans"| POS
    LV -->|"withdraw : des tokens sortent"| L
    LV -->|"collect_reserves"| ADM
    MATH["crates/solend-math"] -.->|"parts, index, taux"| P
```

**Comment le lire.** Les boîtes sont des personnes, des comptes ou la bibliothèque de calcul. Une flèche pleine est une instruction ou un mouvement de tokens. Une flèche pointillée est une relation : qui contrôle quoi, qui calcule quoi.

Le `Pool` ne contient pas d'argent : il contient la **comptabilité**. Les tokens dorment dans les coffres, des comptes de token dont seul le programme peut disposer, au nom du pool.

## 2. Les concepts

### Côté finance

* **Pool** : la réserve d'un seul token pour un marché.
* **Parts** (`shares`) : une fraction du pool. Quand les intérêts s'accumulent, le nombre de parts ne bouge pas, mais chaque part vaut plus.
* **Liquidités** (`cash`) : les tokens que le pool sait avoir en caisse.
* **Actifs des prêteurs** (`total_assets`) : `cash + total_borrows − reserves`.
* **Réserves** : la part des intérêts due au protocole. Elle reste dans le coffre (ADR 0006).
* **Plafond de dépôt** (`supply_cap`) : la taille maximale des actifs des prêteurs.
* **Protection contre le glissement** (`min_shares_out`, `min_amount_out`) : le résultat minimal que l'utilisateur accepte.

### Côté Solana

* **Mint** et **compte de token** : le mint définit un token (dont ses décimales), un compte de token contient un solde.
* **Coffre** (vault) : un compte de token dont l'autorité est la PDA du pool. Aucune clé privée ne le contrôle.
* **CPI signée** : le programme demande à SPL Token de déplacer des tokens et signe pour la PDA en redonnant ses graines.
* **`transfer_checked`** : un transfert qui précise aussi le mint et les décimales, pour éviter une confusion de token ou d'échelle.
* **Contraintes Anchor** : `has_one`, `seeds`, `bump`, `constraint`, `init`, `close`. Elles refusent un compte avant la logique métier.
* **`Box<Account<...>>`** : range un gros compte sur le tas, car la pile d'un programme Solana est très limitée.
* **Événement** (`emit!`) : une trace dans les journaux de la transaction, pour les clients.

### Un exemple chiffré : la vie des parts d'Alice

Alice dépose 10 000 USDC dans un pool vide. En unités de base :

```
parts = floor(10 000 000 000 × (0 + 1 000 000) / (0 + 1)) = 10 000 000 000 000 000
```

Puis le [scénario du workflow](../../workflow/01-workflow-complet.md) fait emprunter Bob. L'instruction `borrow` n'existe pas encore à ce tag : les deux dernières lignes montrent les règles appliquées à des intérêts qui arriveront avec la phase 6.

| Moment | cash | emprunts | réserves | actifs des prêteurs | parts d'Alice | leur valeur |
|--------|------|----------|----------|---------------------|---------------|-------------|
| Dépôt | 10 000 | 0 | 0 | 10 000 | 10 000 000 000 000 000 | 10 000 |
| 180 jours après l'emprunt de 8 000 | 2 000 | 8 394,520548 | 39,452055 | 10 355,068493 | inchangées | 10 355,068492 |
| Bob rembourse 2 000, Alice retire 1 000 | 3 000 | 6 394,520548 | 39,452055 | 9 355,068493 | 9 034 289 342 770 232 | 9 355,068492 |

Pour obtenir exactement 1 000 USDC, l'application d'Alice brûle 965 710 657 229 768 parts. La valeur des parts est arrondie vers le bas, d'où l'écart d'une unité de base avec les actifs du pool.

### L'attaque par inflation

Sans protection, un attaquant dépose 1 unité de base et reçoit 1 part. Il envoie ensuite 10 000 USDC directement dans le coffre. La victime dépose 10 000 USDC et reçoit `floor(10 000 000 000 × 1 / 10 000 000 001) = 0` part : tout revient à l'attaquant.

SoLend oppose deux défenses (ADR 0001) :

1. Le prix des parts se calcule avec `cash`, jamais avec le solde du coffre. Un don est ignoré.
2. La formule ajoute des parts et un actif **virtuels**. Même si les actifs enflaient autant, la victime recevrait 1 999 999 parts valant 9 999,997500 USDC, et l'attaquant ne récupérerait qu'environ 5 000 de ses 10 000 USDC.

Un refus supplémentaire interdit tout dépôt qui donnerait zéro part.

## 3. Lecture commentée des passages clés

Les passages 3 et 4 donnent les réponses des exercices 05 et 06. Pour les écrire sans modèle, fais les d'abord.

### Passage 1 : créer un pool

Fichier `programs/solend/src/instructions/pool_admin.rs`, lignes 18 à 97, avec `programs/solend/src/state/config.rs`, lignes 35 à 55 et 68 à 85.

| Lignes de `pool_admin.rs` | Exigence | Ce que cela empêche |
|---------------------------|----------|---------------------|
| 22 et 23 | Le signataire est l'`admin` du marché | N'importe qui créant un pool |
| 24 et 25 | Le mint est typé SPL Token classique | Un token Token-2022 aux comportements surprenants (ADR 0009) |
| 26 à 33 | Le pool est une PDA de `"pool"`, du marché et du mint | Deux pools pour le même token dans un marché |
| 34 à 51 | Les deux coffres sont des PDA, avec le pool pour autorité | Un coffre contrôlé par une personne |

Le corps valide ensuite les réglages (lignes 57 et 58), refuse plus de 12 décimales (lignes 59 à 63) et exige un compte de prix fixé quand l'oracle du marché n'est pas un récepteur Pyth connu (lignes 64 à 68). Enfin, `set_inner` écrit tous les champs, avec `borrow_index: WAD` (ligne 83) et l'heure courante (ligne 87).

Les bornes vivent dans le programme. `RiskConfig::validate` impose par exemple que le LTV reste sous le seuil de liquidation, et `RateModel::validate` plafonne le taux atteignable à 100 % d'utilisation.

### Passage 2 : la comptabilité du pool

Fichier `programs/solend/src/state/pool.rs`, lignes 24 à 94.

La structure `Pool` (lignes 24 à 45) suit tout elle même. Le commentaire de la ligne 35 résume la défense contre les dons.

```rust
let gross = u128::from(self.cash) + u128::from(self.total_borrows()?);
u64::try_from(gross.saturating_sub(self.reserves()))
```

* Lignes 53 à 55 : `reserves` arrondit **vers le haut**, pour que les prêteurs ne comptent jamais une fraction due au protocole.
* Lignes 58 à 62 : `total_assets`, ce qui appartient aux prêteurs.
* Lignes 76 à 94 : `accrue` fait avancer l'index jusqu'à maintenant, avec le taux en vigueur **avant** l'action. Si aucune seconde ne s'est écoulée, elle ne change rien (lignes 78 à 80).

La règle à retenir figure à la ligne 75 : il faut accumuler avant d'utiliser la dette, les parts ou les réserves. Les instructions `deposit`, `withdraw`, `collect_reserves` et `update_rate_model` le font en premier.

### Passage 3 : dépôt et retrait en nombres

Même fichier, lignes 96 à 149, et `crates/solend-math/src/shares.rs`.

`Pool::deposit` ne touche à aucun token. Elle refuse, dans l'ordre :

| Lignes | Refus |
|--------|-------|
| 102 | `DepositPaused` |
| 103 | `ZeroAmount` |
| 104 à 108 | `SupplyCapExceeded` (actifs plus montant, comparés au plafond) |
| 109 et 110 | `ZeroShares` |
| 111 | `SlippageExceeded` |

Puis elle augmente `cash`, `total_shares` et les parts du prêteur avec des additions vérifiées (lignes 113 à 124).

La conversion est dans `shares.rs`, lignes 12 à 20 : `mul_div` avec les parts virtuelles (ligne 9) et l'actif virtuel (ligne 10), arrondi **vers le bas**. `assets_for_shares` (lignes 22 à 31) fait le chemin inverse, aussi vers le bas. `shares_for_withdrawal` (lignes 33 à 41) arrondit vers le haut : elle répond à la question « combien de parts brûler pour recevoir au moins ce montant ? », utile à un client. Le programme, lui, reçoit directement un nombre de parts.

`Pool::withdraw` (lignes 128 à 149) ne regarde pas la pause. Elle vérifie que le prêteur possède les parts (ligne 135) et que `cash` suffit (ligne 140) : une partie de l'argent peut être prêtée.

### Passage 4 : les comptes d'un prêteur

Fichier `programs/solend/src/instructions/lender.rs`, lignes 37 à 101, puis 103 à 116.

La structure `LenderAction` sert au dépôt et au retrait.

| Lignes | Contrainte | Attaque refusée |
|--------|------------|-----------------|
| 40 | `owner` signe | Agir à la place d'un autre |
| 41 et 42 | `has_one = mint, has_one = liquidity_vault` | Substituer un faux token ou un faux coffre |
| 43 à 48 | La position est la PDA de `"lender"`, du pool et du signataire | Utiliser la position d'un autre ou d'un autre pool |
| 52 et 53 | Le compte de token de l'utilisateur porte le bon mint | Mélanger deux tokens |
| 54 | `Program<'info, Token>` | Une CPI vers un programme imposteur |

L'instruction `deposit` (lignes 57 à 78) enchaîne toujours dans le même ordre : accumuler (59), calculer et écrire l'état (60 à 62), déplacer les tokens (63 à 70), émettre l'événement (71 à 76). Si le transfert échoue, la transaction entière est annulée, écritures comprises.

La fermeture (lignes 103 à 116) rend le rent avec `close = owner`, seulement si la position ne contient plus de parts (ligne 113).

### Passage 5 : le pool signe la sortie

Fichier `programs/solend/src/token.rs`, lignes 30 à 56.

```rust
let seeds: &[&[u8]] = &[
    POOL_SEED,
    pool.market.as_ref(),
    pool.mint.as_ref(),
    &[pool.bump],
];
```

À l'entrée (`transfer_in`, lignes 9 à 28), l'autorité est l'utilisateur, qui a signé la transaction. À la sortie, l'autorité est le pool : `CpiContext::new_with_signer` (ligne 52) fournit ses graines, et le réseau vérifie qu'elles redonnent bien son adresse pour ce programme. Ce fichier contient les seuls mouvements de tokens du programme, ce qui facilite la relecture.

## 4. Erreurs et failles possibles

Les tests cités sont dans `programs/solend/tests/lending_pool.rs` sauf indication. Cette correspondance vient de la lecture des tests : chaque erreur n'a pas été introduite dans le code pour la confirmer.

| Erreur ou faille | Conséquence | Test qui la détecte |
|------------------|-------------|---------------------|
| Pool démarré avec un index nul ou un mauvais coffre enregistré | Comptabilité fausse dès le départ | `a_new_pool_starts_at_index_one_with_two_vaults` |
| Création de pool ouverte à tous | Faux pools dans un marché de confiance | `only_the_admin_creates_pools` |
| Réglages de risque hors bornes | Emprunts impossibles à liquider sainement | `pool_creation_enforces_risk_bounds` |
| Modèle de taux absurde ou réserves trop gourmandes | Dettes explosives, prêteurs lésés | `pool_creation_enforces_rate_model_bounds` |
| Mint à plus de 12 décimales | Marge de calcul insuffisante | `pools_refuse_mints_with_too_many_decimals` |
| Accepter n'importe quel compte de prix d'un oracle non officiel | Prix choisi par l'attaquant plus tard | `a_demo_oracle_market_requires_a_pinned_price_account` |
| Mauvais calcul des premières parts | Valeur des parts incohérente | `the_first_deposit_moves_tokens_and_mints_shares` |
| Accepter un dépôt nul, hors plafond, en pause ou sous le minimum | Positions vides, risque non maîtrisé | `deposits_are_refused_when_empty_capped_paused_or_below_the_minimum` |
| Calculer le prix des parts avec le solde du coffre | Attaque par inflation | `a_donation_to_the_vault_does_not_move_the_share_price` |
| Bloquer les retraits pendant une pause | Argent des prêteurs retenu | `withdrawing_returns_liquidity_and_burns_shares` |
| Retirer plus que ses parts ou depuis la position d'un autre | Vol | `nobody_withdraws_more_than_their_shares_or_from_another_position` |
| Fermer une position encore remplie | Parts perdues | `a_lender_position_closes_only_when_empty` |
| Arrondir les parts du dépôt vers le haut | Valeur créée à partir de rien | `a_later_deposit_is_priced_after_interest_and_rounded_down` (`crates/solend-math/tests/shares.rs`) |
| Arrondir le montant rendu vers le haut | Le pool paie trop | `redeeming_rounds_down` (`shares.rs`) |
| Supprimer les parts virtuelles | Inflation de nouveau rentable | `an_inflated_share_price_barely_hurts_the_next_depositor` (`shares.rs`) |
| Laisser le `risk_authority` changer le modèle de taux | Rôle trop puissant | `only_the_admin_changes_the_rate_model_within_bounds` (`programs/solend/tests/market.rs`) |
| Laisser un inconnu mettre en pause | Protocole bloqué par un tiers | `admin_and_risk_authority_can_pause_new_risk` (`market.rs`) |
| Encaisser des réserves qui n'existent pas | Argent des prêteurs prélevé | `reserves_cannot_be_collected_before_they_exist` (`market.rs`) |
| Donner le rôle `admin` sans acceptation | Rôle transféré par erreur ou volé | `admin_rights_move_only_after_acceptance` (`market.rs`) |

**Trous repérés à la lecture des tests.** À surveiller à la relecture :

* aucun test ne présente un faux coffre ou un faux mint à `deposit` ou `withdraw` ;
* aucun test ne fait appeler `collect_reserves` par une autre personne que l'`admin` ;
* `min_amount_out` au retrait n'est jamais testé : le harnais envoie toujours zéro ;
* les refus `ZeroShares` et `InsufficientLiquidity` ne sont pas atteints. Le second demande des emprunts (phase 6) ;
* le rejet d'un mint Token-2022 n'a pas de test dédié, comme le note le rapport de phase ;
* le test du changement de modèle vérifie qu'une accumulation a eu lieu, pas qu'elle a utilisé l'**ancien** modèle. Inverser les deux lignes de `update_rate_model` garderait ses assertions vraies.

## 5. À retenir

1. Le pool tient sa propre comptabilité. Le solde du coffre ne fixe jamais le prix des parts.
2. Une part est une fraction du pool : les intérêts augmentent sa valeur, pas leur nombre.
3. Toute action qui utilise la dette, les parts ou les réserves commence par `accrue`.
4. Les contraintes de comptes décident qui agit sur quoi, avant la moindre ligne de calcul.
5. On peut arrêter les nouveaux dépôts, jamais les retraits (dans la limite des liquidités disponibles).

## 6. Questions d'auto évaluation

1. Un pool a `10^16` parts et 10 355,068493 USDC d'actifs. Combien valent `5 × 10^15` parts ?
2. Quelqu'un envoie 500 USDC directement dans `liquidity_vault`. Que devient le prix des parts, et cet argent ?
3. Que se passerait-il si `deposit` calculait les parts sans appeler `accrue` d'abord ?
4. Avec `PAUSE_ALL`, quelles instructions du prêteur restent possibles ?
5. Un voleur signe `withdraw` en passant la position d'Alice. Quelle vérification l'arrête ?

## Réponses

1. `floor(5 × 10^15 × 10 355 068 494 / (10^16 + 10^6)) = 5 177 534 246` unités, soit 5 177,534246 USDC.
2. Le prix ne change pas, car `cash` n'a pas bougé. À ce tag, aucune instruction ne permet de récupérer ce surplus.
3. Les actifs seraient sous évalués : le nouveau déposant recevrait trop de parts et prendrait une partie des intérêts déjà gagnés par les autres.
4. L'ouverture d'une position, le retrait et la fermeture. Seul le dépôt est refusé.
5. La contrainte `seeds` : l'adresse attendue est calculée avec la clé du signataire, elle ne correspond pas à la position d'Alice (`ConstraintSeeds`).
