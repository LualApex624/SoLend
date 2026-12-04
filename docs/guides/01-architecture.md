# Guide de la phase 1 : l'architecture

Temps de lecture : 10 à 15 minutes. Aucun code à écrire, aucun exercice.

Sources : [`docs/architecture.md`](../architecture.md) (rédigé en anglais), [`docs/plan.md`](../plan.md), les deux schémas de [`contracts/`](../../contracts/) et le [rapport de phase](../reports/01-rapport.md).

## 1. But de la phase et place dans le protocole

La phase 0 a fixé les règles. La phase 1 dessine les plans : **quelles données existent, qui peut les modifier, et comment les morceaux communiquent.** Elle ne contient toujours pas de code.

Elle livre la liste des comptes et de leurs adresses, vingt et une instructions, huit invariants, un découpage en modules, un plan de construction et deux contrats JSON.

```mermaid
flowchart LR
    user["Portefeuille (prêteur, emprunteur, liquidateur)"]
    ops["Admin et responsable du risque"]
    app["Application web"]
    solend["Programme solend"]
    token["Programme SPL Token"]
    oracle["Récepteur Pyth ou demo_oracle"]
    risk["Moteur de risque Python"]
    user --> app --> solend
    ops --> solend
    solend --> token
    oracle -.->|"comptes de prix"| solend
    solend -.->|"instantanés des comptes"| risk
    risk -.->|"proposition relue et signée par une personne"| ops
    risk -.->|"rapport de risque"| app
```

Ce schéma reprend celui des lignes 7 à 24 de `docs/architecture.md`. Le point à remarquer : aucune flèche ne va du moteur de risque vers le programme. Une personne se trouve toujours entre les deux.

Le dépôt prévu (lignes 28 à 36) sépare les calculs (`crates/solend-math`), le programme (`programs/solend`), l'oracle de démonstration (`programs/demo-oracle`), le moteur de risque (`risk-engine`), l'interface (`app`) et les contrats (`contracts`). La plupart de ces dossiers restent à créer.

### Le plan de construction

`docs/plan.md` enchaîne les étapes (lignes 7 à 19). Chacune vit sur sa branche et ne rejoint la branche principale qu'après ses vérifications (formatage, analyse statique, compilation, tests). Le moteur de risque dépend seulement des calculs d'intérêt, il peut donc avancer en parallèle de l'emprunt. Le déploiement sur Devnet n'est exécuté qu'avec un accord explicite (ligne 19).

## 2. Les concepts

### Côté Solana

* **Le programme ne retient rien.** Tout l'état vit dans des comptes passés à chaque instruction. Le programme doit donc vérifier que chaque compte reçu est bien le bon.
* **PDA et graines.** Une PDA est une adresse calculée à partir du programme et de graines. Par exemple, une `LenderPosition` dérive de `"lender"`, du pool et du propriétaire. Il ne peut y en avoir qu'une par couple. Le **bump** est l'octet qui complète les graines pour obtenir une adresse valide.
* **Propriétaire d'un compte** : le seul programme autorisé à modifier ses données.
* **Coffre** (*vault*) : un compte de token SPL dont le propriétaire est la PDA du pool. Aucune clé privée ne le contrôle.
* **CPI** : l'appel d'un programme par un autre, par exemple `solend` qui demande un transfert au programme SPL Token.
* **Rent** : un dépôt en lamports (1 SOL = 10^9 lamports) qui rend un compte permanent. Il est rendu à la fermeture.
* **IDL** : la description de l'interface du programme, produite par Anchor (le cadriciel Rust utilisé). Le client web en sera généré.

### Côté finance et conception

* **Invariant** : une phrase qui doit rester vraie après chaque instruction. C'est la liste de ce que les tests chercheront à casser.
* **RiskConfig** : les réglages de sécurité d'un pool (LTV, seuil, bonus, plafonds, emprunt minimal, règles de prix).
* **RateModel** : les réglages du taux (`base_rate_bps`, `slope1_bps`, `slope2_bps`, `kink_bps`, `reserve_factor_bps`).
* **Contrat JSON** (*JSON Schema*) : la forme exacte d'un fichier échangé entre deux morceaux, vérifiable par une machine.

### Un exemple chiffré

Prenons le scénario du projet : un pool SOL (9 décimales) et un pool USDC (6 décimales), une prêteuse et un emprunteur.

**Combien de comptes le protocole crée-t-il ?**

| Compte | Nombre |
|--------|--------|
| `Market` | 1 |
| `Pool` (SOL et USDC) | 2 |
| Coffre de liquidités et coffre de collatéral (2 par pool) | 4 |
| `LenderPosition` (la prêteuse) | 1 |
| `BorrowPosition` (collatéral SOL, dette USDC) | 1 |
| **Total** | **9** |

Il faut y ajouter les mints, les comptes de token des utilisateurs et les comptes de prix.

**Comment les réglages s'écrivent on-chain.**

```
LTV 70 %                    ltv_bps = 7 000
seuil 80 %                  liquidation_threshold_bps = 8 000
bonus 5 %                   liquidation_bonus_bps = 500
emprunt minimal 10 USDC     min_borrow = 10 × 1 000 000 = 10 000 000
100 SOL de collatéral       collateral_amount = 100 × 10^9 = 100 000 000 000
```

**Vérification d'une borne** (ADR 0008) : le seuil multiplié par (1 + bonus) doit rester sous 100 %.

```
80 % × (1 + 5 %) = 84 %, donc accepté
95 % × (1 + 20 %) = 114 %, donc refusé
```

La deuxième ligne est instructive : 95 % et 20 % sont chacun le maximum autorisé, mais leur combinaison est interdite.

## 3. Lecture commentée des passages clés

### Passage 1 : les comptes et leurs adresses

Fichier `docs/architecture.md`, lignes 40 à 52.

| Compte | Graines | À quoi il sert |
|--------|---------|----------------|
| `Market` | `"market"`, créateur, market_id | Les rôles (`admin`, `pending_admin`, `risk_authority`) et le programme d'oracle |
| `Pool` | `"pool"`, market, mint | La comptabilité d'un token et ses réglages |
| Coffre de liquidités | `"liquidity"`, pool | Les tokens prêtables |
| Coffre de collatéral | `"collateral"`, pool | Les garanties, jamais prêtées |
| `LenderPosition` | `"lender"`, pool, owner | Les parts (`shares`) |
| `BorrowPosition` | `"borrow"`, collateral_pool, debt_pool, owner | Le collatéral et la dette normalisée |
| Prix de démonstration | `"price"`, authority, feed_id | Un prix au format Pyth, écrit par `demo_oracle` |

Deux observations. D'abord, les graines sont une règle d'unicité : un seul pool par token dans un marché. Ensuite, l'ordre des graines d'une `BorrowPosition` compte : (collatéral SOL, dette USDC) et (collatéral USDC, dette SOL) sont deux positions différentes.

Le champ `cash` du `Pool` est la mémoire comptable du coffre. Les lignes 50 et 52 détaillent `RiskConfig` et `RateModel`, rangés dans le pool.

### Passage 2 : les instructions

Fichier `docs/architecture.md`, lignes 56 à 78.

Chaque ligne du tableau répond à quatre questions : qui signe, faut-il accumuler les intérêts, faut-il des prix, quel est l'effet.

| Famille | Instructions |
|---------|--------------|
| Gouvernance (lignes 58 à 66) | `initialize_market`, `propose_admin`, `accept_admin`, `set_risk_authority`, `initialize_pool`, `update_risk_config`, `update_rate_model`, `set_pause`, `collect_reserves` |
| Entretien (ligne 67) | `accrue_interest` |
| Prêteur (lignes 68 à 71) | `open_lender_position`, `deposit`, `withdraw`, `close_lender_position` |
| Emprunteur (lignes 72 à 77) | `open_borrow_position`, `deposit_collateral`, `withdraw_collateral`, `borrow`, `repay`, `close_borrow_position` |
| Liquidateur (ligne 78) | `liquidate` |

Ce qui mérite attention :

* **Les prix ne sont demandés que lorsqu'un risque peut augmenter ou qu'une saisie a lieu** : `borrow`, `liquidate`, et `withdraw_collateral` seulement s'il y a une dette (ligne 74).
* **`repay` accepte n'importe quel payeur** (ligne 76), et la valeur `u64::MAX` signifie « tout rembourser ».
* **Les protections contre un prix qui bouge** figurent dans les arguments : `min_shares_out`, `min_amount_out`, `max_repay`, `min_collateral_out`. L'utilisateur fixe la limite au-delà de laquelle la transaction doit échouer.
* **Le transfert du rôle d'administrateur se fait en deux temps** (lignes 59 et 60) : une faute de frappe dans l'adresse ne fait pas perdre le contrôle, puisque le nouvel administrateur doit accepter.

### Passage 3 : les invariants

Fichier `docs/architecture.md`, lignes 82 à 89.

| Ligne | Invariant, en clair |
|-------|---------------------|
| 82 | Chaque coffre contient au moins ce que la comptabilité annonce |
| 83 | Un don à un coffre ne change jamais le prix d'une part |
| 84 | La somme des dettes normalisées des positions égale le total du pool |
| 85 | La somme des parts des prêteurs égale le total des parts |
| 86 | `borrow_index` ne baisse jamais |
| 87 | Après un emprunt ou un retrait de garantie, la dette respecte le LTV aux prix prudents |
| 88 | Une position dont le HF vaut au moins 1 ne peut pas être liquidée |
| 89 | Le remboursement, le retrait et la liquidation ne sont jamais mis en pause |

L'invariant 1 dit « au moins » et non « exactement » : n'importe qui peut envoyer des tokens à un coffre. Le programme tolère ce surplus et l'ignore.

L'invariant 87 s'applique **au moment de l'action**. Ensuite, le prix peut chuter et la dette dépasser le LTV : c'est le rôle du seuil de liquidation de prendre le relais.

### Passage 4 : la frontière entre calculs et programme

Fichier `docs/architecture.md`, lignes 93 à 103.

La ligne 93 pose la règle : `solend-math` ne connaît aucun compte. Il reçoit des nombres et rend des nombres ou une erreur `MathError`. Le programme garde tous les contrôles de comptes et tous les transferts.

| Module | Rôle |
|--------|------|
| `solend_math::fixed` | Multiplier puis diviser sans déborder, avec un arrondi choisi |
| `solend_math::rate` | Utilisation, taux, accumulation |
| `solend_math::shares` | Conversion entre montants et parts |
| `solend_math::debt` | Dette normalisée et dette actuelle |
| `solend_math::health` | Valeurs, Health Factor, limite d'emprunt |
| `solend_math::liquidation` | Une seule fonction `quote` qui établit le devis |
| `program::oracle` | Tous les contrôles d'un prix |

L'intérêt pour un lecteur qui ne code pas : les formules financières peuvent être testées avec de simples nombres, et les contrôles de sécurité des comptes sont regroupés dans le programme.

### Passage 5 : la proposition de paramètres

Fichier `contracts/risk-proposal.schema.json`, lignes 5 à 24.

La ligne 5 décrit le parcours : écrit par le moteur, relu par une personne, signé par le `risk_authority`. La ligne 7 interdit tout champ non prévu (`additionalProperties: false`). La ligne 12 impose de déclarer la source des données : `synthetic` (inventées pour l'essai) ou `historical`. La ligne 18 rend obligatoires le symbole, la justification et les trois paramètres. Les lignes 22 à 24 plafonnent le LTV à 9 000 bps, le seuil à 9 500 et le bonus à 2 000.

Dans le scénario, le moteur propose pour SOL un LTV de 6 700 bps et un seuil de 7 700 bps. La baisse du seuil vaut `8 000 − 7 700 = 300` bps, sous la limite de 500 bps de l'ADR 0008.

**Limite à comprendre** : ce schéma vérifie chaque valeur séparément. Il accepterait un LTV de 8 000 avec un seuil de 7 000, alors que le LTV doit être strictement inférieur au seuil (ou les deux à zéro). C'est le programme qui devra refuser.

Le second contrat, `contracts/risk-report.schema.json`, décrit le rapport lu par l'interface : volatilité, plus forte chute depuis un sommet (*maximum drawdown*), note de risque, corrélations et stress tests. Sa ligne 16 exige que des données synthétiques soient signalées comme telles dans toute interface.

## 4. Erreurs et failles à éviter

À ce stade, il n'y a **aucun test de code**. La seule vérification faite en phase 1 est que les deux fichiers JSON se lisent correctement avec l'analyseur de Python. Le reste est prévu.

| Erreur ou faille | Conséquence | Test qui la détectera |
|------------------|-------------|-----------------------|
| Accepter un compte substitué (mauvaise PDA, mauvais coffre, mauvais mint) | Vol de fonds ou comptabilité faussée | Revue de sécurité prévue en phase 9. Le plan ne détaille pas ces tests : en prévoir un par contrôle |
| Associer dans une `BorrowPosition` deux fois le même pool | Cas non prévu par la conception | L'ADR 0002 l'interdit. Test non nommé dans le plan, à prévoir pour `open_borrow_position` |
| Associer deux pools de marchés différents | Mélange de deux gouvernances et de deux oracles | Les sources ne l'écrivent pas explicitement : règle à confirmer, puis à tester |
| Lire le solde d'un coffre au lieu de `cash` | Invariant 2 violé | Prévu : tests d'inflation, phase 4 |
| Oublier un contrôle de prix | Invariant 6 contourné | Prévu : un test par refus d'oracle, phase 5 |
| Liquider une position saine | Invariant 7 violé | Prévu : tests de liquidation, phase 7 |
| Mettre en pause le remboursement ou le retrait | Utilisateurs prisonniers | Le plan ne nomme pas ce test : à prévoir pour `set_pause` (comportement décrit dans la user story US-03) |
| Baisser le seuil trop vite | Liquidations soudaines | À prévoir pour `update_risk_config`. L'ADR 0008 impose 1 heure entre deux baisses, mais aucun champ listé ne mémorise la date de la dernière baisse |
| Croire que le schéma JSON suffit à valider une proposition | Paramètres incohérents proposés à la signature | Prévu : en phase 8, les sorties doivent respecter les schémas. Les règles croisées demandent des tests séparés |
| Présenter des données synthétiques comme réelles | Décision de risque trompeuse | Aucun test d'affichage n'est nommé. L'interface (phase 8 bis) devra l'afficher |
| Supposer que les outils de vérification sont installés | Contrôles de fusion impossibles | Le rapport de phase 0 note que `clippy` et `ruff` sont absents, alors que le plan les exige |

## 5. À retenir

1. Tout l'état vit dans des comptes. Les adresses calculées (PDA) rendent chaque compte prévisible et vérifiable.
2. Vingt et une instructions, chacune avec un signataire, un besoin d'accumulation et un besoin de prix.
3. Huit invariants résument ce qui ne doit jamais devenir faux.
4. Les calculs sont isolés dans `solend-math`, les contrôles et les transferts restent dans le programme.
5. Le moteur Python propose, une personne décide, le programme revérifie les bornes.

## 6. Questions d'auto-évaluation

1. Combien de `LenderPosition` un même utilisateur peut-il avoir dans un même pool, et pourquoi ?
2. Pourquoi l'invariant sur les coffres dit-il « au moins » ?
3. Quelles instructions exigent des prix ?
4. Une proposition avec un seuil de 9 500 bps et un bonus de 2 000 bps respecte-t-elle le schéma ? Sera-t-elle acceptable on-chain ?
5. Quel est l'avantage de séparer `solend-math` du programme ?

## Réponses

1. Une seule, car son adresse dérive de `"lender"`, du pool et du propriétaire.
2. Un tiers peut envoyer des tokens à un coffre. Le surplus est ignoré par la comptabilité.
3. `borrow`, `liquidate`, et `withdraw_collateral` quand la position a une dette.
4. Le schéma l'accepte, car chaque valeur est dans sa plage. On-chain elle sera refusée : `95 % × 1,20 = 114 %`, ce qui dépasse 100 %.
5. Les formules se testent avec de simples nombres, sans compte ni réseau, et les contrôles de sécurité restent concentrés dans le programme.
