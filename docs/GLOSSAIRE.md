# Glossaire

Les noms entre accents graves sont ceux utilisés dans les diagrammes et dans le code.

## Protocole SoLend

| Terme | Définition |
|-------|------------|
| Marché (`Market`) | La configuration globale : administrateur, responsable du risque, programme d'oracle. Regroupe des pools. |
| Pool (`Pool`) | La réserve d'un seul token, avec ses coffres, ses paramètres et sa comptabilité. |
| Prêteur | Personne qui dépose un token dans un pool pour toucher des intérêts. |
| Position de prêteur (`LenderPosition`) | Les parts qu'un prêteur détient dans un pool. |
| Emprunteur | Personne qui laisse un collatéral et emprunte un autre token. |
| Position d'emprunt (`BorrowPosition`) | Un collatéral dans un pool et une dette dans un autre pool, pour un même propriétaire. |
| Liquidateur | Personne qui rembourse la dette d'une position malsaine contre du collatéral avec bonus. |
| Administrateur (`admin`) | Crée les pools et règle le modèle de taux. |
| Responsable du risque (`risk_authority`) | Applique les paramètres de risque dans les bornes. |

## Finance décentralisée

| Terme | Définition |
|-------|------------|
| Liquidités (`cash`) | Tokens présents dans le coffre de prêt, disponibles pour les retraits et les emprunts. |
| Emprunts totaux (`total_borrows`) | Ce que tous les emprunteurs doivent au pool, intérêts compris. |
| Actifs totaux (`total_assets`) | Ce qui appartient aux prêteurs : liquidités plus emprunts moins réserves. |
| Part (`shares`) | Fraction des actifs d'un pool détenue par un prêteur. |
| Réserves (`reserves`) | Portion des intérêts mise de côté pour le protocole. |
| Facteur de réserve (`reserve_factor`) | Pourcentage des intérêts qui va aux réserves. |
| Taux d'utilisation (`utilization`, U) | Part des fonds prêtée : `Borrows / (Cash + Borrows)`. |
| Kink | Niveau d'utilisation au-delà duquel le taux monte beaucoup plus vite. |
| `base_rate`, `slope1`, `slope2` | Taux plancher, pente avant le kink, pente après le kink. |
| APR | Taux annuel sans composition. Les taux de SoLend sont des APR. |
| Index d'emprunt (`borrow_index`) | Compteur qui mesure la croissance d'une dette depuis la création du pool. |
| Dette normalisée (`scaled_debt`) | Dette divisée par l'index au moment de l'emprunt. |
| Collatéral | Actif laissé en garantie. |
| LTV (`ltv`) | Part maximale de la valeur du collatéral que l'on peut emprunter. |
| Seuil de liquidation (`liquidation_threshold`) | Part de la valeur du collatéral comptée dans le Health Factor. |
| Health Factor (HF) | `valeur collatéral × seuil / valeur dette`. En dessous de 1, la position est liquidable. |
| Liquidation | Remboursement forcé d'une dette contre du collatéral. |
| Bonus de liquidation (`liquidation_bonus`) | Collatéral supplémentaire accordé au liquidateur. |
| Close factor | Fraction maximale de la dette remboursable en une liquidation. |
| Créance irrécouvrable (`bad debt`) | Dette restante quand il n'y a plus de collatéral. |
| `supply_cap`, `collateral_cap`, `borrow_cap` | Limites de dépôt prêté, de collatéral et d'emprunt d'un pool. |
| `min_borrow` | Plus petite dette autorisée, pour éviter les positions que personne ne voudrait liquider. |
| Minimum accepté (`agreed_min_borrow`) | `min_borrow` en vigueur au dernier emprunt d'une position. Le pool peut ensuite l'assouplir, pas le durcir. |
| Minimum applicable | Le plus petit du minimum accepté et du `min_borrow` actuel. Il vaut zéro pour une dette déjà dessous. |
| Miette de collatéral | Reste de collatéral trop petit pour qu'un liquidateur vienne le chercher, qui retarderait la constatation d'une perte. |
| Oracle | Source on-chain du prix d'un actif. |
| Intervalle de confiance (`confidence`) | Incertitude autour d'un prix publié. |
| Prix périmé | Prix trop ancien pour être utilisé. |
| Attaque par inflation | Manipulation du prix d'une part pour voler le dépôt suivant. |
| bps | Point de base : 1 bps = 0,01 %. |

## Solana et Anchor

| Terme | Définition |
|-------|------------|
| Compte | Zone de stockage on-chain avec une adresse, un propriétaire, un solde en lamports et des données. |
| Lamport | Plus petite unité de SOL : 1 SOL = 10^9 lamports. |
| Programme | Code déployé on-chain. Il ne garde pas d'état en lui, il lit et écrit des comptes. |
| Instruction | Un appel à un programme, avec la liste des comptes utilisés et des arguments. |
| Transaction | Une ou plusieurs instructions signées, exécutées en tout ou rien. |
| Signataire | Compte dont la clé privée a signé la transaction. |
| Propriétaire (owner) | Le programme seul autorisé à modifier les données d'un compte. |
| PDA | Adresse dérivée d'un programme et de graines (seeds), sans clé privée. Le programme peut signer pour elle. |
| Bump | Octet qui complète les graines pour obtenir une PDA valide. |
| CPI | Appel d'un programme par un autre programme. |
| Rent | Dépôt en lamports qui rend un compte permanent, rendu à la fermeture. |
| SPL Token | Programme standard des tokens sur Solana. |
| Mint | Compte qui définit un token : décimales, offre, autorités. |
| Compte de token | Compte qui contient le solde d'un propriétaire pour un mint. |
| ATA | Compte de token à adresse prévisible pour un couple propriétaire et mint. |
| Anchor | Cadriciel Rust qui génère les vérifications de comptes et l'interface (IDL). |
| IDL | Description du programme utilisée pour générer les clients. |
| LiteSVM | Machine Solana légère pour tester les programmes sans réseau. |
| Devnet, localnet | Réseau de test public, réseau de test sur ta machine. |
| Compute units | Budget de calcul d'une transaction. |

## Rust

| Terme | Définition |
|-------|------------|
| `u64`, `u128` | Entiers non signés sur 64 et 128 bits. |
| `checked_add`, `checked_mul` | Opérations qui renvoient `None` en cas de dépassement au lieu de boucler. |
| `Result<T>` | Valeur de réussite ou erreur nommée. L'opérateur `?` propage l'erreur. |
| `Option<T>` | Présence (`Some`) ou absence (`None`) d'une valeur. |
| Trait | Ensemble de méthodes qu'un type s'engage à fournir. |
| Ownership, emprunt (`&`, `&mut`) | Règles de Rust sur qui possède et qui peut modifier une donnée. |
| `todo!()` | Macro qui compile mais panique à l'exécution : utilisée dans les exercices. |
| Crate | Unité de compilation Rust : bibliothèque ou programme. |

## Moteur de risque

| Terme | Définition |
|-------|------------|
| Rendement logarithmique | `ln(prix du jour / prix de la veille)`. |
| Volatilité historique | Écart type des rendements, annualisé. |
| Maximum drawdown | Plus forte chute depuis un sommet sur la période. |
| Corrélation | Tendance de deux actifs à bouger ensemble, entre −1 et 1. |
| Stress test | Simulation d'un choc de prix sur les positions. |
| Exposition aux liquidations | Valeur de dette qui deviendrait liquidable après un choc. |
| Proposition de paramètres | Fichier produit par le moteur, relu puis signé par une personne. |
| Bêta | Mouvement moyen d'un actif quand l'actif de référence bouge de 1. |
| Quantile à 99 % | Valeur que seulement 1 % des observations dépassent. |
| Horizon | Durée supposée nécessaire pour liquider, ici 3 jours. |
| Données synthétiques | Prix inventés par un générateur à graine fixe : ils ne décrivent aucun marché. |
