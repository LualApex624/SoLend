# Guide de la phase 6 : emprunt et remboursement

Temps de lecture : 10 à 15 minutes. Deux exercices : [09, la dette normalisée](../../exercises/ex09-scaled-debt/README.md) et [10, les règles du remboursement](../../exercises/ex10-repayment-rules/README.md).

Sources : le code au tag Git `phase-6-borrowing`, le [rapport de phase](../reports/06-rapport.md) et les décisions [ADR 0004](../adr/0004-fixed-point-and-rounding.md), [ADR 0005](../adr/0005-interest-index.md), [ADR 0006](../adr/0006-reserves-and-utilization.md) et [ADR 0008](../adr/0008-governance-and-risk-bounds.md). Les numéros de ligne cités valent pour ce tag : `git show phase-6-borrowing:programs/solend/src/state/loan.rs` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis.

## 1. Objectif de la phase

La phase 4 a accueilli l'argent des prêteurs, la phase 5 a bloqué des garanties et lu des prix. La phase 6 répond enfin à la question : **comment prêter ces fonds sans que la dette dépasse ce que la garantie couvre, et comment permettre à tout moment de la rembourser ?**

Elle livre :

* les instructions `borrow` et `repay` ;
* la comptabilité des prêts dans `state/loan.rs`, au dessus de `solend_math::debt` ;
* les événements `Borrowed` et `Repaid` ;
* `repay` ouvert à n'importe quel payeur, avec `u64::MAX` pour solder.

Les tests de la phase 5 écrivaient la dette directement dans les comptes. Ils la créent désormais avec `borrow`.

```mermaid
flowchart LR
    B["Emprunteur"] -->|"borrow(montant)"| S["Programme solend"]
    ORA["Comptes de prix de l'oracle"] -.->|"prix validés"| S
    CP["Pool de collatéral : LTV"] -.->|"limite"| S
    S -.->|"accumule puis inscrit la dette"| DP["Pool de dette : cash, total_scaled_debt, borrow_index"]
    S -.->|"inscrit scaled_debt"| POS["Compte BorrowPosition"]
    LV["Coffre liquidity_vault"] -->|"tokens prêtés, le pool signe"| B
    P["N'importe quel payeur"] -->|"repay(montant ou u64::MAX)"| S
    P -->|"tokens rendus"| LV
    POS -.->|"si la santé se dégrade"| LIQ["Phase 7 : liquidation"]
```

**Comment le lire.** Une flèche pleine est une instruction ou un mouvement de tokens. Une flèche pointillée est une information lue ou écrite. La dette n'est pas un token : c'est un nombre inscrit dans la position et dans le pool.

La phase est asymétrique, et c'est voulu : **créer** une dette exige des prix frais, des liquidités, des plafonds et un pool actif, alors que la **rembourser** n'exige presque rien.

## 2. Les concepts

### Côté finance

* **Index d'emprunt** (`borrow_index`) : ce que vaut aujourd'hui une unité empruntée à l'origine. Il ne fait que monter.
* **Dette normalisée** (`scaled_debt`) : la dette divisée par l'index. Le temps ne la change pas.
* **Liquidités** (`cash`) : on ne prête que ce qui est dans la caisse. Les réserves en font partie (ADR 0006).
* **Plafond d'emprunt** (`borrow_cap`) : la dette totale maximale d'un pool.
* **Dette minimale** (`min_borrow`) : en dessous, personne n'aurait intérêt à liquider. Une dette trop petite s'appelle une **poussière**.
* **LTV** : la dette totale, ancienne et nouvelle, doit rester sous la limite calculée avec les prix prudents (phase 5).

### Côté Solana

* **Atomicité** : si une vérification échoue, toute la transaction est annulée, écritures déjà faites comprises.
* **CPI signée** : à l'emprunt, c'est la PDA du pool qui autorise la sortie du coffre. Au remboursement, c'est le payeur qui signe le transfert.
* **`Clock`** : l'heure fournie par le réseau, utilisée pour accumuler les intérêts.
* **Valeur sentinelle** : `repay(u64::MAX)` veut dire « tout ». Le montant exact est calculé dans la transaction, quand l'index est connu. Un client ne peut pas le prévoir à la seconde près.

### Un exemple chiffré : la dette de Bob

Le [scénario du workflow](../../workflow/01-workflow-complet.md) : Alice a déposé 10 000 USDC, Bob a laissé 100 SOL et pourrait devoir au plus 10 479,020979 USDC. Il en emprunte 8 000.

| Moment | index | dette de Bob | cash | utilisation | taux d'emprunt |
|--------|-------|--------------|------|-------------|----------------|
| Emprunt (jour 0) | 1 | 8 000 | 2 000 | 80 % | 10 % |
| Jour 180 | 1,049315068493 | 8 394,520548 | 2 000 | 80,76 % | 10,76 % |
| Après `repay(2 000)` | 1,049315068493 | 6 394,520548 | 4 000 | 61,52 % | 8,15 % |

Personne n'a « ajouté » les 394,520548 USDC d'intérêts à Bob. Sa dette normalisée est restée la même, seul l'index a bougé.

**Les arrondis, sur de toutes petites sommes.** Au jour 180, deux personnes empruntent chacune 100 unités de base. Chacune se voit réclamer **101** unités : deux arrondis vers le haut successifs coûtent une unité. Le pool, qui arrondit une seule fois le total, lit **201**. L'écart ne joue jamais contre le pool.

**La poussière.** Bob doit 100 USDC et `min_borrow` vaut 10. Il peut rembourser 90 (il reste 10), mais pas 90,000001. Il peut aussi tout rembourser.

## 3. Lecture commentée des passages clés

Les passages 3 et 4 donnent les réponses des exercices 09 et 10. Pour les écrire sans modèle, fais les d'abord.

### Passage 1 : l'instruction `borrow`, un ordre qui compte

Fichier `programs/solend/src/instructions/loan.rs`, lignes 43 à 71, avec `programs/solend/src/solvency.rs`, lignes 12 à 36.

| Lignes de `loan.rs` | Étape | Pourquoi à cet endroit |
|---------------------|-------|------------------------|
| 46 | `accrue` sur le pool de dette | Toute dette doit être lue avec l'index d'aujourd'hui |
| 47 | `Pool::borrow` inscrit la dette | La règle suivante porte sur la dette **après** emprunt |
| 48 à 56 | `require_within_borrow_limit` | Deux prix valides, et dette totale sous le LTV |
| 57 à 64 | `transfer_out` | Les tokens ne sortent qu'après tous les contrôles |
| 65 à 69 | événement `Borrowed` | Trace pour les clients |

Écrire l'état avant de vérifier la limite peut surprendre. C'est sans danger : un refus à la ligne 48 annule aussi l'écriture de la ligne 47.

Dans les comptes (lignes 12 à 41), `has_one = market` sur les deux pools (lignes 16 et 18) interdit de choisir un autre oracle, et les graines de la position (lignes 22 à 27) contiennent la clé du signataire : on n'emprunte que sur sa propre position.

Le pool de collatéral n'a pas besoin d'accumuler : le collatéral n'est jamais prêté (ADR 0002).

### Passage 2 : la comptabilité d'un emprunt

Fichier `programs/solend/src/state/loan.rs`, lignes 12 à 35.

| Lignes | Refus ou effet |
|--------|----------------|
| 14 à 16 | `ZeroAmount`, `BorrowPaused`, `InsufficientLiquidity` |
| 18 à 22 | Conversion en dette normalisée, ajoutée au total du pool |
| 23 à 26 | `BorrowCapExceeded`, jugé sur la dette de **tout** le pool |
| 27 à 30 | La position reçoit la même quantité normalisée |
| 31 et 32 | `BorrowTooSmall`, jugé sur la dette **totale** de la position |
| 33 | `cash` diminue |

Le commentaire de la ligne 12 est important : cette fonction ne regarde pas le collatéral. Qui l'appelle doit vérifier la limite.

`min_borrow` porte sur la position, pas sur le montant demandé : quelqu'un qui doit déjà 100 USDC peut emprunter 1 USDC de plus.

### Passage 3 : enregistrer et relire une dette

Fichier `crates/solend-math/src/debt.rs`, lignes 8 à 26.

Deux fonctions courtes font tout le travail :

* `scaled_debt` (lignes 17 à 20) divise le montant par l'index, en gardant 18 décimales de plus ;
* `debt_amount` (lignes 22 à 26) fait le chemin inverse, et échoue si le résultat ne tient pas dans un `u64`.

Les deux arrondissent **vers le haut** (ADR 0004). La constante de la ligne 8 vaut `10^36`. Les produits passent par `mul_div`, qui calcule sur 256 bits.

### Passage 4 : le remboursement

Fichiers `crates/solend-math/src/debt.rs`, lignes 28 à 42, et `programs/solend/src/state/loan.rs`, lignes 37 à 57.

`repayment` partage l'offre en deux cas :

1. l'offre couvre la dette (lignes 31 à 36) : on ne prend que la dette et on efface **toute** la dette normalisée, sans conversion, pour ne laisser aucune miette ;
2. sinon (lignes 37 à 41) : la réduction est convertie en arrondissant **vers le bas**. L'emprunteur n'efface jamais plus qu'il ne paie.

`Pool::repay` refuse l'offre nulle et la position sans dette (lignes 39 et 40), puis la poussière (lignes 43 à 46). Elle ne réduit pas en silence l'offre pour laisser `min_borrow` : le payeur reçoit une erreur et choisit lui même un autre montant. C'est une décision du rapport de phase.

### Passage 5 : sortir d'une dette avec le moins de conditions possible

Fichier `programs/solend/src/instructions/loan.rs`, lignes 73 à 111.

```rust
/// No market, no price, no pause: getting out of debt has as few conditions as possible.
```

La liste des comptes (lignes 74 à 90) ne contient **ni `Market` ni compte de prix**. `Pool::repay` ne lit pas `paused`. Une panne d'oracle ou une pause ne peuvent donc pas empêcher quelqu'un de se désendetter.

| Contrainte | Ce qu'elle empêche |
|------------|--------------------|
| `payer` signe, sans lien avec le propriétaire | Rien : n'importe qui peut payer pour un autre |
| `has_one = mint, has_one = liquidity_vault` (ligne 77) | Payer dans un faux coffre |
| `position.debt_pool == debt_pool.key()` (lignes 79 à 82) | Rembourser avec un token qui n'est pas celui prêté |
| `token::mint = mint` (ligne 87) | Présenter un compte d'un autre token |

Dans `repay`, l'ordre est : accumuler (ligne 94), calculer le montant dû et écrire l'état (95), transférer exactement ce montant (96 à 103).

## 4. Erreurs et failles possibles

Les tests cités sont dans `programs/solend/tests/borrowing.rs` sauf indication. Ils passent tous sur une copie du tag `phase-7-liquidation` (139 tests Rust, avec le binaire du programme présent dans `target/deploy`). Les fichiers `borrowing.rs`, `interest.rs` et `debt.rs` sont identiques aux deux tags.

La colonne « Preuve » dit comment la correspondance est établie. **Mutation** : l'erreur a été introduite dans une copie du code de calcul et le test cité a échoué. **Lecture** : la correspondance vient de la lecture du test.

| Erreur ou faille | Test qui la détecte | Preuve |
|------------------|---------------------|--------|
| Enregistrer la dette en arrondissant vers le bas | `recorded_debt_is_never_below_the_borrowed_amount` (`crates/solend-math/tests/interest.rs`) | Mutation |
| Relire la dette en arrondissant vers le bas | `half_a_year_at_ten_percent_matches_the_walkthrough` (`interest.rs`) | Mutation |
| Réduire la dette d'un remboursement en arrondissant vers le haut | `a_partial_repayment_clears_debt_rounded_down` (`interest.rs`) | Mutation |
| Prendre toute l'offre quand elle dépasse la dette | `overpaying_only_takes_the_debt_and_clears_it` (`interest.rs`) | Mutation |
| Prêter sans inscrire la dette ou sans transférer | `borrowing_sends_tokens_and_records_the_debt` | Lecture |
| Oublier la dette déjà due dans la limite | `the_borrow_limit_is_exact_and_counts_existing_debt` | Lecture |
| Prêter sans collatéral | `nothing_can_be_borrowed_without_collateral` | Lecture |
| Accepter un emprunt nul | `an_empty_borrow_is_refused` | Lecture |
| Ignorer la pause d'emprunt | `a_pause_stops_new_borrows` | Lecture |
| Prêter plus que la caisse | `a_pool_cannot_lend_more_than_its_cash` | Lecture |
| Ignorer `borrow_cap` | `the_borrow_cap_limits_the_whole_pool` | Lecture |
| Accepter une dette sous `min_borrow` | `a_debt_below_the_minimum_is_refused` | Lecture |
| Emprunter avec un prix périmé | `borrowing_needs_fresh_prices` | Lecture |
| Emprunter sur la position d'un autre | `a_stranger_cannot_borrow_against_a_position` | Lecture |
| Rembourser sans accumuler les intérêts | `interest_raises_the_debt_and_a_partial_repayment_lowers_it` | Lecture |
| Prélever plus que la dette sur `u64::MAX` | `repaying_everything_takes_exactly_what_is_owed` | Lecture |
| Faire dépendre le remboursement d'une pause, d'un prix ou du propriétaire | `anyone_may_repay_even_when_paused_and_without_prices` | Lecture |
| Accepter un remboursement nul ou sans dette | `an_empty_repayment_is_refused`, `there_must_be_a_debt_to_repay` | Lecture |
| Laisser une poussière | `a_repayment_cannot_leave_dust_behind` | Lecture |
| Rembourser le mauvais pool | `a_repayment_must_target_the_pool_that_lent` | Lecture |
| Laisser un prêteur retirer des fonds prêtés | `lent_funds_cannot_be_withdrawn` | Lecture |
| Encaisser plus que les réserves acquises | `reserves_grow_with_interest_and_go_to_the_admin` | Lecture |

**Trous et limites repérés.**

* Aucun test n'emprunte après que du temps a passé. Supprimer `accrue` dans `borrow` (ligne 46) ne ferait échouer aucun test (lecture). `interest_is_accrued_before_the_limit_is_checked` (`collateral.rs`) couvre le retrait de collatéral, pas l'emprunt.
* `the_borrow_cap_limits_the_whole_pool` n'utilise qu'un emprunteur. Un plafond jugé par position passerait aussi ce test (lecture).
* L'arrondi vers le haut est prudent pour `borrow_cap`, mais indulgent pour `min_borrow`. Au jour 180, un emprunt de 9,999999 USDC est accepté avec un minimum de 10, car la dette inscrite se lit 10,000000 (constaté avec un test temporaire sur le programme, non conservé). L'écart est d'une unité de base.
* Aucun test ne présente un faux coffre, un faux mint ou un autre `Market` à `borrow`, ni un faux coffre à `repay`.
* Aucun test ne vérifie le contenu des événements `Borrowed` et `Repaid`.
* Si presque tout est prêté, les prêteurs doivent attendre des remboursements ou des dépôts (rapport de phase).

## 5. À retenir

1. Une dette se stocke divisée par l'index : un seul compteur fait croître toutes les dettes.
2. Enregistrer et relire une dette arrondissent vers le haut, effacer arrondit vers le bas. La fraction reste au pool.
3. On accumule d'abord, on inscrit ensuite, on vérifie la limite sur la dette totale, on transfère en dernier.
4. Une dette vaut zéro ou au moins `min_borrow` (à l'arrondi près) : un remboursement qui laisserait moins est refusé.
5. Rembourser est toujours ouvert : tout payeur, aucune pause, aucun oracle.

## 6. Questions d'auto évaluation

1. L'index vaut 1,20 quand Bob emprunte 60 USDC. Que doit il quand l'index atteint 1,32 (hors arrondis) ?
2. Bob doit 25 USDC et `min_borrow` vaut 10. Que se passe t il s'il offre 20 ? 15 ? 40 ?
3. Le pool est en `PAUSE_ALL` et l'oracle est en panne. Bob, endetté, peut il emprunter, rembourser, reprendre son collatéral ?
4. Pourquoi `borrow` inscrit il la dette avant de vérifier la limite, et pourquoi n'est ce pas dangereux ?
5. Pourquoi la réduction d'un remboursement partiel ne peut elle pas être calculée avec la fonction `scaled_debt` ?

## Réponses

1. La dette normalisée vaut `60 / 1,20 = 50`. Plus tard : `50 × 1,32 = 66` USDC.
2. 20 : refus (`DustDebtRemaining`), il resterait 5. 15 : accepté, il reste 10. 40 : seuls 25 sont prélevés et la dette est soldée.
3. Il ne peut pas emprunter. Il peut rembourser. Tant qu'il doit quelque chose, le retrait de collatéral exige deux prix valides. Une fois la dette soldée, il reprend tout sans oracle.
4. La limite porte sur la dette totale arrondie, nouvel emprunt compris : l'inscrire d'abord évite de la recalculer à part. En cas de refus, la transaction entière est annulée.
5. `scaled_debt` arrondit vers le haut : la dette serait réduite d'un peu plus que ce qui est payé. Au remboursement, il faut arrondir vers le bas.
