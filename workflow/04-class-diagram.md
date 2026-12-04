# Diagrammes de classes

Les comptes Solana sont représentés comme des classes pour la lisibilité. Les méthodes indiquent la logique rattachée à chaque structure.

## Comptes on-chain

```mermaid
classDiagram
    class Market {
        +Pubkey creator
        +u16 market_id
        +Pubkey admin
        +Pubkey pending_admin
        +Pubkey risk_authority
        +Pubkey oracle_program
    }
    class Pool {
        +Pubkey market
        +Pubkey mint
        +Pubkey price_account
        +u8 decimals
        +u8 paused
        +u64 cash
        +u128 total_scaled_debt
        +u128 borrow_index
        +u128 reserves_wad
        +u128 total_shares
        +u64 total_collateral
        +i64 last_accrual_ts
        +i64 last_threshold_decrease_ts
        +Pubkey liquidity_vault
        +Pubkey collateral_vault
        +bytes32 price_feed_id
        +accrue(now)
        +total_borrows() u64
        +total_assets() u64
    }
    class RiskConfig {
        +u16 ltv_bps
        +u16 liquidation_threshold_bps
        +u16 liquidation_bonus_bps
        +u64 supply_cap
        +u64 collateral_cap
        +u64 borrow_cap
        +u64 min_borrow
        +u32 max_price_age_secs
        +u16 max_confidence_bps
        +validate()
    }
    class RateModel {
        +u32 base_rate_bps
        +u32 slope1_bps
        +u32 slope2_bps
        +u16 kink_bps
        +u16 reserve_factor_bps
        +validate()
        +borrow_rate(utilization) u128
    }
    class LenderPosition {
        +Pubkey pool
        +Pubkey owner
        +u128 shares
    }
    class BorrowPosition {
        +Pubkey market
        +Pubkey owner
        +Pubkey collateral_pool
        +Pubkey debt_pool
        +u64 collateral_amount
        +u128 scaled_debt
        +u64 agreed_min_borrow
    }
    Market "1" --> "0..*" Pool : regroupe
    Pool "1" *-- "1" RiskConfig
    Pool "1" *-- "1" RateModel
    Pool "1" <-- "0..*" LenderPosition : parts
    Pool "1" <-- "0..*" BorrowPosition : collatéral
    Pool "1" <-- "0..*" BorrowPosition : dette
```

**Comment le lire.** Chaque boîte est une structure avec ses champs puis ses fonctions. Le losange plein signifie « contenu dans le même compte ». Les chiffres près des liens sont les cardinalités.

Le `Pool` est le centre : il porte ses réglages et sa comptabilité. Les positions ne font que le désigner.

## Structures de calcul (`solend-math` et oracle)

```mermaid
classDiagram
    class Price {
        +u128 mid
        +u128 confidence
        +lower() u128
        +upper() u128
    }
    class Asset {
        +Price price
        +u8 decimals
    }
    class RateCurve {
        +u128 base
        +u128 slope1
        +u128 slope2
        +u128 kink
        +borrow_rate(utilization) u128
    }
    class Repayment {
        +u64 amount
        +u128 scaled_reduction
    }
    class Accrual {
        +u128 borrow_index
        +u128 reserves_wad
    }
    class LiquidationInput {
        +u64 debt
        +Asset debt_asset
        +u64 collateral
        +Asset collateral_asset
        +u16 threshold_bps
        +u16 bonus_bps
        +u64 min_borrow
        +u64 max_repay
    }
    class LiquidationQuote {
        +u64 repay
        +u64 seize
        +u64 bad_debt
    }
    LiquidationInput ..> LiquidationQuote : quote()
    Asset *-- Price
    Asset ..> LiquidationInput : prix et décimales
```

**Comment le lire.** Les flèches pointillées signifient « sert à produire ».

Ces structures ne connaissent aucun compte. On peut donc les tester avec de simples nombres.

## Moteur de risque (Python)

```mermaid
classDiagram
    class DataSource {
        +str kind
        +str description
    }
    class MarketData {
        +DataFrame closes
        +DataSource source
        +history(symbol) PriceHistory
        +latest_prices() dict
    }
    class PriceHistory {
        +str symbol
        +Series closes
        +log_returns() Series
    }
    class AssetMetrics {
        +str symbol
        +float annualized_volatility
        +float max_drawdown
        +float risk_score
        +str risk_grade
    }
    class PositionSnapshot {
        +str owner
        +str collateral_symbol
        +float collateral_amount
        +str debt_symbol
        +float debt_amount
        +float liquidation_threshold
        +float liquidation_bonus
        +values(prices) tuple
        +health_factor(prices) float
    }
    class StressScenario {
        +str name
        +dict shocks
        +apply(prices) dict
    }
    class StressResult {
        +str scenario
        +dict shocks
        +int liquidatable_positions
        +float debt_at_risk_usd
        +float bad_debt_usd
    }
    class ParameterProposal {
        +str symbol
        +int ltv_bps
        +int liquidation_threshold_bps
        +int liquidation_bonus_bps
        +str rationale
        +validate()
    }
    class ApplyResult {
        +dict config
        +bool complete
        +list changes
    }
    class RiskReport {
        +str generated_at
        +DataSource data_source
        +Window window
        +list assets
        +list symbols
        +list correlations
        +str driver
        +list stress_tests
        +to_json() str
    }
    MarketData *-- DataSource
    MarketData ..> PriceHistory
    PriceHistory ..> AssetMetrics : analyse
    PositionSnapshot ..> StressResult
    StressScenario ..> StressResult
    AssetMetrics ..> ParameterProposal
    ParameterProposal ..> ApplyResult : apply_proposal
    RiskReport o-- AssetMetrics
    RiskReport o-- StressResult
```

**Comment le lire.** Le losange vide signifie « rassemble ». Les flèches pointillées montrent la transformation des données.

Le moteur lit des prix et des positions, produit des mesures, puis un rapport et une proposition. Il ne signe rien.
