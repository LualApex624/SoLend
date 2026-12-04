# ADR-0008 : rôles et bornes des paramètres

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Les paramètres de risque décident qui peut emprunter et qui peut être liquidé. Une erreur ou une clé volée peut ruiner les utilisateurs.

## Décision

| Action | `admin` | `risk_authority` | Tout le monde |
|--------|---------|------------------|---------------|
| Créer un pool, changer le modèle de taux | oui | non | non |
| Changer les paramètres de risque (dans les bornes) | oui | oui | non |
| Mettre en pause les nouveaux dépôts, collatéraux ou emprunts | oui | oui | non |
| Nommer le `risk_authority`, encaisser les réserves | oui | non | non |
| Transférer le rôle `admin` (proposition puis acceptation) | oui | non | non |
| Accumuler les intérêts, liquider | oui | oui | oui |

Bornes codées dans le programme, valables pour tous :

| Paramètre | Borne |
|-----------|-------|
| LTV | au plus 90 %, strictement inférieur au seuil de liquidation (ou les deux à zéro) |
| Seuil de liquidation | au plus 95 % |
| Bonus de liquidation | au plus 20 %, avec `seuil × (1 + bonus) < 100 %` |
| Baisse du seuil de liquidation | au plus 5 points à la fois, et 1 heure entre deux baisses |
| Facteur de réserve | au plus 50 % |
| Modèle de taux | kink entre 1 % et 99 %, base ≤ 100 %, slope1 ≤ 300 %, taux maximal ≤ 1 000 % |
| Âge maximal d'un prix | 30 à 300 secondes ([ADR-0011](0011-minimum-after-change-and-filter-floors.md)) |
| Intervalle de confiance maximal | 0,5 % à 5 % |

La pause ne bloque jamais le remboursement, les retraits ni la liquidation.

Le moteur Python produit un fichier de proposition. Une personne le relit, puis le signe avec la clé `risk_authority`. Le moteur ne détient aucune clé.

## En clair

Même avec la bonne clé, on ne peut pas passer certaines limites, et on ne peut pas faire tomber d'un coup le seuil qui protège les emprunteurs. La sortie reste toujours ouverte.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Un seul administrateur sans bornes | Très simple | Confiance totale dans une clé |
| DAO avec vote et délai | Décentralisé | Hors sujet pour un projet Devnet |
| File d'attente avec délai pour tout changement | Laisse le temps de réagir | Une instruction et un compte de plus par changement, la limite par pas couvre le risque principal |
| Mise à jour automatique par le moteur Python | Réactif | Un bug ou une donnée fausse agirait seul on-chain |

## Conséquences

* L'autorité de mise à jour du programme (`upgrade authority`) reste plus puissante que ces rôles. En production elle devrait être un multisig ou être révoquée.
