# Comprendre SoLend avant le code

## Ordre de lecture

| N° | Fichier | Tu y apprends | Durée |
|----|---------|---------------|-------|
| 1 | Cette page | Le protocole en une page | 5 min |
| 2 | [01 : workflow complet](01-workflow-complet.md) | Toute la vie du protocole, avec des chiffres | 20 min |
| 3 | [02 : user stories](02-user-stories.md) | Qui veut quoi, et comment on sait que c'est réussi | 10 min |
| 4 | [03 : cas d'utilisation](03-use-cases.md) | Préconditions, déroulement, erreurs | 15 min |
| 5 | [05 : séquences](05-sequence-diagrams.md) | Qui appelle qui, dans quel ordre | 15 min |
| 6 | [06 : activités](06-activity-diagrams.md) | Chaque décision et chaque refus | 15 min |
| 7 | [08 : entités et relations](08-entity-relationship.md) | Les comptes on-chain et leurs liens | 10 min |
| 8 | [07 : flux de données](07-data-flow-diagrams.md) | La circulation de l'information | 5 min |
| 9 | [04 : classes](04-class-diagram.md) | Les structures Rust et Python | 10 min |

Les mots techniques sont dans le [glossaire](../docs/GLOSSAIRE.md), les choix expliqués dans les [décisions](../docs/adr/README.md).

## SoLend en une page

SoLend est un protocole de prêt et d'emprunt sur Solana, sur Devnet uniquement. C'est un projet éducatif non audité.

**Trois rôles principaux.**

* Le **prêteur** dépose un token dans un **pool** et reçoit des **parts**. Les intérêts payés par les emprunteurs augmentent la valeur de chaque part.
* L'**emprunteur** ouvre une **position** : il laisse un **collatéral** dans un pool et emprunte le token d'un autre pool. Il ne peut emprunter qu'une fraction de la valeur de sa garantie (le **LTV**).
* Le **liquidateur** surveille les positions. Si la garantie ne couvre plus assez la dette (**Health Factor** inférieur à 1), il rembourse une partie de la dette et reçoit de la garantie avec un **bonus**.

**Deux rôles de gestion.** L'**admin** crée les pools et règle les taux. Le **responsable du risque** ajuste les paramètres de sécurité dans des bornes que le programme impose.

**Les prix** viennent d'un **oracle**. Un prix trop vieux ou trop incertain bloque les actions risquées, jamais le remboursement.

**Le taux d'intérêt** dépend de la part des fonds déjà prêtée, l'**utilisation**. Il monte doucement, puis très vite après le **kink**, pour garder de quoi satisfaire les retraits.

**Le moteur de risque**, écrit en Python, analyse l'historique des prix hors chaîne et propose des paramètres. Une personne relit et signe.

```mermaid
flowchart LR
    L["Prêteur"] -->|dépose USDC| P["Pool USDC"]
    P -->|prête USDC| B["Emprunteur"]
    B -->|laisse SOL en garantie| C["Pool SOL, coffre de collatéral"]
    B -->|rembourse avec intérêts| P
    P -->|retrait avec intérêts| L
    Q["Liquidateur"] -->|rembourse une dette malsaine| P
    C -->|garantie avec bonus| Q
    O["Oracle de prix"] -.->|prix| C
```

**Comment le lire.** Les boîtes sont des acteurs ou des pools. Une flèche pleine est un mouvement de tokens, une flèche pointillée une information.

L'argent circule en boucle : le prêteur alimente le pool, l'emprunteur s'y sert contre garantie puis rend avec intérêts. Le liquidateur est le filet de sécurité qui empêche la dette de dépasser la garantie.
