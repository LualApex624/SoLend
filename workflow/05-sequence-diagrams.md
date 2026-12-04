# Diagrammes de séquence

Dans chaque diagramme, le temps descend. Une flèche pleine est un appel, une flèche pointillée une réponse. « Token Program » est le programme SPL Token.

## Dépôt

```mermaid
sequenceDiagram
    actor U as Prêteur
    participant S as Programme solend
    participant T as Token Program
    U->>S: deposit(amount, min_shares_out)
    S->>S: vérifier signataire, PDA, mint, pause
    S->>S: accumuler les intérêts
    S->>S: calculer les parts (arrondi vers le bas)
    S->>S: vérifier supply_cap et min_shares_out
    S->>S: cash et parts augmentés
    S->>T: transfer_checked du prêteur vers liquidity_vault
    T-->>S: ok
    S-->>U: événement Deposited
```

**Comment le lire.** Les flèches d'une colonne vers elle-même sont des vérifications internes.

Aucun oracle : déposer ne dépend d'aucun prix.

Le programme écrit son état avant d'appeler le Token Program. Si le transfert échoue, toute la transaction est annulée.

## Retrait

```mermaid
sequenceDiagram
    actor U as Prêteur
    participant S as Programme solend
    participant T as Token Program
    U->>S: withdraw(shares, min_amount_out)
    S->>S: accumuler les intérêts
    S->>S: valeur des parts (arrondi vers le bas)
    alt liquidités insuffisantes
        S-->>U: erreur InsufficientLiquidity
    else liquidités suffisantes
        S->>S: brûler les parts, réduire cash
        S->>T: transfer_checked signé par la PDA du pool
        T-->>U: tokens reçus
        S-->>U: événement Withdrawn
    end
```

**Comment le lire.** Le bloc `alt` montre deux issues possibles.

Le pool signe lui-même le transfert grâce à sa PDA : aucune clé privée ne contrôle le coffre.

## Emprunt

```mermaid
sequenceDiagram
    actor U as Emprunteur
    participant S as Programme solend
    participant O as Comptes de prix
    participant T as Token Program
    U->>S: borrow(amount)
    S->>S: accumuler les intérêts du pool de dette
    S->>S: vérifier liquidités, borrow_cap, min_borrow
    S->>S: retenir min_borrow comme minimum accepté
    S->>O: lire prix collatéral et prix dette
    O-->>S: prix, confiance, date de publication
    S->>S: vérifier propriétaire, flux, fraîcheur, confiance
    S->>S: dette sous collatéral au LTV (prix prudents)
    S->>S: enregistrer la dette normalisée (arrondi vers le haut)
    S->>T: transfer_checked du coffre vers l'emprunteur
    T-->>U: tokens reçus
    S-->>U: événement Borrowed
```

**Comment le lire.** « Comptes de prix » ne répond pas comme un service : le programme lit ses données dans la même transaction.

Toutes les vérifications précèdent le transfert. Si une seule échoue, rien n'est modifié.

## Remboursement

```mermaid
sequenceDiagram
    actor P as Payeur
    participant S as Programme solend
    participant T as Token Program
    P->>S: repay(amount)
    S->>S: accumuler les intérêts
    S->>S: montant = min(amount, dette actuelle)
    S->>S: refuser un reste qui passe sous le minimum applicable
    S->>S: réduire la dette, augmenter cash
    S->>T: transfer_checked du payeur vers liquidity_vault
    T-->>S: ok
    S-->>P: événement Repaid
```

**Comment le lire.** « Payeur » est souvent l'emprunteur, mais n'importe qui peut rembourser pour lui.

Pas d'oracle, pas de pause : rembourser est toujours possible. Un `min_borrow` relevé après l'emprunt ne s'applique pas : la position garde le minimum accepté à son dernier emprunt.

## Liquidation

```mermaid
sequenceDiagram
    actor L as Liquidateur
    participant S as Programme solend
    participant O as Comptes de prix
    participant T as Token Program
    L->>S: liquidate(max_repay, min_collateral_out)
    S->>S: accumuler les intérêts de la dette
    S->>O: lire les deux prix
    O-->>S: prix vérifiés
    S->>S: calculer HF au prix central
    alt HF supérieur ou égal à 1
        S-->>L: erreur PositionHealthy
    else position liquidable
        S->>S: devis : remboursé, saisi, créance perdue
        S->>S: mettre à jour position et pools
        opt plus de collatéral et dette restante
            S->>S: effacer la créance, événement BadDebtRealized
        end
        S->>T: transfer_checked du liquidateur vers liquidity_vault
        S->>T: transfer_checked du collateral_vault vers le liquidateur
        S-->>L: événement Liquidated
    end
```

**Comment le lire.** Le bloc `opt` ne s'exécute que si sa condition est vraie.

Les deux transferts sont dans la même transaction : le liquidateur ne peut pas recevoir sans payer.

## Une action dans l'application

```mermaid
sequenceDiagram
    actor U as Utilisateur
    participant A as Application web
    participant W as Portefeuille
    participant N as Nœud RPC
    participant S as Programme solend
    U->>A: saisir un montant
    A->>A: contrôler le montant avec les règles du programme
    A->>N: simuler la transaction
    N->>S: exécution à blanc
    S-->>N: succès ou erreur nommée
    N-->>A: résultat et unités de calcul
    A-->>U: récapitulatif à relire
    U->>A: signer et envoyer
    A->>N: simuler à nouveau pour fixer la limite de calcul
    N->>S: exécution à blanc
    N-->>A: unités de calcul
    A->>W: demande de signature
    W-->>A: transaction signée
    A->>N: envoyer la transaction
    N->>S: exécution
    A-->>U: confirmation, explication de l'erreur ou signature à vérifier
```

**Comment le lire.** Trois passages par le programme : une répétition à blanc avant le récapitulatif, une seconde au moment d'envoyer, puis l'exécution après signature. Seule la dernière change des comptes.

Les contrôles de l'application évitent des signatures inutiles. Ils ne protègent rien : seul le programme fait autorité.

La limite d'unités de calcul est posée avec une marge, car les intérêts à calculer peuvent différer entre la répétition et l'exécution.

## Mise à jour des paramètres de risque

```mermaid
sequenceDiagram
    actor R as Responsable du risque
    participant O as Commandes opérateur
    participant E as Moteur Python
    participant S as Programme solend
    R->>O: export
    O->>S: lecture seule
    O-->>R: pool-config.json et positions.json
    R->>E: analyze puis apply
    E-->>R: rapport, proposition et configuration suivante
    R->>R: relire et décider
    R->>O: risk-update (répétition)
    O->>S: simulation
    O-->>R: liste des changements
    R->>O: risk-update --send et nom du réseau
    O->>S: update_risk_config(config) signé
    S->>S: vérifier le rôle
    S->>S: vérifier les bornes
    S->>S: vérifier pas de baisse du seuil et délai
    alt règle violée
        S-->>O: erreur nommée, aucun changement
    else conforme
        S->>S: enregistrer la configuration
        S-->>O: événement RiskConfigUpdated
    end
```

**Comment le lire.** Tout ce qui précède `update_risk_config` ne change rien sur la chaîne : lectures, fichiers et simulation. Le moteur Python ne signe rien.

La décision reste humaine, et le programme revérifie tout quoi qu'on lui envoie.
