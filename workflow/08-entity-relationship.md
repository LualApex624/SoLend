# Diagramme entité-association

Ce sont des **comptes Solana**, pas des tables SQL. Il n'y a ni base de données, ni jointure, ni contrainte automatique. « PK » désigne l'adresse du compte, « FK » un champ contenant l'adresse d'un autre compte. Les liens sont vérifiés par le programme à chaque instruction.

## Les comptes du protocole

```mermaid
erDiagram
    MARKET ||--o{ POOL : "regroupe"
    POOL ||--o{ LENDER_POSITION : "parts"
    POOL ||--o{ BORROW_POSITION : "collatéral"
    POOL ||--o{ BORROW_POSITION : "dette"
    MARKET {
        pubkey address PK "seeds market, creator, market_id"
        pubkey admin
        pubkey pending_admin
        pubkey risk_authority
        pubkey oracle_program
    }
    POOL {
        pubkey address PK "seeds pool, market, mint"
        pubkey market FK
        pubkey mint FK
        pubkey liquidity_vault FK
        pubkey collateral_vault FK
        pubkey price_account FK
        bytes32 price_feed_id
        u64 cash
        u128 total_scaled_debt
        u128 borrow_index
        u128 total_shares
        u64 total_collateral
        u8 decimals
        u8 paused
        u128 reserves_wad
        i64 last_accrual_ts
        i64 last_threshold_decrease_ts
    }
    LENDER_POSITION {
        pubkey address PK "seeds lender, pool, owner"
        pubkey pool FK
        pubkey owner
        u128 shares
    }
    BORROW_POSITION {
        pubkey address PK "seeds borrow, collateral_pool, debt_pool, owner"
        pubkey market FK
        pubkey owner
        pubkey collateral_pool FK
        pubkey debt_pool FK
        u64 collateral_amount
        u128 scaled_debt
        u64 agreed_min_borrow
    }
```

**Comment le lire.** `||--o{` se lit « un pour zéro ou plusieurs ». Un pool apparaît deux fois dans les liens avec `BORROW_POSITION` : une fois comme collatéral, une fois comme dette, et ce sont toujours deux pools différents.

Un utilisateur a au plus une `LENDER_POSITION` par pool et une `BORROW_POSITION` par paire ordonnée de pools, puisque l'adresse est calculée à partir de ces clés.

## Les comptes de tokens et de prix

```mermaid
erDiagram
    MINT ||--o{ POOL : "actif"
    POOL ||--|| LIQUIDITY_VAULT : "possède"
    POOL ||--|| COLLATERAL_VAULT : "possède"
    PRICE_ACCOUNT |o--o{ POOL : "prix fixé"
    LIQUIDITY_VAULT {
        pubkey address PK "seeds liquidity, pool"
        pubkey mint FK
        pubkey owner "PDA du pool"
        u64 amount
    }
    COLLATERAL_VAULT {
        pubkey address PK "seeds collateral, pool"
        pubkey mint FK
        pubkey owner "PDA du pool"
        u64 amount
    }
    MINT {
        pubkey address PK
        u8 decimals
        u64 supply
    }
    POOL {
        pubkey address PK
        pubkey mint FK
    }
    PRICE_ACCOUNT {
        pubkey address PK
        bytes32 feed_id
        i64 price
        u64 conf
        i32 exponent
        i64 publish_time
    }
```

**Comment le lire.** Les coffres sont des comptes de token ordinaires dont le propriétaire est la PDA du pool. Le lien avec `PRICE_ACCOUNT` est facultatif : un pool Pyth peut accepter tout compte de prix valide pour son flux.

Le montant réel d'un coffre peut dépasser la comptabilité du pool (un don). Le programme se fie à `cash` et `total_collateral`.
