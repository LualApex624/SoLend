# Diagrammes d'activité

Losange : une décision. Boîte rouge : un refus. Un refus annule toute la transaction.

## Emprunt

```mermaid
flowchart TD
    A([borrow]) --> B{montant nul ?}
    B -->|oui| X1["ZeroAmount"]
    B -->|non| C{emprunt en pause ?}
    C -->|oui| X2["BorrowPaused"]
    C -->|non| D["accumuler les intérêts"]
    D --> E{montant supérieur au cash ?}
    E -->|oui| X3["InsufficientLiquidity"]
    E -->|non| F{dette totale dépasse borrow_cap ?}
    F -->|oui| X4["BorrowCapExceeded"]
    F -->|non| G{dette de la position sous min_borrow ?}
    G -->|oui| X5["BorrowTooSmall"]
    G -->|non| H{deux prix valides ?}
    H -->|non| X6["erreur de prix"]
    H -->|oui| I{dette au-dessus du LTV ?}
    I -->|oui| X7["ExceedsBorrowLimit"]
    I -->|non| J([transférer et enregistrer la dette])
    classDef refus fill:#fdecec,stroke:#c0392b,color:#7b1f15
    class X1,X2,X3,X4,X5,X6,X7 refus
```

**Comment le lire.** Suis les flèches depuis le haut. Chaque losange doit répondre « du bon côté » pour atteindre le transfert.

Les vérifications peu coûteuses viennent d'abord, les prix et le LTV ensuite.

## Validation d'un prix

```mermaid
flowchart TD
    A([charger un prix]) --> B{propriétaire = oracle_program ?}
    B -->|non| X1["InvalidOracleAccount"]
    B -->|oui| C{adresse fixée et différente ?}
    C -->|oui| X1
    C -->|non| J{données au format PriceUpdateV2 ?}
    J -->|non| X1
    J -->|oui| D{vérification complète ?}
    D -->|non| X2["PriceNotVerified"]
    D -->|oui| E{bon identifiant de flux ?}
    E -->|non| X3["PriceFeedMismatch"]
    E -->|oui| F{trop ancien ?}
    F -->|oui| X4["StalePrice"]
    F -->|non| G{prix positif et exposant raisonnable ?}
    G -->|non| X5["InvalidPrice"]
    G -->|oui| H{confiance trop large ?}
    H -->|oui| X6["ConfidenceTooWide"]
    H -->|non| I([prix utilisable])
    classDef refus fill:#fdecec,stroke:#c0392b,color:#7b1f15
    class X1,X2,X3,X4,X5,X6 refus
```

**Comment le lire.** Le même enchaînement s'applique à chaque prix lu.

Un prix doit passer toutes les portes. Il n'existe aucun chemin « avec avertissement ». Les deux filtres réglables ont un plancher (30 s, 0,5 %) pour qu'aucun réglage ne bloque les liquidations.

## Retrait de collatéral

```mermaid
flowchart TD
    A([withdraw_collateral]) --> B{montant nul ?}
    B -->|oui| X1["ZeroAmount"]
    B -->|non| C{montant supérieur au collatéral ?}
    C -->|oui| X2["InsufficientCollateral"]
    C -->|non| D{la position a une dette ?}
    D -->|non| H([transférer le collatéral])
    D -->|oui| E["accumuler les intérêts"]
    E --> F{deux prix valides ?}
    F -->|non| X3["erreur de prix"]
    F -->|oui| G{dette sous le LTV du collatéral restant ?}
    G -->|non| X4["ExceedsBorrowLimit"]
    G -->|oui| H
    classDef refus fill:#fdecec,stroke:#c0392b,color:#7b1f15
    class X1,X2,X3,X4 refus
```

**Comment le lire.** La branche « non » du troisième losange est le chemin court, sans oracle.

Sans dette, l'argent appartient entièrement à l'utilisateur : rien ne doit le retenir.

## Liquidation : décider

```mermaid
flowchart TD
    A([liquidate]) --> B{montant maximal nul ?}
    B -->|oui| X1["ZeroAmount"]
    B -->|non| C{position avec dette ?}
    C -->|non| X2["NoDebt"]
    C -->|oui| D["accumuler les intérêts"]
    D --> E{deux prix valides ?}
    E -->|non| X3["erreur de prix"]
    E -->|oui| F{HF inférieur à 1 ?}
    F -->|non| X4["PositionHealthy"]
    F -->|oui| G{HF sous 0,95 ou petite dette ?}
    G -->|oui| H["maximum = 100 % de la dette"]
    G -->|non| I["maximum = 50 % de la dette"]
    H --> J([calculer le devis])
    I --> J
    classDef refus fill:#fdecec,stroke:#c0392b,color:#7b1f15
    class X1,X2,X3,X4 refus
```

**Comment le lire.** Ce diagramme s'arrête au calcul du devis, détaillé juste après.

La gravité de la situation décide de la part de dette qu'on peut rembourser. Une dette est petite si elle ne dépasse pas deux fois le minimum applicable, c'est à dire le plus petit du minimum accepté à l'emprunt et du `min_borrow` actuel (zéro pour une dette déjà dessous).

## Liquidation : exécuter

```mermaid
flowchart TD
    A([devis]) --> B["remboursé = min(max demandé, maximum permis)"]
    B --> C["saisi = valeur remboursée avec bonus"]
    C --> D{saisi dépasse le collatéral ?}
    D -->|oui| E["saisi = tout, remboursé réduit"]
    D -->|non| G
    E --> G{saisi ou remboursé nul ?}
    G -->|oui| X2["NothingToLiquidate"]
    G -->|non| N{il reste du collatéral et de la dette ?}
    N -->|non| H{saisi sous min_collateral_out ?}
    N -->|oui| F{dette restante sous le minimum applicable ?}
    F -->|oui| X1["DustDebtRemaining"]
    F -->|non| P{collatéral restant trop petit pour rembourser ce minimum ?}
    P -->|oui| X4["DustCollateralRemaining"]
    P -->|non| H
    H -->|oui| X3["SlippageExceeded"]
    H -->|non| I["mettre à jour la position et les deux pools"]
    I --> J{plus de collatéral et dette restante ?}
    J -->|oui| K["effacer la créance : réserves puis prêteurs"]
    J -->|non| L["deux transferts"]
    K --> L
    L --> M([terminé])
    classDef refus fill:#fdecec,stroke:#c0392b,color:#7b1f15
    class X1,X2,X3,X4 refus
```

**Comment le lire.** La branche « oui » du premier losange est le cas d'une position insolvable.

On ne demande jamais au liquidateur de payer plus que ce que vaut ce qu'il reçoit. Les deux refus sur les restes empêchent de laisser une dette ou un collatéral que personne ne viendrait chercher.

## Cycle de vie d'une position d'emprunt

```mermaid
stateDiagram-v2
    [*] --> Vide : open_borrow_position
    Vide --> Garantie : deposit_collateral
    Garantie --> Vide : withdraw_collateral total
    Garantie --> Saine : borrow
    Saine --> Garantie : repay total
    Saine --> Liquidable : prix en baisse ou intérêts
    Liquidable --> Saine : repay, dépôt ou liquidation partielle
    Liquidable --> Garantie : repay total ou liquidation totale avec reste
    Liquidable --> Vide : collatéral épuisé
    Vide --> [*] : close_borrow_position
```

**Comment le lire.** Chaque boîte est un état, chaque flèche l'action ou l'événement qui en fait changer.

« Liquidable » n'est pas enregistré dans le compte : c'est le résultat du calcul du Health Factor à un instant donné. On ne ferme qu'une position vide.
