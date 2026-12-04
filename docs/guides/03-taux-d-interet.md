# Guide de la phase 3 : les taux d'intérêt

Temps de lecture : 10 à 15 minutes. Trois exercices : [02, utilisation](../../exercises/ex02-utilization/README.md), [03, taux à kink](../../exercises/ex03-borrow-rate/README.md) et [04, index d'intérêts](../../exercises/ex04-interest-index/README.md).

Sources : le code au tag Git `phase-3-interest`, le [rapport de phase](../reports/03-rapport.md) et les décisions [ADR 0004](../adr/0004-fixed-point-and-rounding.md), [ADR 0005](../adr/0005-interest-index.md) et [ADR 0006](../adr/0006-reserves-and-utilization.md). Les numéros de ligne valent pour ce tag : `git show phase-3-interest:crates/solend-math/src/rate.rs` affiche par exemple un fichier tel qu'il était.

## 1. But de la phase et place dans le protocole

La phase 3 répond à une question : **combien coûte un emprunt, et comment la dette grandit-elle avec le temps ?**

Elle livre la bibliothèque `crates/solend-math` : de la finance pure, sans aucun compte Solana. Elle reçoit des nombres et rend des nombres ou une erreur. On peut donc la tester très vite et la relire à part.

| Module | Rôle |
|--------|------|
| `fixed` | Multiplier puis diviser sur 256 bits, avec un arrondi choisi |
| `rate` | Utilisation, taux d'emprunt, taux prêteur |
| `interest` | Faire avancer l'index et les réserves |
| `debt` | Dette normalisée, dette actuelle, remboursement |

```mermaid
flowchart LR
    P["Pool : liquidités et emprunts"] --> U["rate::utilization"]
    U --> R["RateCurve::borrow_rate"]
    R --> A["interest::accrue"]
    A --> I["borrow_index"]
    A --> RES["reserves_wad"]
    I --> D["debt : montant dû et remboursement"]
    U --> S["rate::supply_rate"]
    R --> S
    F["fixed::mul_div"] -.-> U
    F -.-> R
    F -.-> A
    F -.-> D
```

À ce tag, ces fonctions ne sont reliées à aucun compte. Le rapport l'annonce pour la phase 4.

## 2. Les concepts

### Les nombres on-chain

Les nombres à virgule flottante ne sont pas exacts, ils sont interdits pour les montants (ADR 0004). SoLend n'utilise que des entiers :

* **WAD** : l'échelle `10^18`. La valeur 1,0 s'écrit `1_000_000_000_000_000_000`, et 10 % s'écrit `10^17` ;
* **bps** (point de base) : 0,01 %. Les réglages sont saisis en bps, puis convertis en WAD ;
* **unité de base** : la plus petite fraction d'un token. 1 USDC vaut 1 000 000 unités ;
* **arrondi** : une division entière laisse un reste. Il va toujours du côté qui protège le pool.

Côté Solana, deux contraintes expliquent la conception. Un programme dispose d'un budget de calcul limité (**compute units**) et ne peut agir que sur les comptes qu'on lui passe : il ne peut pas parcourir tous les emprunteurs chaque seconde. Il tient donc un seul compteur par pool. Et un dépassement de capacité doit devenir une erreur, jamais un nombre faux.

### La finance

* **Utilisation** : `U = emprunts / (liquidités + emprunts)`. Les réserves restent comptées dans les liquidités (ADR 0006).
* **Kink** : le coude de la courbe. Avant lui, le taux monte doucement (`slope1`), après lui très vite (`slope2`), pour inciter à rembourser et à déposer.
* **APR** : un taux annuel sans composition. Les taux de SoLend sont des APR.
* **Facteur de réserve** : la part des intérêts gardée pour le protocole.
* **Taux prêteur** : `taux d'emprunt × U × (1 − facteur de réserve)`.
* **Index d'emprunt** : un compteur qui vaut 1,0 au départ et grandit avec les intérêts.
* **Dette normalisée** (`scaled_debt`) : la dette divisée par l'index du moment. La dette actuelle se retrouve en remultipliant par l'index courant.

### Un exemple chiffré

Réglages : base 2 %, `slope1` 10 %, `slope2` 100 %, kink 80 %, facteur de réserve 10 %.

| U | Taux d'emprunt | Taux prêteur |
|---|----------------|--------------|
| 0 % | 2 % | 0 % |
| 40 % | 6 % | 2,16 % |
| 80 % | 10 % | 7,2 % |
| 90 % | 20 % | 16,2 % |
| 100 % | 30 % | 27 % |

De 40 % à 80 % d'utilisation, le taux gagne 4 points. De 80 % à 90 %, il en gagne 10.

Bob emprunte 8 000 USDC, il reste 2 000 USDC dans le pool. 180 jours passent :

```
U              = 8 000 / 10 000                  = 80 %
taux           = 2 % + 80 % × 10 %               = 10 %
croissance     = 10 % × 180 / 365                = 4,931507 %
index          = 1,0 → 1,049315068493150685
dette de Bob   = 8 000 × 1,049315068493150685    = 8 394,520548 USDC
réserves       = 10 % × 394,520548               = 39,452055 USDC
nouvel U       = 8 394,520548 / 10 394,520548    = 80,76 %
nouveau taux   = 10 % + 0,76 % × 100 %           = 10,76 %
```

Bob rembourse ensuite 2 000 USDC : sa dette tombe à 6 394,520548 USDC, l'utilisation à 61,52 % et le taux à environ 8,15 %.

## 3. Lecture commentée des passages clés

Les passages 2, 3 et 4 portent sur les fonctions des exercices. Pour les réécrire sans modèle, fais les exercices 02 à 04 avant d'ouvrir le code de ces passages.

### Passage 1 : multiplier puis diviser sans déborder

Fichier `crates/solend-math/src/fixed.rs`, lignes 19 à 33.

```rust
pub fn mul_div(a: u128, b: u128, denominator: u128, rounding: Rounding) -> Result<u128> {
```

C'est la brique de toute la bibliothèque. Pourquoi 256 bits ? Prends le calcul des 180 jours : l'index vaut `10^18` et le produit du taux par la durée vaut `10^17 × 15 552 000`. Leur produit approche `1,6 × 10^42`, alors qu'un `u128` s'arrête vers `3,4 × 10^38`. Le résultat final, lui, tient largement.

* Lignes 21 à 23 : un dénominateur nul rend `DivisionByZero` au lieu de paniquer.
* Lignes 24 et 25 : le produit est fait en `U256` (déclaré lignes 5 à 11), puis `div_mod` rend le quotient et le reste.
* Lignes 26 à 28 : on ajoute 1 seulement si l'arrondi est vers le haut **et** qu'il reste quelque chose.
* Lignes 29 à 32 : un quotient trop grand rend `Overflow`. Il n'est jamais tronqué.

L'arrondi est un paramètre obligatoire : on ne peut pas appeler la fonction sans avoir réfléchi au sens. Juste en dessous (lignes 35 à 39), `bps_to_wad` convertit les réglages : 1 bps vaut `10^14` en WAD.

### Passage 2 : utilisation et taux prêteur

Fichier `crates/solend-math/src/rate.rs`, lignes 39 à 53.

* Lignes 41 à 43 : un pool sans dette a une utilisation nulle. Sans ce test, un pool vide provoquerait une division par zéro.
* Ligne 44 : les deux `u64` sont élargis en `u128` avant l'addition.
* Ligne 45 : arrondi **vers le haut**. Avec 1 de liquidité et 2 d'emprunt, le résultat finit par `667`, pas par `666`.
* Lignes 49 à 53 : le taux prêteur multiplie le taux d'emprunt par l'utilisation, puis retire la part des réserves. Les deux arrondis vont **vers le bas** : on n'affiche jamais un rendement supérieur à la réalité.

Les sens opposés sont volontaires : le coût pour l'emprunteur est arrondi vers le haut, la promesse faite au prêteur vers le bas.

### Passage 3 : la courbe à kink

Même fichier, lignes 8 à 37.

La structure `RateCurve` (lignes 9 à 15) contient quatre valeurs en WAD. `from_bps` (lignes 18 à 25) fait la conversion une seule fois, à l'entrée.

La fonction `borrow_rate` (lignes 28 à 36) évite tout `if` en découpant l'utilisation en deux morceaux :

| Ligne | Morceau | Si U = 90 % et kink = 80 % |
|-------|---------|----------------------------|
| 29 | la partie sous le kink (au plus le kink) multipliée par `slope1` | 80 % × 10 % = 8 % |
| 30 et 31 | l'excédent, nul sous le kink, multiplié par `slope2` | 10 % × 100 % = 10 % |
| 32 à 35 | base plus les deux morceaux, additions vérifiées | 2 % + 8 % + 10 % = 20 % |

Au kink exactement, l'excédent est nul et la courbe est **continue** : aucun saut de taux pour un emprunt d'une unité de plus. La soustraction saturante de la ligne 30 s'arrête à zéro au lieu de déborder.

### Passage 4 : faire avancer l'index

Fichier `crates/solend-math/src/interest.rs`, lignes 15 à 48.

La fonction reçoit l'index, la dette normalisée totale, les réserves, le taux annuel, le facteur de réserve et le temps écoulé. Elle rend un `Accrual` (lignes 9 à 13) sans rien modifier elle-même.

1. Lignes 24 à 26 : le produit du taux par la durée, avec `checked_mul`.
2. Lignes 27 à 32 : la croissance de l'index. Une seule division, par `WAD × SECONDS_PER_YEAR`, arrondie vers le haut. Aucune précision n'est perdue en route.
3. Ligne 33 : l'intérêt total vaut la dette normalisée multipliée par cette croissance. Il garde 18 décimales de plus que l'unité de base.
4. Lignes 34 à 39 : la part des réserves, arrondie vers le haut.
5. Lignes 40 à 47 : deux additions vérifiées.

Un seul index sert à tous les emprunteurs : le coût de cette mise à jour est le même avec 1 ou 100 000 positions.

**Simple puis composé.** Chaque appel part de l'index précédent (ADR 0005). À 20 % par an, un seul appel après un an donne 1,20. Deux appels à six mois d'intervalle donnent `1,10 × 1,10 = 1,21`. Des appels très fréquents tendent vers environ 1,221.

### Passage 5 : la dette normalisée et le remboursement

Fichier `crates/solend-math/src/debt.rs`, lignes 17 à 42.

* Lignes 18 à 20, `scaled_debt` : à l'emprunt, le montant est multiplié par `10^36` puis divisé par l'index en WAD, arrondi vers le haut. Il garde ainsi 18 décimales de plus que l'unité de base. Attention : l'ADR 0005 écrit `10^18` dans cette formule, ce qui ne donne pas ces décimales. Le code et ses tests utilisent bien `10^36`.
* Lignes 23 à 26, `debt_amount` : l'opération inverse, arrondie vers le haut, puis ramenée en `u64` avec une erreur si le montant n'y tient pas.
* Lignes 29 à 42, `repayment` : si l'offre couvre la dette (ligne 31), on ne prend que le montant dû et toute la dette normalisée disparaît. Sinon, la réduction est arrondie **vers le bas** (ligne 37).

Effet visible des arrondis : emprunter 100 unités à l'index `1,049315…` enregistre une dette de **101** unités. L'emprunteur peut perdre une unité de base, le pool jamais.

## 4. Erreurs et failles à éviter

| Erreur ou faille | Conséquence | Test qui la détecte (fichier de `crates/solend-math/tests`) |
|------------------|-------------|-------------------|
| Produit intermédiaire limité à 128 bits | Calculs normaux refusés | `the_intermediate_product_may_exceed_128_bits` (`fixed.rs`) |
| Tronquer un résultat trop grand | Montant faux accepté | `a_result_above_128_bits_is_an_error` (`fixed.rs`) |
| Ne pas traiter un dénominateur nul | Arrêt brutal ou valeur inventée | `dividing_by_zero_is_an_error` (`fixed.rs`) |
| Ajouter 1 même quand la division tombe juste | Montants gonflés | `exact_divisions_ignore_the_direction` (`fixed.rs`) |
| Diviser par zéro sur un pool vide | Pool inutilisable | `utilization_of_an_empty_pool_is_zero` (`rate.rs`) |
| Arrondir l'utilisation vers le bas | Taux sous évalué | `utilization_rounds_up` (`rate.rs`) |
| Appliquer `slope1` au delà du kink | Taux faux en forte utilisation | `borrow_rate_above_the_kink_follows_slope_two` (`rate.rs`) |
| Appliquer `slope2` à toute l'utilisation dès le kink | Saut de taux au kink | `borrow_rate_at_the_kink_is_continuous` (`rate.rs`) |
| Oublier le facteur de réserve | Rendement prêteur surestimé | `supply_rate_shares_borrow_interest_after_reserves` (`rate.rs`) |
| Arrondir la croissance de l'index vers le bas | Intérêts gratuits sur de courtes durées | `one_second_of_interest_still_moves_the_index_up` (`interest.rs`) |
| Laisser l'index boucler après un dépassement | Dettes effacées | `index_overflow_is_an_error` (`interest.rs`) |
| Arrondir la dette enregistrée vers le bas | Emprunt sous évalué | `recorded_debt_is_never_below_the_borrowed_amount` (`interest.rs`) |
| Prélever tout ce qui est offert au remboursement | L'emprunteur paie trop | `overpaying_only_takes_the_debt_and_clears_it` (`interest.rs`) |

**Trous connus dans les tests.** Chacune des erreurs suivantes, introduite seule dans une copie du code, laisse les 23 tests réussir. Il faut donc les surveiller à la relecture :

* arrondir vers le bas le taux d'emprunt, l'intérêt total ou la part des réserves ;
* arrondir le taux prêteur vers le haut ;
* arrondir vers le haut la réduction de dette d'un remboursement partiel ;
* calculer la croissance sur 1,0 au lieu de l'index courant, donc ne plus composer. Le test `splitting_a_period_never_lowers_the_index` continue de passer, car les arrondis vers le haut suffisent à dépasser 1,20. L'exercice 04, lui, vérifie la composition avec des valeurs exactes.

**Contrôles qui ne sont pas ici.** La bibliothèque n'interdit ni un facteur de réserve supérieur à 100 %, ni un kink supérieur à 100 %. La validation des réglages devra être faite par le programme.

## 5. À retenir

1. Tout est entier : montants en `u64`, taux et index en WAD, produits intermédiaires sur 256 bits.
2. Le taux d'emprunt monte doucement jusqu'au kink, puis très vite, sans saut.
3. Un seul index par pool fait grandir toutes les dettes, simple entre deux mises à jour et composé ensuite.
4. Chaque arrondi a un sens choisi, qui protège le pool et ne surestime pas le rendement du prêteur.
5. Un test qui passe ne prouve que ce qu'il mesure : plusieurs arrondis et la composition restent mal couverts.

## 6. Questions d'auto évaluation

1. Avec les réglages de l'exemple, quel est le taux d'emprunt à 95 % d'utilisation ? Et le taux prêteur ?
2. Pourquoi `mul_div` calcule-t-elle sur 256 bits alors que son résultat tient dans un `u128` ?
3. Tu empruntes 500 USDC quand l'index vaut 1,10. Combien dois-tu quand il vaut 1,21 (arrondis mis à part) ?
4. À 20 % par an, pourquoi deux mises à jour à six mois d'intervalle donnent-elles plus qu'une seule après un an ?
5. Quelqu'un offre 10 000 USDC pour une dette de 6 394,520548 USDC. Que prend le protocole, et que reste-t-il de la dette ?

## Réponses

1. `2 % + 80 % × 10 % + 15 % × 100 % = 25 %`. Taux prêteur : `25 % × 95 % × 90 % = 21,375 %`.
2. Le produit `a × b` est calculé avant la division et peut dépasser la limite d'un `u128`, même quand le quotient final est petit.
3. `500 × 1,21 / 1,10 = 550` USDC.
4. La seconde mise à jour part d'un index de 1,10 : les intérêts du premier semestre produisent eux mêmes des intérêts. On obtient 1,21 au lieu de 1,20.
5. Il prend seulement 6 394,520548 USDC et toute la dette normalisée est effacée : il ne reste rien.
