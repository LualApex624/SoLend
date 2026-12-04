# Guide de la phase 0 : le cadrage

Temps de lecture : 10 à 15 minutes. Aucun code à écrire, aucun exercice.

Sources : les neuf décisions de [`docs/adr/`](../adr/README.md), le [glossaire](../GLOSSAIRE.md) et le [rapport de phase](../reports/00-rapport.md). Les chiffres de l'exemple viennent du [scénario chiffré](../../workflow/01-workflow-complet.md).

## 1. But de la phase et place dans le protocole

SoLend est un protocole de prêt et d'emprunt sur Solana, éducatif, prévu pour le réseau de test Devnet. La phase 0 ne produit aucune ligne de code. Elle répond à une question : **quelles règles décide-t-on avant de construire ?**

Elle livre trois choses : un dépôt Git initialisé, neuf décisions d'architecture (appelées ADR, pour *Architecture Decision Record*), et un vocabulaire commun (le glossaire), accompagné d'une feuille de route.

Une ADR note le problème, le choix retenu et les alternatives écartées. Elle peut être contestée : une décision remplacée change de statut et pointe vers la nouvelle.

```mermaid
flowchart TD
    P0["Phase 0 : cadrage, les règles"] --> P1["Phase 1 : architecture, les plans"]
    P1 --> P1B["Phase 1 bis : workflow, les parcours"]
    P1B --> CODE["Phases 2 à 10 : code, revue de sécurité, Devnet"]
```

Voici où chaque décision agit dans le protocole.

```mermaid
flowchart LR
    L["Prêteur"] -->|"dépôt, parts (ADR 0001)"| PD["Pool de la dette"]
    PD -->|"prêt, index d'intérêts (ADR 0005 et 0006)"| B["Emprunteur"]
    B -->|"garantie isolée (ADR 0002)"| PC["Pool du collatéral"]
    O["Oracle de prix (ADR 0003)"] -.-> PC
    Q["Liquidateur (ADR 0007)"] -->|"rembourse une dette malsaine"| PD
    PC -->|"garantie avec bonus"| Q
    G["Admin et responsable du risque (ADR 0008)"] -.-> PD
```

Deux décisions s'appliquent partout : les calculs en virgule fixe avec un sens d'arrondi imposé (ADR 0004) et l'acceptation du seul SPL Token classique (ADR 0009).

## 2. Les concepts

### Côté finance

* **Pool** (`Pool`) : la réserve d'un seul token. Les prêteurs le remplissent, les emprunteurs s'y servent.
* **Liquidités** (`cash`) : les tokens présents dans le coffre de prêt.
* **Emprunts totaux** (`total_borrows`) : tout ce que les emprunteurs doivent, intérêts compris.
* **Réserves** (`reserves`) : la portion des intérêts mise de côté pour le protocole.
* **Actifs totaux** (`total_assets`) : ce qui appartient aux prêteurs, soit `cash + total_borrows − reserves`.
* **Part** (`shares`) : une fraction des actifs du pool.
* **Utilisation** (U) : la part des fonds prêtée, `total_borrows / (cash + total_borrows)`.
* **APR** : un taux annuel sans composition. Les taux de SoLend sont des APR.
* **Index d'emprunt** (`borrow_index`) : un compteur qui mesure la croissance d'une dette.
* **LTV** : la part maximale de la valeur de la garantie que l'on peut emprunter.
* **Seuil de liquidation** et **Health Factor** (HF) : `HF = valeur du collatéral × seuil / valeur de la dette`. Sous 1, la position est liquidable.
* **Liquidation** : un tiers rembourse la dette et reçoit de la garantie avec un **bonus**.
* **Créance irrécouvrable** : la dette qui reste quand il n'y a plus de garantie.
* **bps** (point de base) : 0,01 %. Ainsi 10 000 bps valent 100 %.

### Côté Solana

* **Compte** : une zone de stockage on-chain avec une adresse, un propriétaire, un solde en lamports et des données.
* **Programme** : du code déployé. Il ne garde pas d'état en lui, il lit et écrit des comptes.
* **Instruction** et **transaction** : une instruction est un appel au programme. Une transaction en regroupe une ou plusieurs, exécutées en tout ou rien.
* **Signataire** : le compte dont la clé privée a signé.
* **PDA** : une adresse calculée à partir d'un programme et de graines (*seeds*), sans clé privée. Le programme peut signer pour elle.
* **SPL Token** : le programme standard des tokens. Un **mint** définit un token (décimales, offre, autorités).
* **Devnet, localnet** : le réseau de test public et le réseau de test sur sa propre machine.

### Un exemple chiffré

Alice dépose 10 000 USDC (des tokens de test) dans un pool vide. Bob en emprunte 8 000 en laissant 100 SOL en garantie. Réglages du scénario : taux plancher 2 %, kink à 80 %, `slope1` 10 %, facteur de réserve 10 %.

**Les parts d'Alice.** Les montants sont comptés en unités de base (1 USDC = 1 000 000 unités).

```
shares = floor(10 000 000 000 × (0 + 1 000 000) / (0 + 1))
       = 10 000 000 000 000 000
```

**L'utilisation et les taux**, juste après l'emprunt.

```
U             = 8 000 / (2 000 + 8 000)      = 80 %
taux emprunt  = 2 % + 80 % × 10 %            = 10 %
taux prêteur  = 10 % × 80 % × (1 − 10 %)     = 7,2 %
```

**La santé de Bob**, avec SOL à 150 $, USDC à 1 $ et un seuil de 80 %.

```
HF = 100 × 150 × 80 % / 8 000 = 1,50
```

**Après 180 jours**, sans aucune action intermédiaire.

```
facteur       = 10 % × 180 / 365             = 4,931507 %
dette de Bob  = 8 000 + 394,520548           = 8 394,520548 USDC
réserves      = 10 % × 394,520548            = 39,452055 USDC
total_assets  = 2 000 + 8 394,520548 − 39,452055 = 10 355,068493 USDC
```

Alice possède toujours le même nombre de parts, mais le pool vaut plus. Le gain des prêteurs est d'environ 355,07 USDC, soit les intérêts (394,52) moins les réserves (39,45).

## 3. Lecture commentée des passages clés

### Passage 1 : le prix d'une part

Fichier `docs/adr/0001-pool-shares-internal-accounting.md`, lignes 14 à 20.

La ligne 15 donne la conversion d'un dépôt en parts : `floor(amount × (total_shares + 1_000_000) / (total_assets + 1))`. La ligne 16 fait le chemin inverse. La ligne 17 définit `total_assets`.

Trois idées protègent le déposant :

1. Le programme calcule avec `cash`, un champ qu'il tient lui-même, et non avec le solde réel du coffre.
2. Il ajoute des **parts virtuelles** (le `1_000_000` et le `1`), qui rendent les manipulations d'arrondi non rentables.
3. La ligne 20 ajoute un garde-fou : le déposant fixe `min_shares_out`, et un dépôt qui donnerait zéro part est refusé.

**L'attaque évitée**, avec des montants choisis pour l'illustration. Dans un pool naïf qui lit le solde du coffre, un attaquant dépose 1 unité de base (il reçoit 1 part), puis envoie directement 10 000 USDC dans le coffre. La victime dépose ensuite 10 000 USDC :

```
pool naïf : floor(10 000 000 000 × 1 / 10 000 000 001) = 0 part
SoLend    : floor(10 000 000 000 × (1 000 000 + 1 000 000) / (1 + 1))
          = 10 000 000 000 000 000 parts
```

Chez SoLend, le don ne change pas `cash`. La victime reçoit exactement ce qu'elle aurait reçu sans attaque.

### Passage 2 : quand un prix est acceptable

Fichier `docs/adr/0003-pyth-oracle-and-price-validity.md`, lignes 14 à 32.

Un **oracle** est la source on-chain du prix d'un actif. Le tableau (lignes 16 à 21) liste les portes à franchir : bon propriétaire du compte, bon identifiant de flux, vérification `Full`, âge limité (60 secondes par défaut, réglable de 1 à 300), prix strictement positif, incertitude limitée (2 % par défaut, 5 % au plus). Un seul échec entraîne le refus.

Les lignes 27 et 28 disent comment utiliser l'**intervalle de confiance** (`confidence`) :

* pour prêter ou laisser retirer une garantie, on prend le cas défavorable : garantie à `price − confidence`, dette à `price + confidence` ;
* pour liquider, on prend le prix central, afin de ne pas punir quelqu'un pour la seule incertitude.

La ligne 32 est essentielle : déposer, rembourser et retirer une garantie sans dette n'exigent **aucun prix**. Une panne d'oracle ne doit pas empêcher de réduire un risque.

Enfin, faute de flux entretenus sur Devnet, un second programme, `demo_oracle`, écrit des prix au même format. Un marché branché dessus fait confiance à la personne qui écrit les prix.

### Passage 3 : le sens des arrondis

Fichier `docs/adr/0004-fixed-point-and-rounding.md`, lignes 12 à 30.

Les nombres à virgule flottante ne sont pas exacts, ils sont donc interdits pour les montants. SoLend utilise des entiers :

* l'échelle `WAD = 10^18` : la valeur 1,0 s'écrit comme 1 suivi de 18 zéros ;
* les montants en `u64` (entier non signé sur 64 bits), les valeurs à grande échelle en `u128` ;
* les produits passent par un intermédiaire sur 256 bits avant la division ;
* un dépassement de capacité produit une erreur nommée.

Le tableau (lignes 18 à 30) fixe le sens de chaque arrondi. La règle de lecture est simple : le reste d'une division va du côté qui empêche de créer de l'argent. Les parts reçues sont arrondies vers le bas, la dette vers le haut. La seule ligne qui protège l'emprunteur est le collatéral saisi, arrondi vers le bas.

### Passage 4 : les intérêts par un index

Fichier `docs/adr/0005-interest-index.md`, lignes 14 à 24.

Un programme Solana ne peut pas visiter chaque position chaque seconde. Il tient donc un seul compteur par pool :

```
dt           = now − last_accrual_ts
factor       = rate × dt / 31 536 000
borrow_index = borrow_index + ceil(borrow_index × factor)
```

Le nombre 31 536 000 est le nombre de secondes d'une année de 365 jours. Chaque position garde une **dette normalisée** (`scaled_debt`), et sa dette actuelle vaut `ceil(scaled_debt × borrow_index)`.

La ligne 20 précise que le taux utilisé est celui calculé **avant** l'action en cours. L'instruction `accrue_interest` est ouverte à tous.

L'exemple de la ligne 24 : si l'index vaut 1,10 quand tu empruntes et 1,21 plus tard, ta dette a crû de 10 %, car `1,21 / 1,10 = 1,10`.

Conséquence (ligne 35) : l'intérêt est linéaire entre deux mises à jour et composé d'une mise à jour à l'autre. À 20 % par an, une seule mise à jour donne 20 %, des mises à jour très fréquentes tendent vers 22,1 %.

### Passage 5 : la liquidation et la perte

Fichier `docs/adr/0007-liquidation-and-bad-debt.md`, lignes 12 à 28.

| Situation | Part de la dette remboursable en un appel |
|-----------|-------------------------------------------|
| HF au moins égal à 1 | rien |
| HF entre 0,95 (inclus) et 1 (exclu) | 50 % (le *close factor*) |
| HF sous 0,95, ou dette au plus égale à 2 × `min_borrow` | 100 % |

Le collatéral saisi vaut `floor(valeur remboursée × (1 + bonus) / prix du collatéral)` (ligne 23).

La ligne 26 traite le pire cas. Si la garantie ne suffit pas, le liquidateur prend tout et ne paie que sa valeur, bonus déduit. La dette restante est effacée tout de suite : d'abord sur les réserves, puis sur la valeur des parts des prêteurs. L'événement `BadDebtRealized` le signale. Reconnaître la perte immédiatement évite qu'un prêteur rapide sorte au pair et laisse le trou aux autres.

## 4. Erreurs et failles à éviter

La phase 0 ne contient aucun code, donc **aucun test n'existe à ce jour**. La dernière colonne indique ce que prévoit `docs/plan.md`.

| Erreur ou faille | Conséquence | Test qui la détectera |
|------------------|-------------|-----------------------|
| Fixer le prix d'une part avec le solde du coffre | Attaque par inflation | Prévu : tests d'inflation, phase 4 |
| Arrondir dans le mauvais sens | Création de valeur à partir de rien, répétable | Prévu en partie : tests de taux et d'index (phase 3), de parts (phase 4), du scénario chiffré (phase 6) |
| Oublier d'accumuler les intérêts avant une action | Parts ou dettes calculées avec des valeurs périmées | Prévu : tests d'index (phase 3) et scénario chiffré (phase 6) |
| Accepter un prix périmé, non vérifié ou trop incertain | Un pool peut être vidé | Prévu : un test pour chaque refus d'oracle, phase 5 |
| Utiliser `demo_oracle` comme s'il était fiable avec des fonds | Celui qui écrit les prix contrôle le marché | Aucun test ne peut le détecter. Règle : Devnet seulement, et l'interface doit afficher que c'est un oracle de démonstration |
| Liquider une position saine, ou saisir plus que permis | Vol de l'emprunteur | Prévu : tests du close factor et du bonus, phase 7 |
| Cacher une créance irrécouvrable | Insolvabilité masquée et course au retrait | Prévu : tests de créance irrécouvrable, phase 7 |
| Accepter un mint Token-2022 ou de plus de 12 décimales | Frais de transfert, délégué capable de vider le coffre, dépassements | Le plan ne nomme pas ce test : à ajouter avec `initialize_pool` |
| Dépasser les bornes de risque avec une clé valide ou volée | Emprunteurs liquidés brutalement | Le plan ne nomme pas ce test : à ajouter pour `update_risk_config` |
| Travailler par erreur sur le réseau principal | Argent réel engagé | Pas un test automatique. Le rapport signale que la CLI Solana pointe sur mainnet-beta : le projet impose une adresse de réseau explicite |

Deux limites assumées sont aussi à connaître. L'autorité de mise à jour du programme reste plus puissante que les deux rôles de gestion (ADR 0008). Et certains tokens classiques, comme l'USDC, gardent une autorité de gel (ADR 0009).

## 5. À retenir

1. La phase 0 fixe les règles avant le code : neuf décisions écrites, avec les alternatives écartées.
2. Une part est une fraction du pool. Son prix vient de la comptabilité interne, pas du solde du coffre.
3. Tout se calcule en entiers, et chaque arrondi protège contre la création d'argent.
4. Les actions qui augmentent le risque exigent un prix valide. Le remboursement n'en exige pas.
5. Le prêteur peut perdre de l'argent : une créance irrécouvrable est reconnue immédiatement.

## 6. Questions d'auto-évaluation

1. Pourquoi un don de tokens directement dans le coffre ne change-t-il pas le prix d'une part ?
2. Un pool contient 4 000 USDC de liquidités et 6 394,520548 USDC d'emprunts. Quelle est son utilisation ?
3. Lors d'un emprunt, à quel prix évalue-t-on la garantie et la dette ? Et lors d'une liquidation ?
4. La dette de Bob vaut 6 440,806274 USDC, il a 100 SOL, le seuil est de 80 % et SOL vaut 78 $. Quel est le HF et quelle part de la dette peut être remboursée en un appel ?
5. Qui peut changer les paramètres de risque, et la pause peut-elle empêcher un remboursement ?

## Réponses

1. Le programme calcule avec le champ `cash` qu'il tient lui-même. Un don augmente le solde du coffre, mais pas `cash`.
2. `U = 6 394,520548 / (4 000 + 6 394,520548)`, soit environ 61,52 %.
3. À l'emprunt, la garantie est évaluée à `price − confidence` et la dette à `price + confidence`. À la liquidation, on utilise le prix central.
4. `HF = 100 × 78 × 80 % / 6 440,806274`, soit environ 0,9688 avec un USDC à 1 $. Il est entre 0,95 et 1, donc 50 % au plus.
5. L'`admin` et le `risk_authority`, dans les bornes codées dans le programme. Non : la pause ne bloque jamais le remboursement, les retraits ni la liquidation.
