# Guide de la phase 1 bis : le dossier `workflow/`

Temps de lecture : 10 à 15 minutes. Aucun code à écrire, aucun exercice.

Sources : les fichiers de [`workflow/`](../../workflow/README.md) et le [rapport de phase](../reports/01b-rapport.md).

## 1. But de la phase et place dans le protocole

La phase 0 a fixé les règles, la phase 1 les plans. La phase 1 bis **raconte la vie du protocole avant qu'il existe** : qui fait quoi, dans quel ordre, avec quels chiffres et quels refus.

Elle livre neuf fichiers : un résumé, un parcours chiffré, 19 user stories, 11 cas d'utilisation, et des diagrammes de classes, de séquence, d'activité, de flux de données et d'entités.

```mermaid
flowchart LR
    A["Phase 0 : règles"] --> B["Phase 1 : plans"]
    B --> C["Phase 1 bis : parcours et chiffres attendus"]
    C --> D["Phases 2 à 7 : le programme doit s'y conformer"]
    C --> E["Phases 8 et 8 bis : moteur de risque et interface"]
```

Voici la boucle de l'argent que tous ces documents décrivent.

```mermaid
flowchart LR
    L["Prêteur"] -->|"dépose des USDC"| P["Pool USDC"]
    P -->|"prête"| B["Emprunteur"]
    B -->|"laisse des SOL en garantie"| C["Pool SOL, coffre de collatéral"]
    B -->|"rembourse avec intérêts"| P
    P -->|"retrait avec intérêts"| L
    Q["Liquidateur"] -->|"rembourse une dette malsaine"| P
    C -->|"garantie avec bonus"| Q
    O["Oracle de prix"] -.->|"prix"| C
```

### Comment lire les différents documents

| Document | Question à laquelle il répond |
|----------|-------------------------------|
| Parcours chiffré (`01`) | Que se passe-t-il, avec quels montants ? |
| User stories (`02`) | Qui veut quoi ? Format *Given* (situation), *When* (action), *Then* (résultat attendu) |
| Cas d'utilisation (`03`) | Quelles préconditions et quelles erreurs ? |
| Classes (`04`) | Quelles structures de données et de calcul ? |
| Séquences (`05`) | Qui appelle qui, dans quel ordre ? |
| Activités (`06`) | Chaque décision et chaque refus |
| Flux de données (`07`) | Comment circule l'information ? |
| Entités et relations (`08`) | Quels comptes on-chain et quels liens ? Ce ne sont pas des tables SQL |

## 2. Les concepts, avec le scénario chiffré

### Les personnages

Diana est `admin` et `risk_authority`. Alice prête des USDC. Bob emprunte des USDC contre des SOL. Carol liquide. Les « SOL » et « USDC » sont des tokens de test SPL.

### Les notions

* **Capacité d'emprunt** : valeur prudente de la garantie multipliée par le **LTV** (70 % ici).
* **Health Factor** : valeur de la garantie au prix central, multipliée par le seuil de liquidation (80 % ici), divisée par la valeur de la dette.
* **Kink** (80 % ici) : l'utilisation au-delà de laquelle le taux monte beaucoup plus vite.
* **Créance irrécouvrable** : la dette qui reste quand la garantie est épuisée.
* **Atomicité** (Solana) : une transaction s'exécute en tout ou rien. Si un contrôle échoue, rien n'est modifié.
* **PDA du pool** : elle signe les transferts sortant des coffres, sans clé privée.

### La vie du protocole en un tableau

Montants en USDC, sauf mention.

| Moment | Action | Liquidités | Dette de Bob | À remarquer |
|--------|--------|------------|--------------|-------------|
| Départ | Alice appelle `deposit` (10 000) | 10 000 | 0 | Taux d'emprunt 2 % |
| Départ | Bob appelle `deposit_collateral` (100 SOL), puis `borrow` (8 000) | 2 000 | 8 000 | Utilisation 80 %, taux 10 % |
| Jour 180 | Intérêts accumulés | 2 000 | 8 394,520548 | Utilisation 80,76 %, taux 10,76 % |
| Jour 180 | Bob appelle `repay` (2 000) | 4 000 | 6 394,520548 | Utilisation 61,52 % |
| Jour 180 | Alice appelle `withdraw` (pour 1 000) | 3 000 | 6 394,520548 | Utilisation 68,07 % |
| Jour 210 | SOL tombe à 78 $, Carol appelle `liquidate` | 6 220,403137 | 3 220,403137 | HF de 0,9688 à environ 1,098 |
| Jour 210 | Diana signe `update_risk_config` | 6 220,403137 | 3 220,403137 | HF à environ 1,056 |
| Jour 240 | Bob rembourse tout, retire sa garantie, ferme la position | 9 455,129090 | 0 | Il paie 3 234,725953 |
| Fin | `collect_reserves`, puis retrait final d'Alice | quasi 0 | 0 | Réserves 45,512908, Alice reçoit 9 409,616180 |

Les liquidités du jour 240 viennent de `6 220,403137 + 3 234,725953 = 9 455,129090`.

**Le bilan d'Alice** : elle a reçu `1 000 + 9 409,616180 = 10 409,616180` USDC pour 10 000 déposés, soit un gain de 409,616180 USDC.

**Le taux au-delà du kink**, au jour 180 : `2 % + 80 % × 10 % + (80,76 % − 80 %) × 100 %`, soit environ 10,76 %. Le réglage `slope2` de 100 % ne s'applique qu'à la partie au-dessus de 80 %.

## 3. Lecture commentée des passages clés

### Passage 1 : pourquoi Bob peut emprunter 8 000

Fichier `workflow/01-workflow-complet.md`, lignes 74 à 84.

Les prix publiés sont SOL = 150,00 ± 0,15 $ et USDC = 1,000 ± 0,001 $. Le protocole retient le cas le moins favorable :

```
valeur collatéral = 100 × (150,00 − 0,15) = 14 985,00 $        (ligne 79)
dette maximale    = 14 985,00 × 70 %      = 10 489,50 $        (ligne 80)
en USDC           = 10 489,50 / 1,001     = 10 479,020979 USDC (ligne 81)
```

La garantie est comptée au plus bas, l'USDC emprunté au plus haut. Bob demande 8 000 : c'est accepté. La ligne 84 calcule ensuite le HF au **prix central** : `100 × 150 × 80 % / 8 000 = 1,50`. Deux prix différents pour deux questions différentes : « puis-je prêter ? » et « la position est-elle liquidable ? ».

### Passage 2 : la liquidation

Fichier `workflow/01-workflow-complet.md`, lignes 129 à 143.

```
HF        = 100 × 78 × 80 % / 6 440,806274 = 0,9688   (ligne 132)
remboursé = 50 % × 6 440,806274            = 3 220,403137 USDC
saisi     = 3 220,403137 × 1,05 / 78       = environ 43,3516 SOL
gain brut = valeur saisie − remboursé      = environ 161,02 $
```

Le HF est sous 1 mais au moins égal à 0,95 : Carol ne peut rembourser que la moitié. Bob garde environ 56,6484 SOL et doit 3 220,403137 USDC. Son HF remonte :

```
HF après = 56,6484 × 78 × 80 % / 3 220,403137 = environ 1,098
```

Pourquoi le HF monte-t-il alors qu'on retire de la garantie ? Parce que chaque dollar remboursé retire 1 dollar de dette et seulement `1,05 × 80 % = 0,84` dollar de garantie comptée. Comme le HF de départ (0,9688) est supérieur à 0,84, l'opération l'améliore.

### Passage 3 : quand la perte existe

Fichier `workflow/01-workflow-complet.md`, lignes 167 à 178.

Si SOL tombait à 50 $ au jour 210 :

```
HF                      = 100 × 50 × 80 % / 6 440,806274 = 0,62
valeur de la garantie   = 5 000,00 $
le liquidateur paie     = 5 000 / 1,05            = 4 761,904762 USDC
créance irrécouvrable   = 6 440,806274 − 4 761,904762 = 1 678,901512 USDC
couverte par réserves   = environ 44,08 USDC
perte des prêteurs      = environ 1 634,82 USDC
```

Carol prend les 100 SOL, la dette restante est effacée dans la même instruction et l'événement `BadDebtRealized` est émis. La valeur des parts d'Alice baisse. C'est le risque réel d'un prêteur.

### Passage 4 : les portes qu'un prix doit franchir

Fichier `workflow/06-activity-diagrams.md`, lignes 36 à 53.

Le diagramme se lit de haut en bas. Chaque losange est une question, chaque mauvaise réponse mène à une erreur nommée.

| Lignes | Contrôle | Erreur |
|--------|----------|--------|
| 38 à 40 | Propriétaire du compte, et adresse fixée par le pool le cas échéant | `InvalidOracleAccount` |
| 42 | Vérification complète | `PriceNotVerified` |
| 44 | Bon identifiant de flux | `PriceFeedMismatch` |
| 46 | Pas trop ancien | `StalePrice` |
| 48 | Prix positif et exposant raisonnable | `InvalidPrice` |
| 50 | Intervalle de confiance pas trop large | `ConfidenceTooWide` |

La ligne 58 résume : il n'existe aucun chemin « avec avertissement ». Un refus annule toute la transaction.

### Passage 5 : le cycle de vie d'une position d'emprunt

Fichier `workflow/06-activity-diagrams.md`, lignes 141 à 156.

Une `BorrowPosition` commence **Vide** (`open_borrow_position`), devient **Garantie** après `deposit_collateral`, puis **Saine** après `borrow`. Une baisse de prix ou les intérêts la rendent **Liquidable**. Elle peut redevenir saine par un remboursement, un ajout de garantie ou une liquidation partielle. On ne la ferme (`close_borrow_position`) que lorsqu'elle est vide.

Le point subtil est à la ligne 156 : « Liquidable » n'est écrit nulle part dans le compte. C'est le résultat du calcul du HF à un instant donné. Une position peut donc changer d'état sans qu'aucune transaction ne la touche.

## 4. Erreurs et failles à éviter

Un point d'honnêteté d'abord. La ligne 3 du parcours chiffré dit qu'un test de bout en bout vérifie ces nombres. **Ce test n'existe pas encore** : le rapport de phase indique qu'il deviendra un test Rust. Les chiffres ont été calculés avec un script Python. La seule vérification de code rapportée pour cette phase porte sur les diagrammes : les 25 diagrammes Mermaid du dépôt ont été rendus avec succès avec Mermaid 11.4.1.

| Erreur ou faille | Conséquence | Test qui la détectera |
|------------------|-------------|-----------------------|
| Prêter au prix central au lieu des prix prudents | Emprunts trop élevés | Prévu : scénario chiffré (phase 6), à compléter par un test à la limite exacte |
| Accepter un prix qui rate une seule porte | Emprunt ou liquidation sur un faux prix | Prévu : un test par refus d'oracle, phase 5 |
| Transférer avant d'avoir tout vérifié | Fonds sortis à tort. L'atomicité protège seulement si le contrôle renvoie bien une erreur | Prévu : tests d'emprunt (phase 6) vérifiant que rien ne bouge après un refus |
| Laisser une dette minuscule | Personne n'a intérêt à la liquider | Prévu : tests d'emprunt et de remboursement (phase 6), de liquidation (phase 7). Erreurs attendues : `BorrowTooSmall`, `DustDebtRemaining` |
| Liquider une position saine ou rembourser plus de 50 % entre 0,95 et 1 | Emprunteur lésé | Prévu : tests du close factor, phase 7 |
| Faire payer au liquidateur plus que ce qu'il reçoit | Les positions insolvables ne sont jamais soldées | Prévu : tests de créance irrécouvrable, phase 7 |
| Stocker la dette normalisée avec trop peu de précision | Écarts d'une unité de base avec le scénario | Prévu : scénario chiffré (phase 6). En recalculant, ces écarts apparaissent si `scaled_debt` n'a pas de décimales supplémentaires |
| Retirer sans protection de montant minimal | L'utilisateur reçoit moins qu'attendu | Les erreurs `SlippageExceeded` sont décrites dans les cas d'utilisation. Tests à écrire en phases 4 et 7 |
| Exiger un prix pour rembourser ou pour sortir sans dette | Utilisateurs bloqués si l'oracle tombe | Le plan ne nomme pas ce test : à prévoir (voir la user story US-11) |

Une nuance de lecture sur le jour 210. La ligne 155 dit qu'après le nouveau réglage, Bob ne peut plus emprunter, avec une limite d'environ 2 957 USDC. Ce montant se retrouve en comptant l'USDC à 1,001 et SOL à 78 sans marge : `56,6484 × 78 × 67 % / 1,001`. Avec l'ancien LTV de 70 %, la limite valait déjà environ 3 090 USDC, sous sa dette de 3 220. Le changement n'a donc pas créé le blocage, il l'a renforcé.

## 5. À retenir

1. Les documents de `workflow/` décrivent le comportement attendu : ce sont des promesses que le code devra tenir.
2. Pour prêter, on prend les prix prudents. Pour juger la santé d'une position, le prix central.
3. Chaque refus porte un nom d'erreur et annule toute la transaction.
4. La liquidation protège le pool, mais une chute brutale peut laisser une perte aux prêteurs.
5. Le scénario chiffré servira de référence : aujourd'hui calculé hors programme, demain vérifié par un test.

## 6. Questions d'auto-évaluation

1. Pourquoi la capacité d'emprunt de Bob au départ n'est-elle pas `100 × 150 × 70 % = 10 500 $` ?
2. Au jour 210, pourquoi Carol ne peut-elle pas rembourser toute la dette ?
3. Dans la variante à 50 $, qui supporte la perte, et dans quel ordre ?
4. Une position peut-elle devenir liquidable sans aucune action de son propriétaire ?
5. Le moteur de risque Python peut-il modifier seul les paramètres d'un pool ?

## Réponses

1. Le protocole retire l'incertitude du prix de SOL (150,00 − 0,15) et compte l'USDC à 1,001. La capacité tombe à environ 10 479,02 USDC.
2. Le HF vaut 0,9688, entre 0,95 et 1. Le close factor limite le remboursement à 50 %.
3. D'abord les réserves (environ 44,08 USDC), puis les prêteurs (environ 1 634,82 USDC) par la baisse de la valeur de leurs parts.
4. Oui. Une baisse de prix ou l'accumulation des intérêts suffit, car l'état « Liquidable » est calculé et non enregistré.
5. Non. Il produit un fichier, une personne le relit et signe `update_risk_config`, et le programme revérifie le rôle, les bornes et le délai.
