# Le workflow complet, avec un scénario chiffré

Tous les montants ci-dessous sont calculés avec les règles exactes du protocole (entiers et arrondis compris). Le code doit retrouver ces nombres : le test de bout en bout `scenario` (phase 7) les vérifie.

## Vue d'ensemble

```mermaid
flowchart TD
    A["Étape 1 : Initialisation du marché et des pools"] --> B["Étape 2 : Dépôt du prêteur"]
    B --> C["Étape 3 : Dépôt du collatéral"]
    C --> D["Étape 4 : Emprunt"]
    D --> E["Étape 5 : Les intérêts courent"]
    E --> F["Étape 6 : Remboursement partiel"]
    F --> G["Étape 7 : Retrait du prêteur"]
    G --> H["Étape 8 : Chute du prix et liquidation"]
    H --> I["Étape 9 : Mise à jour des paramètres de risque"]
    I --> J["Étape 10 : Remboursement total et clôture"]
    J --> K["Étape 11 : Réserves encaissées, retrait final"]
```

**Comment le lire.** De haut en bas, dans l'ordre chronologique du scénario.

Chaque étape correspond à une ou plusieurs instructions du programme, détaillées plus bas.

## Les personnages et les réglages

| Qui | Rôle |
|-----|------|
| Diana | `admin` et `risk_authority` |
| Alice | prêteuse d'USDC |
| Bob | emprunte des USDC contre des SOL |
| Carol | liquidatrice |

Les tokens « SOL » et « USDC » du scénario sont des tokens de test SPL.

| Réglage | Pool SOL (collatéral) | Pool USDC (dette) |
|---------|-----------------------|-------------------|
| Décimales | 9 | 6 |
| LTV | 70 % | 0 (ne sert pas de collatéral) |
| Seuil de liquidation | 80 % | 0 |
| Bonus de liquidation | 5 % | 0 |
| Taux plancher | sans objet | 2 % |
| Kink | sans objet | 80 % |
| slope1 et slope2 | sans objet | 10 % et 100 % |
| Facteur de réserve | sans objet | 10 % |
| Emprunt minimal | sans objet | 10 USDC |

Tous les pools ont un âge de prix maximal de 60 s, une confiance maximale de 2 % et des plafonds assez hauts pour ne pas intervenir. Le pool SOL reçoit le même modèle de taux que le pool USDC, sans effet puisque personne n'y emprunte.

## 1. Initialisation

Diana appelle `initialize_market`, puis `initialize_pool` pour SOL et pour USDC. Chaque pool reçoit deux coffres : liquidités et collatéral. Aucun argent n'a encore bougé.

## 2. Dépôt du prêteur

Alice appelle `open_lender_position` puis `deposit(10 000 USDC)`.

Le pool est vide, donc :

```
shares = floor(10 000 000 000 × (0 + 1 000 000) / (0 + 1)) = 10 000 000 000 000 000
```

Les montants sont en unités de base (1 USDC = 1 000 000). Alice détient toutes les parts.

| cash | emprunts | réserves | actifs des prêteurs | U | taux d'emprunt |
|------|----------|----------|---------------------|---|----------------|
| 10 000 | 0 | 0 | 10 000 | 0 % | 2 % |

## 3. Dépôt du collatéral

Bob appelle `open_borrow_position` (collatéral SOL, dette USDC) puis `deposit_collateral(100 SOL)`. Aucun prix n'est nécessaire : ajouter une garantie ne crée aucun risque.

## 4. Emprunt

Prix publiés : SOL = 150,00 ± 0,15 $ et USDC = 1,000 ± 0,001 $.

Pour prêter, le protocole prend le cas le moins favorable :

```
valeur collatéral = 100 × (150,00 − 0,15) = 14 985,00 $
dette maximale    = 14 985,00 × 70 %      = 10 489,50 $
en USDC           = 10 489,50 / 1,001     = 10 479,020979 USDC
```

Bob demande 8 000 USDC, c'est accepté. Health Factor au prix central : `100 × 150 × 80 % / 8 000 = 1,50`.

| cash | emprunts | actifs | U | taux d'emprunt | taux prêteur |
|------|----------|--------|---|----------------|--------------|
| 2 000 | 8 000 | 10 000 | 80 % | 10 % | 7,2 % |

Le taux d'emprunt vaut `2 % + 80 % × 10 % = 10 %`. Le taux prêteur vaut `10 % × 80 % × (1 − 10 %) = 7,2 %`.

## 5. Les intérêts courent (180 jours)

Personne n'a rien à faire. À la prochaine action, le programme accumule :

```
facteur      = 10 % × 180 / 365 = 4,931507 %
borrow_index = 1,000000000000 → 1,049315068493
intérêts     = 394,520548 USDC
réserves     = 10 % des intérêts = 39,452055 USDC
```

| cash | emprunts | réserves | actifs | U | taux d'emprunt |
|------|----------|----------|--------|---|----------------|
| 2 000 | 8 394,520548 | 39,452055 | 10 355,068493 | 80,76 % | 10,76 % |

L'utilisation a dépassé le kink : le taux commence à grimper vite.

## 6. Remboursement partiel

Bob appelle `repay(2 000 USDC)`. Sa dette tombe à 6 394,520548 USDC.

| cash | emprunts | U | taux d'emprunt | taux prêteur |
|------|----------|---|----------------|--------------|
| 4 000 | 6 394,520548 | 61,52 % | 8,15 % | 4,51 % |

## 7. Retrait du prêteur

Alice veut retirer 1 000 USDC. Son application convertit ce montant en parts, arrondi vers le haut : 965 710 657 229 768 parts. Elle appelle `withdraw` et reçoit 1 000,000000 USDC. Ses parts restantes valent 9 355,068492 USDC.

| cash | emprunts | actifs | U |
|------|----------|--------|---|
| 3 000 | 6 394,520548 | 9 355,068493 | 68,07 % |

## 8. Chute du prix et liquidation (jour 210)

Les 30 jours ajoutent 46,285726 USDC d'intérêts. La dette de Bob vaut 6 440,806274 USDC.

SOL tombe à 78,00 $. Au prix central :

```
HF = 100 × 78 × 80 % / 6 440,806274 = 0,9688
```

`HF < 1` : la position est liquidable. `HF ≥ 0,95` : Carol peut rembourser au plus 50 % de la dette.

```
remboursé = 50 % × 6 440,806274           = 3 220,403137 USDC
saisi     = 3 220,403137 × 1,05 / 78      = 43,3516 SOL (environ)
gain brut = valeur saisie − remboursé     = environ 161,02 $
```

Après la liquidation, Bob garde environ 56,6484 SOL de collatéral et doit 3 220,403137 USDC. Son HF remonte à environ 1,098 : la position est de nouveau saine.

| cash | emprunts | actifs | U | taux d'emprunt |
|------|----------|--------|---|----------------|
| 6 220,403137 | 3 220,403137 | 9 396,725646 | 34,11 % | 5,41 % |

## 9. Mise à jour des paramètres de risque

Le moteur Python signale que SOL est devenu plus volatil. Il propose un LTV de 67 % et un seuil de 77 %. Diana relit le fichier puis signe `update_risk_config`.

La baisse du seuil est de 3 points, sous la limite de 5 points. Une nouvelle baisse demanderait d'attendre une heure.

Effet immédiat sur Bob : son HF passe d'environ 1,098 à environ 1,056. Sa dette dépassait déjà sa limite d'emprunt (environ 3 087 USDC à 70 %, avec SOL à 78 ± 0,078 et USDC à 1,000 ± 0,001) ; elle s'en éloigne encore avec la nouvelle limite d'environ 2 954 USDC.

## 10. Remboursement total et clôture (jour 240)

Les intérêts ajoutent 14,322816 USDC. Bob appelle `repay` avec le montant « tout » : il paie exactement 3 234,725953 USDC. Sans dette, il retire tout son collatéral restant avec `withdraw_collateral`, sans qu'aucun prix soit nécessaire, puis ferme la position avec `close_borrow_position` et récupère le rent.

## 11. Réserves et retrait final

Diana appelle `collect_reserves` et encaisse 45,512908 USDC.

Alice retire toutes ses parts : 9 409,616180 USDC. Avec les 1 000 déjà retirés, elle a reçu 10 409,616180 USDC pour 10 000 déposés, soit un gain de 409,616180 USDC. Il reste 2 unités de base dans le pool (dont une fraction de réserves), à cause des arrondis en faveur du protocole.

## Variante : et si SOL tombait à 50 $ au jour 210 ?

```
HF = 100 × 50 × 80 % / 6 440,806274 = 0,62
valeur du collatéral            = 5 000,00 $
le liquidateur paie             = 5 000 / 1,05 = 4 761,904762 USDC
créance irrécouvrable           = 6 440,806274 − 4 761,904762 = 1 678,901512 USDC
couverte par les réserves       = environ 44,08 USDC
perte supportée par les prêteurs = environ 1 634,82 USDC
```

Carol prend les 100 SOL, la dette restante est effacée dans la même instruction et l'événement `BadDebtRealized` est émis. La valeur des parts d'Alice baisse. C'est le risque réel d'un prêteur, et la raison d'un LTV prudent.
