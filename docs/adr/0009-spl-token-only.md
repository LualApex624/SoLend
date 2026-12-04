# ADR-0009 : SPL Token classique uniquement

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Token-2022 ajoute des extensions qui changent le sens d'un transfert : frais prélevés, crochets exécutés, délégué permanent capable de vider un compte, intérêts affichés.

## Décision

Les pools n'acceptent que des mints du programme SPL Token classique. Les transferts utilisent `transfer_checked`. Les mints de plus de 12 décimales sont refusés.

## En clair

On ne prête que des tokens au comportement prévisible : quand on envoie 100, il arrive 100, et personne d'autre ne peut les reprendre dans le coffre.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Accepter Token-2022 avec liste blanche d'extensions | Couvre plus de tokens | Chaque extension demande son analyse et ses tests |
| Accepter tout Token-2022 | Aucun refus | Les frais de transfert faussent la comptabilité, le délégué permanent peut voler le coffre |

## Conséquences

* Les actifs émis uniquement en Token-2022 ne sont pas disponibles.
* Certains mints SPL classiques gardent une autorité de gel (USDC par exemple) : c'est un risque d'actif que l'administrateur accepte en créant le pool.
