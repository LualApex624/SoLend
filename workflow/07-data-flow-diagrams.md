# Diagrammes de flux de données

Rectangles : acteurs extérieurs. Formes arrondies : traitements. Cylindres : données conservées. Les flèches portent l'information.

## Niveau 0 : contexte

```mermaid
flowchart LR
    L["Prêteur"]
    B["Emprunteur"]
    Q["Liquidateur"]
    A["Admin et risque"]
    O["Éditeur de prix"]
    H["Historique de prix"]
    S(["SoLend"])
    L -->|dépôts et retraits| S
    S -->|parts, rendement| L
    B -->|collatéral, emprunts, remboursements| S
    S -->|santé de la position| B
    Q -->|liquidations| S
    S -->|positions liquidables| Q
    A -->|paramètres| S
    S -->|indicateurs et propositions| A
    O -->|prix signés| S
    H -->|séries de prix| S
```

**Comment le lire.** Tout SoLend tient dans une seule bulle. On ne voit que ce qui entre et sort.

Deux sources de données extérieures : les prix du moment pour agir, les prix passés pour analyser.

## Niveau 1 : à l'intérieur

```mermaid
flowchart TD
    U["Utilisateurs"] -->|instructions signées| APP(["P1 : Application web"])
    APP -->|transactions| PRG(["P2 : Programme solend"])
    ORA["Oracle"] -->|écrit| PX[("Comptes de prix")]
    PX -->|prix| PRG
    PRG <-->|état| ACC[("Comptes Market, Pool, positions")]
    PRG <-->|tokens| VLT[("Coffres SPL Token")]
    ACC -->|lecture RPC| APP
    PX -->|lecture RPC| APP
```

**Comment le lire.** C'est le circuit en direct. Le programme est le seul à écrire l'état et à déplacer les coffres.

L'application ne fait que lire et préparer des transactions que le portefeuille signe.

## Niveau 1 : le circuit du risque

```mermaid
flowchart TD
    HIST["Historique de prix"] --> ENG(["P3 : Moteur de risque Python"])
    SNAP[("Instantané des positions")] --> ENG
    ACC[("Comptes on-chain")] -->|export en lecture seule| SNAP
    ENG -->|rapport JSON| REP[("risk-report.json")]
    ENG -->|proposition JSON| PRO[("risk-proposal.json")]
    REP --> APP(["P1 : Application web"])
    PRO --> APP
    ACC -->|positions lues en direct| APP
    PRO --> CMD(["P5 : Commande apply"])
    CONF[("pool-config.json")] --> CMD
    ACC -->|export en lecture seule| CONF
    CMD -->|configuration suivante| REV(["P4 : Relecture et signature humaine"])
    REV -->|update_risk_config| PRG(["P2 : Programme solend"])
    PRG --> ACC
```

**Comment le lire.** Le circuit part des données, passe par le moteur et revient sur la chaîne seulement à travers une personne.

Le moteur Python n'a aucune clé et aucun accès en écriture.

L'application affiche le rapport et la proposition, et calcule elle-même l'exposition des positions ouvertes. Les deux exports « en lecture seule » ne sont pas encore écrits : des fichiers d'exemple les remplacent.
