# Cas d'utilisation

## Diagramme

```mermaid
flowchart LR
    admin(["Administrateur"])
    risk(["Analyste risque"])
    subgraph Gestion
        UC1(["UC1 Créer marché et pools"])
        UC2(["UC2 Mettre à jour les paramètres"])
        UC3(["UC3 Mettre en pause"])
        UC4(["UC4 Encaisser les réserves"])
        UC11(["UC11 Analyser le risque"])
    end
    admin --> UC1
    admin --> UC2
    admin --> UC3
    admin --> UC4
    risk --> UC11
    risk --> UC2
    risk --> UC3
```

**Comment le lire.** Les formes arrondies sont les acteurs et les actions. Une flèche relie un acteur à ce qu'il peut faire.

La gestion est partagée : l'administrateur construit, l'analyste ajuste le risque et peut freiner.

```mermaid
flowchart LR
    lender(["Prêteur"])
    borrower(["Emprunteur"])
    liquidator(["Liquidateur"])
    subgraph Protocole
        UC5(["UC5 Déposer"])
        UC6(["UC6 Retirer"])
        UC7(["UC7 Gérer le collatéral"])
        UC8(["UC8 Emprunter"])
        UC9(["UC9 Rembourser"])
        UC10(["UC10 Liquider"])
    end
    lender --> UC5
    lender --> UC6
    borrower --> UC7
    borrower --> UC8
    borrower --> UC9
    liquidator --> UC10
    UC10 -.->|inclut| UC9
```

**Comment le lire.** Même convention. La flèche pointillée « inclut » signifie qu'une liquidation contient un remboursement.

Chaque acteur a un petit nombre d'actions, ce qui limite les chemins à sécuriser.

## Fiches

### UC1 : créer un marché et des pools
* **Préconditions** : un portefeuille financé, des mints SPL Token, des comptes de prix.
* **Scénario nominal** : `initialize_market`, puis `initialize_pool` pour chaque actif.
* **Erreurs** : `Unauthorized`, `InvalidOracleProgram`, `InvalidRiskConfig`, `InvalidRateModel`, `UnsupportedMintDecimals`, `PriceAccountRequired`.

### UC2 : mettre à jour les paramètres
* **Préconditions** : être `admin` ou `risk_authority` pour le risque, `admin` pour le modèle de taux.
* **Scénario nominal** : relire la proposition, signer `update_risk_config` (commande `pnpm ops risk-update`) ou `update_rate_model` (qui accumule d'abord les intérêts avec l'ancien modèle).
* **Erreurs** : `Unauthorized`, `InvalidRiskConfig` (dont un filtre de prix sous son plancher), `ThresholdDecreaseTooLarge`, `ThresholdCooldownActive`, `InvalidRateModel`.

### UC3 : mettre en pause
* **Préconditions** : être `admin` ou `risk_authority`.
* **Scénario nominal** : `set_pause` (commande `pnpm ops pause`) active ou désactive les nouveaux dépôts, collatéraux ou emprunts.
* **Erreurs** : `Unauthorized`, `InvalidPauseFlags`.

### UC4 : encaisser les réserves
* **Préconditions** : être `admin`, réserves et liquidités positives.
* **Scénario nominal** : `collect_reserves(montant)` vers un compte de token du même mint.
* **Erreurs** : `Unauthorized`, `InsufficientReserves`, `InsufficientLiquidity`, `ZeroAmount`.

### UC5 : déposer
* **Préconditions** : position de prêteur ouverte, solde suffisant, pool non en pause de dépôt.
* **Scénario nominal** : accumulation, calcul des parts, transfert vers le coffre de liquidités.
* **Erreurs** : `ZeroAmount`, `ZeroShares`, `DepositPaused`, `SupplyCapExceeded`, `SlippageExceeded`.

### UC6 : retirer
* **Préconditions** : détenir les parts demandées.
* **Scénario nominal** : accumulation, valeur des parts, transfert vers le prêteur.
* **Erreurs** : `ZeroAmount`, `InsufficientShares`, `InsufficientLiquidity`, `SlippageExceeded`.
* **Remarque** : le retrait s'exprime en parts. L'application convertit un montant voulu en parts, arrondi vers le haut.

### UC7 : gérer le collatéral
* **Préconditions** : position d'emprunt ouverte.
* **Scénario nominal** : `open_borrow_position` une fois par paire, `deposit_collateral` ajoute, `withdraw_collateral` retire après vérification du LTV s'il y a une dette, `close_borrow_position` ferme une position vide.
* **Erreurs** : `SamePool`, `PoolMismatch`, `ZeroAmount`, `CollateralPaused`, `CollateralCapExceeded`, `NotACollateral`, `InsufficientCollateral`, `ExceedsBorrowLimit`, `MissingOracleAccounts`, `PositionNotEmpty`, erreurs de prix.

### UC8 : emprunter
* **Préconditions** : collatéral déposé, prix valides, liquidités.
* **Scénario nominal** : accumulation, lecture des deux prix, vérification du LTV, transfert à l'emprunteur.
* **Erreurs** : `ZeroAmount`, `BorrowPaused`, `InsufficientLiquidity`, `BorrowCapExceeded`, `BorrowTooSmall`, `ExceedsBorrowLimit`, erreurs de prix.

Erreurs de prix communes : `InvalidOracleAccount`, `PriceFeedMismatch`, `PriceNotVerified`, `StalePrice`, `InvalidPrice`, `ConfidenceTooWide`.

### UC9 : rembourser
* **Préconditions** : une dette. N'importe qui peut payer pour la position.
* **Scénario nominal** : accumulation, transfert vers le coffre, réduction de la dette. La valeur maximale du montant signifie « tout ».
* **Erreurs** : `ZeroAmount`, `NoDebt`, `DustDebtRemaining`, `PoolMismatch`.

### UC10 : liquider
* **Préconditions** : `HF < 1`, prix valides.
* **Scénario nominal** : accumulation, calcul du devis, paiement de la dette, transfert du collatéral, effacement éventuel d'une créance irrécouvrable.
* **Erreurs** : `PositionHealthy`, `NoDebt`, `ZeroAmount`, `SlippageExceeded`, `DustDebtRemaining`, `DustCollateralRemaining`, `NothingToLiquidate`, erreurs de prix.

### UC11 : analyser le risque
* **Préconditions** : historique de prix, instantané de positions.
* **Scénario nominal** : calcul des indicateurs, stress tests, rapport et proposition conformes aux schémas.
* **Erreurs** : données insuffisantes, prix négatifs ou manquants, proposition hors bornes.
