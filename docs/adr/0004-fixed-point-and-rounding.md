# ADR-0004 : virgule fixe et arrondis

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Les nombres à virgule flottante ne sont pas exacts et sont interdits pour les montants on-chain. Les taux et les index ont pourtant besoin de décimales.

## Décision

* Échelle `WAD = 10^18` stockée dans des `u128`. `1,0` s'écrit `1_000_000_000_000_000_000`.
* Montants de tokens en `u64`, dans l'unité de base du mint.
* Pourcentages de configuration en points de base (`bps`, 10 000 = 100 %).
* Les produits passent par un intermédiaire sur 256 bits (`U256`) avant la division, avec une fonction `mul_div` qui impose de choisir `floor` ou `ceil`.
* Toute opération est vérifiée : un dépassement renvoie une erreur nommée.

| Calcul | Arrondi | Qui est protégé |
|--------|---------|-----------------|
| Parts reçues au dépôt | vers le bas | le pool |
| Montant rendu au retrait | vers le bas | le pool |
| Parts brûlées pour un montant demandé | vers le haut | le pool |
| Dette enregistrée à l'emprunt | vers le haut | le pool |
| Dette réduite au remboursement | vers le bas | le pool |
| Montant dû affiché ou exigé | vers le haut | le pool |
| Valeur du collatéral | vers le bas | le pool |
| Valeur de la dette | vers le haut | le pool |
| Index d'emprunt et réserves | vers le haut | le pool |
| Utilisation et taux d'emprunt | vers le haut | le pool |
| Taux prêteur affiché | vers le bas | le pool |
| Collatéral saisi par le liquidateur | vers le bas | l'emprunteur |
| Montant payé par le liquidateur | vers le haut | le pool |

## En clair

On travaille avec des entiers en comptant tout en milliardièmes de milliardièmes. Quand une division ne tombe pas juste, le reste va toujours du côté qui empêche de créer de l'argent à partir de rien.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Bibliothèque décimale (`rust_decimal`) | API confortable | Plus lourde en calcul et arrondis moins explicites |
| Échelle 10^9 en `u64` | Plus légère | Précision insuffisante pour des intérêts par seconde |
| Échelle 10^27 (RAY d'Aave) | Très précise | Dépasse vite les `u128` pour un gain invisible |

## Conséquences

* Chaque formule écrit son sens d'arrondi, ce qui se teste.
* Les mints de plus de 12 décimales sont refusés pour garder de la marge.
* Des allers et retours répétés peuvent coûter quelques unités de base à l'utilisateur, jamais au pool.
