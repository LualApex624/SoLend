# Guide de la phase 7 : la liquidation

Temps de lecture : 10 à 15 minutes. Un exercice : [11, le calcul d'une liquidation](../../exercises/ex11-liquidation-quote/README.md).

Sources : le code au tag Git `phase-7-liquidation`, le [rapport de phase](../reports/07-rapport.md) et les décisions [ADR 0004](../adr/0004-fixed-point-and-rounding.md), [ADR 0007](../adr/0007-liquidation-and-bad-debt.md) et [ADR 0008](../adr/0008-governance-and-risk-bounds.md). Les numéros de ligne cités valent pour ce tag : `git show phase-7-liquidation:crates/solend-math/src/liquidation.rs` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis.

## 1. Objectif de la phase

La règle de LTV protège le prêteur au moment de l'emprunt. Ensuite, les prix bougent et les intérêts courent. La phase 7 répond à la question : **que faire quand une garantie ne couvre plus assez sa dette, sans permettre de piller l'emprunteur ni de cacher une perte ?**

La réponse est d'inviter n'importe qui à rembourser la dette contre du collatéral vendu avec un bonus.

Elle livre :

* `solend_math::liquidation::quote`, du calcul pur qui décide de tout ;
* l'instruction `liquidate(max_repay, min_collateral_out)` ;
* l'effacement des créances irrécouvrables dans la même instruction ;
* les événements `Liquidated` et `BadDebtRealized` ;
* le test de bout en bout `scenario`.

```mermaid
flowchart LR
    X["Prix en baisse ou intérêts : HF sous 1"] -.->|"ouvre"| S["Programme solend : liquidate"]
    L["Liquidateur"] -->|"max_repay, min_collateral_out"| S
    ORA["Comptes de prix"] -.->|"prix centraux validés"| S
    S -.->|"demande un devis"| Q["quote : repay, seize, bad_debt"]
    L -->|"tokens de dette"| LV["Coffre liquidity_vault"]
    CV["Coffre collateral_vault"] -->|"collatéral avec bonus"| L
    Q -.->|"réduit dette et collatéral"| POS["BorrowPosition et les deux pools"]
    Q -.->|"s'il ne reste aucun collatéral"| W["write_off : réserves, puis prêteurs"]
```

**Comment le lire.** Une flèche pleine est une instruction ou un mouvement de tokens. Une flèche pointillée est une condition, une information ou un effet sur la comptabilité.

## 2. Les concepts

### Côté finance

* **Position liquidable** : `HF < 1`, avec `HF = valeur collatéral × seuil / valeur dette`, aux prix **centraux**.
* **Bonus de liquidation** : le liquidateur reçoit plus de collatéral que la valeur payée. C'est sa rémunération, payée par l'emprunteur.
* **Close factor** : la part de la dette remboursable en un appel. 50 % si la position est à peine malsaine, 100 % si `HF < 0,95` ou si la dette ne dépasse pas `2 × min_borrow`.
* **Créance irrécouvrable** (`bad debt`) : la dette qui reste quand il n'y a plus de collatéral.
* **Effacement** (`write_off`) : on la retire des comptes. Les réserves paient d'abord, le reste fait baisser la valeur des parts de tous les prêteurs.

### Côté Solana

* **Instruction sans permission** : n'importe qui peut appeler `liquidate`. La sécurité vient des vérifications, pas de l'identité de l'appelant.
* **Deux transferts, deux autorités** : le liquidateur signe le paiement, la PDA du pool de collatéral signe la remise.
* **Atomicité** : payer sans recevoir, ou recevoir sans payer, est impossible.
* **Protection contre le glissement** : le prix peut changer entre la signature et l'exécution. `min_collateral_out` fixe le minimum accepté, `max_repay` le maximum payé.

### Un exemple chiffré : le jour 210

Bob a 100 SOL et doit 6 440,806274 USDC. Seuil 80 %, bonus 5 %. SOL tombe à 78 $.

```
HF        = 100 × 78 × 80 % / 6 440,806274   = 0,9688      (entre 0,95 et 1)
repay     = 50 % × 6 440,806274              = 3 220,403137 USDC
seize     = 3 220,403137 × 1,05 / 78         = 43,351580690 SOL
gain brut = 43,351580690 × 78 − 3 220,403137 = environ 161,02 $
HF après  = 56,648419310 × 78 × 80 % / 3 220,403137 = 1,0976
```

La position redevient saine. Et si SOL était tombé à 50 $ ?

```
HF               = 0,62 : toute la dette est ouverte
100 SOL valent     5 000 $
repay            = 5 000 / 1,05                       = 4 761,904762 USDC
seize            = 100 SOL, tout le collatéral
créance perdue   = 6 440,806274 − 4 761,904762        = 1 678,901512 USDC
payée par réserves                                    = environ 44,080627 USDC
perte des prêteurs (9 396,725646 vers 7 761,904762)   = 1 634,820884 USDC
```

### La frontière à connaître

Le collatéral suffit à payer la dette **et** le bonus tant que `HF ≥ seuil × (1 + bonus)`, ici `0,8 × 1,05 = 0,84` (SOL vers 67,63 $ pour la dette de Bob).

* Au dessus, une liquidation partielle **améliore** le HF. L'ADR 0008 impose `seuil × (1 + bonus) < 1` pour qu'il en soit ainsi près de 1.
* En dessous, elle le **dégrade**. À 66 $, le HF vaut 0,8198. Après un remboursement de 1 000 USDC, il tombe à 0,8161.
* En dessous, tout prendre laisse une perte, même si le collatéral vaut encore plus que la dette. À 66 $, 100 SOL valent 6 600 $, le liquidateur paie 6 285,714286 USDC et 155,091988 USDC sont effacés.

## 3. Lecture commentée des passages clés

Les passages 1 à 3 donnent la réponse de l'exercice 11. Pour l'écrire sans modèle, fais le d'abord.

### Passage 1 : a t on le droit, et pour combien ?

Fichier `crates/solend-math/src/liquidation.rs`, lignes 9 à 12, 49 à 62 et 91 à 103.

* Lignes 51 à 60 : le HF est calculé aux prix centraux. Sans dette (`None`) ou à partir de 1, c'est `PositionHealthy`. Le commentaire de la ligne 49 dit pourquoi : l'incertitude seule ne doit liquider personne.
* Lignes 92 à 95 : petite dette ou HF sous 0,95, tout est ouvert. La petite dette évite une moitié restante que la règle de poussière interdirait.
* Lignes 96 à 102 : sinon la moitié, arrondie vers le bas.
* Ligne 62 : le liquidateur peut toujours demander moins.

Remarque la différence avec la phase 6 : pour **prendre** du risque on lit les prix prudents, pour **punir** on lit les prix centraux.

### Passage 2 : que reçoit le liquidateur ?

Même fichier, lignes 63 à 75 et 105 à 135.

`collateral_for` (lignes 106 à 116) enchaîne valeur remboursée, bonus, puis conversion en collatéral, tout arrondi **vers le bas** : la fraction reste à l'emprunteur.

Le résultat est un `u128` qui peut dépasser ce que la position contient. Le `match` des lignes 64 à 71 le traite : on saisit tout, et `repay` est ramené au prix de tout le collatéral. `repayment_for_all_collateral` (lignes 119 à 135) arrondit cette fois **vers le haut** : la fraction reste au pool, donc aux prêteurs. On ne demande jamais au liquidateur de payer le prix plein pour un collatéral qui n'existe pas.

Les lignes 72 à 74 refusent un devis où l'un des deux côtés vaut zéro.

### Passage 3 : poussière ou créance perdue ?

Même fichier, lignes 76 à 88.

```rust
let bad_debt = if seize == input.collateral {
```

L'ordre des branches porte toute la règle :

1. s'il ne reste **aucun** collatéral, ce qui reste de la dette est perdu, quelle que soit sa taille ;
2. sinon, un reste non nul sous `min_borrow` est refusé (`DustDebtRemaining`) ;
3. sinon il n'y a pas de perte.

Inverser les deux premières branches bloquerait la liquidation d'une position dont la perte est minuscule. Le rapport de phase raconte aussi qu'un test de poussière utilisait d'abord un prix menant à une créance irrécouvrable : c'est le test qui a été corrigé.

### Passage 4 : l'instruction

Fichier `programs/solend/src/instructions/liquidation.rs`, lignes 13 à 52 pour les comptes, 54 à 134 pour le corps.

| Lignes | Étape ou contrainte | Rôle |
|--------|---------------------|------|
| 17 à 30 | `has_one = market`, coffres et mints liés aux pools | Pas de faux marché, oracle, coffre ou token |
| 31 à 35 | La position appartient à ces deux pools | Pas de saisie dans un autre actif |
| 56 et 57 | `ZeroAmount`, `NoDebt` | Appels inutiles refusés tôt |
| 59 | `accrue` sur le pool de dette | HF et dette à jour |
| 61 | Devis, avec les prix vérifiés (lignes 109 à 134) | Mêmes refus d'oracle qu'à l'emprunt |
| 62 à 65 | `seize >= min_collateral_out` | Glissement |
| 66 à 80 | Dette, collatéral, puis effacement éventuel | Comptabilité complète avant les transferts |
| 82 à 97 | Paiement, puis remise du collatéral | Les deux ou aucun |

Aucune ligne ne lit `paused` : une liquidation n'est jamais mise en pause. La signature du liquidateur n'a pas à avoir de lien avec la position.

### Passage 5 : reconnaître la perte

Fichier `programs/solend/src/state/loan.rs`, lignes 61 à 102.

* `collect_liquidation` (lignes 62 à 70) encaisse sans la règle de poussière de `repay` : le devis a déjà jugé.
* `write_off` (lignes 73 à 86) calcule la dette restante, retire sa part normalisée du pool et de la position, puis prélève sur `reserves_wad` le plus petit montant entre les réserves et la perte.

Aucun token ne bouge pendant l'effacement. `total_borrows` baisse de la perte et `reserves` baisse de la part absorbée : la différence est exactement ce que perdent les prêteurs, via `total_assets`.

## 4. Erreurs et failles possibles

Dans le tableau, « calcul » désigne `crates/solend-math/tests/liquidation.rs` et « programme » désigne `programs/solend/tests/liquidation.rs`. Les tests cités passent tous sur une copie du tag (139 tests Rust, avec le binaire du programme présent dans `target/deploy`). **Mutation** : l'erreur a été introduite dans une copie du code de calcul et le test cité a échoué. **Lecture** : la correspondance vient de la lecture du test.

| Erreur ou faille | Test qui la détecte | Preuve |
|------------------|---------------------|--------|
| Liquider à `HF = 1` exactement | `a_health_factor_of_exactly_one_is_safe` (calcul) | Mutation |
| Oublier la règle de la petite dette à sa borne | `a_small_debt_can_be_repaid_in_full` (calcul) | Mutation |
| Oublier le bonus | `half_of_a_slightly_unhealthy_debt_can_be_repaid` (calcul) | Mutation |
| Saisir avec le prix bas au lieu du prix central | `the_liquidator_may_repay_less_than_allowed` (calcul) | Mutation |
| Arrondir la saisie finale vers le haut | `half_of_a_slightly_unhealthy_debt_can_be_repaid` (calcul) | Mutation |
| Faire payer le prix plein quand le collatéral manque | `when_collateral_runs_out_the_rest_is_bad_debt` (calcul) | Mutation |
| Arrondir vers le bas le prix de tout le collatéral (dernière étape) | `when_collateral_runs_out_the_rest_is_bad_debt` (calcul) | Mutation |
| Ne pas signaler la créance perdue | `when_collateral_runs_out_the_rest_is_bad_debt` (calcul) | Mutation |
| Supprimer la règle de poussière | `a_partial_repayment_cannot_leave_dust` (calcul) | Mutation |
| Liquider une position saine | `a_healthy_position_cannot_be_liquidated` (programme) | Lecture |
| Liquider à cause de la seule incertitude | `price_uncertainty_alone_liquidates_nobody` (programme) | Lecture |
| Mal tenir les comptes ou ignorer le close factor | `half_of_the_debt_buys_collateral_with_a_bonus` (programme) | Lecture |
| Ignorer `min_collateral_out` | `the_liquidator_bounds_both_sides_of_the_trade` (programme) | Lecture |
| Accepter un appel nul ou sans dette | `an_empty_liquidation_is_refused`, `a_position_without_debt_cannot_be_liquidated` (programme) | Lecture |
| Liquider avec un prix périmé | `liquidation_needs_fresh_prices` (programme) | Lecture |
| Laisser la pause bloquer la liquidation | `liquidation_is_never_paused` (programme) | Lecture |
| Présenter les mauvais pools | `a_position_can_only_be_liquidated_through_its_own_pools` (programme) | Lecture |
| Laisser la créance perdue en suspens | `debt_beyond_the_collateral_is_written_off_at_once` (programme) | Lecture |
| Ne pas puiser dans les réserves | `reserves_absorb_a_loss_before_lenders_do` (programme), `scenario_with_bad_debt` (`scenario.rs`) | Lecture |
| S'écarter des montants du workflow | `scenario_with_a_recoverable_liquidation` (`scenario.rs`) | Lecture |

**Trous dans les tests.**

* Les tests de calcul passent encore si l'on arrondit le close factor vers le haut, si l'on remplace le seuil de 0,95 par 0,94 ou 0,96, ou `<` par `<=` sur ce seuil, ou si l'on refuse un reste égal à `min_borrow` (constaté par mutation). L'exercice 11 couvre ces bornes.
* Ils passent aussi avec un autre arrondi sur les étapes intermédiaires (valeur remboursée, bonus, deux premières étapes du prix de tout le collatéral) : les prix choisis ne les distinguent pas.
* Aucun test ne détecterait la suppression de `accrue` à la ligne 59 de l'instruction. `reserves_absorb_a_loss_before_lenders_do` attend des réserves nulles et des actifs égaux à la caisse, ce qui resterait vrai sans accumulation (lecture).
* Aucun test n'a des réserves plus grandes que la perte. Un `write_off` qui viderait toujours les réserves passerait (lecture).
* Aucun test ne vérifie les événements `Liquidated` et `BadDebtRealized`, ni ne présente un faux coffre ou un faux mint à `liquidate`.

**Limites de conception.** Les deux premières ont été constatées avec des tests temporaires sur le programme, non conservés.

* Bob doit 8 000 USDC (jour 0) et SOL tombe à 50 $. Un liquidateur qui fixe `max_repay = 4 761,904761` (une unité sous le prix de tout le collatéral) laisse 19 unités de base de SOL dans la position, avec 3 238,095239 USDC de dette. Rien n'est effacé : les actifs des prêteurs affichent toujours 10 000 USDC. Un second appel, qui paie 1 unité, reconnaît la perte (actifs 6 761,904762). Entre les deux, un prêteur peut encore sortir au pair, ce que l'ADR 0007 voulait éviter. Le rapport signale le reliquat sans valeur, pas qu'on peut le fabriquer exprès.
* `min_borrow` n'a aucune borne dans `RiskConfig::validate`. Le `risk_authority` qui le met à `u64::MAX` rend toute position malsaine liquidable à 100 % et interdit à l'emprunteur tout remboursement partiel.
* Liquider demande de posséder le token de dette : aucun prêt éclair n'est fourni (rapport de phase).

## 5. À retenir

1. On liquide sous `HF < 1`, aux prix centraux.
2. La moitié de la dette si la position est à peine malsaine, tout sous 0,95 ou pour une petite dette.
3. La saisie vaut le remboursement plus le bonus. Si le collatéral manque, on le prend en entier et on paie seulement ce qu'il vaut.
4. Une dette sans plus aucun collatéral est effacée aussitôt : réserves d'abord, prêteurs ensuite.
5. Sous `HF = seuil × (1 + bonus)`, liquider ne peut plus sauver la position : d'où l'intérêt d'agir tôt et d'un LTV prudent.

## 6. Questions d'auto évaluation

1. 100 SOL, dette 8 000 USDC, SOL à 90 $, seuil 80 %, bonus 5 %. Quel HF, quel remboursement maximal, quelle saisie pour tout rembourser ?
2. Même position à 60 $. Que paie un liquidateur qui prend tout, et quelle dette est effacée ?
3. Dette 100 USDC, `min_borrow` 10, `HF = 0,90`, collatéral suffisant. Que donnent `max_repay` à 95, 90 et 100 ?
4. SOL est publié à `100 ± 1` $ et Bob a un HF de 1 exactement au prix central. Est il liquidable ?
5. Pourquoi `liquidate` n'appelle t elle pas simplement `Pool::repay` pour encaisser ?

## Réponses

1. `HF = 100 × 90 × 80 % / 8 000 = 0,90`. Tout est ouvert. `8 000 × 1,05 / 90 = 93,333333333` SOL.
2. `6 000 / 1,05 = 5 714,285715` USDC (arrondi vers le haut), les 100 SOL sont pris et `2 285,714285` USDC sont effacés.
3. 95 : refus (`DustDebtRemaining`). 90 : accepté, il reste 10. 100 : accepté, la dette est soldée.
4. Non. La liquidation lit le prix central, et `HF = 1` n'est pas sous 1.
5. `Pool::repay` applique la règle de poussière sans savoir s'il reste du collatéral. Dans le cas d'une saisie totale, un reste inférieur à `min_borrow` doit être accepté puis effacé. C'est le devis qui juge.
