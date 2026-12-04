# Exercice 14 : lire un montant sans flottant

Phase 8 bis. Difficulté : facile à moyenne. Durée : environ 30 minutes.

## Objectif

Transformer le texte tapé dans un champ en un nombre entier d'**unités de base**, au chiffre près, ou dire pourquoi le texte est refusé.

## Énoncé

Un token à 6 décimales compte en millionièmes : « 12.5 » vaut `12_500_000n` unités de base. Écris la fonction qui fait cette conversion.

Règles :

* les espaces et retours à la ligne **autour** du texte sont ignorés ;
* la forme acceptée : des chiffres de `0` à `9`, au plus un point, et au moins un chiffre. `.5` et `7.` sont valides ;
* le nombre de chiffres après le point ne dépasse pas `decimals`, même si les derniers sont des zéros ;
* le montant est strictement positif ;
* le montant tient dans un `u64` : `U64_MAX` est accepté, une unité de plus est refusée.

La fonction ne lève jamais d'exception pour un mauvais texte. Elle rend la **première** raison qui s'applique, dans cet ordre :

| Raison | Quand |
|--------|-------|
| `"empty"` | rien, ou seulement des blancs |
| `"format"` | autre chose que la forme acceptée (signe, virgule, exposant, hexadécimal, espace intérieur) |
| `"too-precise"` | trop de chiffres après le point |
| `"zero"` | le montant vaut zéro |
| `"too-large"` | le montant dépasse `U64_MAX` |

`decimals` est toujours un entier de 0 à 12 : tu n'as pas à le vérifier.

### Un exemple

| Texte | `decimals` | Résultat |
|-------|------------|----------|
| `"8.2"` | 6 | `{ ok: true, amount: 8_200_000n }` |
| `"8,2"` | 6 | `{ ok: false, reason: "format" }` |
| `"8.2000000"` | 6 | `{ ok: false, reason: "too-precise" }` |

Pourquoi éviter les flottants ? `Math.floor(Number("8.2") * 1_000_000)` donne `8199999` : une unité a disparu.

## La signature

Dans `parse-amount.ts` :

```ts
export function toBaseUnits(text: string, decimals: number): ParsedAmount {
  throw new Error("write your answer here");
}
```

Les types `ParsedAmount` et `Refusal`, ainsi que la constante `U64_MAX`, sont fournis dans le même fichier.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| les méthodes des chaînes, les expressions régulières | `Number()`, `parseFloat`, `parseInt`, le `+` devant une chaîne |
| `BigInt()` et les opérations sur les `bigint` | `Math` et tout calcul sur des `number` à partir du montant |
| | tout import depuis `app/`, toute bibliothèque |

## Lancer les tests

Depuis la racine du dépôt, avec Node 22.18 ou plus récent (il lit le TypeScript sans compilation ni installation) :

```bash
node --test exercises/ts14-parse-amount/parse-amount.test.ts
```

Au départ, les 14 tests échouent avec `write your answer here`. Modifie seulement `parse-amount.ts`. Node retire les types sans les vérifier : une erreur de type n'arrête pas les tests.

## Indices

<details>
<summary>Indice 1 : juger le texte avant de le convertir</summary>

Vérifie la forme du texte nettoyé avant tout appel à `BigInt`. Celui ci est trop accueillant : `BigInt("0x10")` vaut `16n`, `BigInt("-5")` vaut `-5n` et `BigInt("")` vaut `0n`.

</details>

<details>
<summary>Indice 2 : déplacer le point, sans multiplier</summary>

Sépare la partie avant le point et la partie après. Complète la seconde avec des zéros à droite jusqu'à `decimals` chiffres, puis colle les deux. Le texte obtenu s'écrit déjà en unités de base.

</details>

<details>
<summary>Indice 3 : les deux derniers refus</summary>

Zéro et dépassement se jugent sur le `bigint` obtenu, pas sur le texte. Pour la borne, la comparaison est **stricte** : `U64_MAX` lui même passe. Pour la forme, deux groupes de chiffres éventuellement vides autour d'un point facultatif conviennent, à condition de refuser le cas où les deux sont vides.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-8bis-web-app`) :

* `app/src/math/format.ts`, lignes 4 à 22 : la lecture d'un montant ;
* `app/tests/format.test.ts`, lignes 14 à 37 : les tests de l'application.

L'application rend une phrase destinée à l'utilisateur là où cet exercice rend un code de refus.
