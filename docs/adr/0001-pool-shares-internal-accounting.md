# ADR-0001 : parts de pool en comptabilité interne

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Un prêteur dépose des tokens et doit pouvoir récupérer sa mise plus sa part des intérêts. Il faut mesurer cette part. Un pool vide ou presque vide est aussi la cible de l'attaque par inflation : manipuler le prix d'une part pour que le déposant suivant reçoive zéro part.

## Décision

Les parts sont un nombre stocké dans un compte `LenderPosition` (une PDA par couple pool et prêteur). Il n'y a pas de token de part. Le pool suit lui-même ses liquidités dans un champ `cash` et ajoute des parts virtuelles dans la conversion :

```
shares = floor(amount × (total_shares + 1_000_000) / (total_assets + 1))
assets = floor(shares × (total_assets + 1) / (total_shares + 1_000_000))
total_assets = cash + total_borrows − reserves
```

Le déposant fournit en plus un minimum de parts attendu (`min_shares_out`), et un dépôt qui donnerait zéro part est refusé.

## En clair

Une part est une fraction du pool. Si le pool vaut plus, chaque part vaut plus. Envoyer des tokens directement dans le coffre ne change rien, car le programme ne lit pas le solde du coffre pour fixer le prix. Les parts virtuelles rendent les manipulations d'arrondi non rentables.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Token SPL de part (comme les cTokens) | Transférable, utilisable par d'autres protocoles | Un mint de plus par pool, des comptes et des vérifications en plus, aucune utilité pour ce projet |
| Verrouiller des parts mortes au premier dépôt | Protection connue | Prélève de l'argent au premier déposant et ne protège pas contre une lecture du solde du coffre |
| Lire le solde du coffre | Moins de champs | Ouvre la porte aux dons qui faussent le prix des parts |

## Conséquences

* Plus simple à lire et à tester.
* Les parts ne sont ni transférables ni composables. Passer à un token de part demanderait une migration.
* Les parts virtuelles captent une fraction infime des intérêts, négligeable dès que le pool dépasse la poussière.
