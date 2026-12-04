# Guide de la phase 8 bis : l'interface web

Temps de lecture : 10 à 15 minutes. Deux exercices en TypeScript : [14, lire un montant sans flottant](../../exercises/ts14-parse-amount/README.md) et [15, choisir la limite d'unités de calcul](../../exercises/ts15-compute-unit-limit/README.md).

Sources : le code au tag Git `phase-8bis-web-app`, le [rapport de phase](../reports/08bis-rapport.md), le [README de l'application](../../app/README.md) et le diagramme « Une action dans l'application » des [diagrammes de séquence](../../workflow/05-sequence-diagrams.md). Les numéros de ligne cités valent pour ce tag : `git show phase-8bis-web-app:app/src/chain/send.ts` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis : après ce tag, les règles de remboursement et de liquidation ainsi que la vérification du réseau ont déjà été modifiées.

> L'application a été essayée sur un validateur local, avec le portefeuille de test temporaire. Aucun portefeuille d'extension réel n'a été essayé pendant la phase.

## 1. Objectif de la phase

Jusqu'ici, le protocole se pilotait par des tests. La phase 8 bis répond à : **comment laisser une personne agir depuis un navigateur sans lui faire signer à l'aveugle, ni lui montrer des chiffres différents de ceux du programme ?**

Elle livre dans `app/` :

* quatre vues (marchés, emprunt, liquidations, risque) en React, sans serveur applicatif ;
* un miroir de l'arithmétique du programme, en `bigint`, dans `src/math` ;
* un même chemin pour chaque action : contrôle, construction, simulation, récapitulatif, signature ;
* des portefeuilles au standard Wallet Standard, et en local un signataire temporaire gardé en mémoire ;
* `pnpm localnet`, un marché de démonstration sur un validateur local ;
* le refus du mainnet.

```mermaid
flowchart LR
    TXT["Texte saisi"] --> CHK(["Contrôle : intents.ts"])
    SNAP[("Instantané du marché")] --> CHK
    CHK -->|"refus avec une phrase"| MSG["Message sous le champ"]
    CHK -->|"montant en unités de base"| BLD(["Construction : actions.ts"])
    BLD -->|"instructions"| SIM(["Simulation : send.ts"])
    SIM -.->|"à blanc"| PRG(["Programme solend"])
    SIM -->|"succès"| REV["Récapitulatif à relire"]
    SIM -->|"échec"| ERR(["Explication : errors.ts"])
    REV -->|"Sign and send"| SEND(["Nouvelle estimation, limite, signature, envoi"])
    SEND -.->|"à blanc"| PRG
    SEND -->|"transaction signée"| PRG
    SEND -->|"échec"| ERR
```

**Comment le lire.** De gauche à droite, le trajet d'un montant. Les flèches pleines sont des données ou des étapes de l'application. Les flèches pointillées sont des exécutions à blanc, sans effet sur la chaîne. Il y en a deux : celle qui précède le récapitulatif, puis celle que la bibliothèque refait au moment d'envoyer pour fixer la limite de calcul (le diagramme de `workflow/05` n'en montre qu'une). Seule la flèche pleine qui atteint le programme, avec la transaction signée, change des comptes.

## 2. Les concepts

### Côté argent

* **Unité de base** : la plus petite fraction d'un token. Avec 6 décimales, 1 USDC vaut `1_000_000` unités. La chaîne ne connaît que ces entiers.
* **`bigint`** : l'entier de taille libre de JavaScript. Un `number` est un flottant, exact seulement jusqu'à `2^53` pour les entiers.
* **Miroir** : une copie en TypeScript des calculs de `solend_math`, avec les mêmes arrondis. Elle sert à prévoir. Le programme seul décide.
* **Marge de temps** : les intérêts courent entre l'affichage et l'exécution. Les bornes d'un emprunt, d'un retrait de collatéral et d'un remboursement sont calculées 60 secondes en avance, celles d'une liquidation 30 secondes.
* **Protection contre le glissement** : un dépôt et un retrait exigent au moins 99,9 % de ce qui est prévu, une liquidation 99,5 %.

### Côté Solana et navigateur

* **Instantané** : en une lecture, le marché, les pools, les prix et l'horloge **de la chaîne**, rafraîchis toutes les 10 secondes.
* **Simulation** : le nœud exécute la transaction sans l'enregistrer. Elle dit si cela passe maintenant et combien d'unités de calcul cela coûte. Les montants du récapitulatif, eux, viennent du miroir.
* **Limite d'unités de calcul** : le plafond annoncé par la transaction. Dépassé, tout est annulé.
* **Portefeuille** : il détient la clé et signe. L'application ne reçoit jamais de clé secrète d'un portefeuille.

### Un montant saisi, en chiffres

Un token à 6 décimales, texte `8.2` :

```
partie entière "8", partie décimale "2"
décimale complétée à 6 chiffres      : "200000"
texte collé                          : "8200000"        soit 8 200 000 unités, exact

par un flottant : 8.2 × 1 000 000    = 8199999.999999999
tronqué                              = 8 199 999        une unité a disparu
```

Avec 9 décimales, `9007199.254740993` vaut 9 007 199 254 740 993 unités. En passant par un `number`, on obtient 9 007 199 254 740 992.

L'affichage tronque aussi. Un Health Factor valant un cheveu sous 1 s'écrit `0.99`, là où `toFixed(2)` écrirait `1.00` pour une position liquidable.

### Le miroir, en chiffres

Bob : 100 SOL de collatéral à `150 ± 0,15` $, dette de 8 000 USDC à `1 ± 0,001` $, LTV 70 %, seuil 80 %.

```
limite d'emprunt   = 100 × 149,85 × 70 % / 1,001        = 10 479,020979 USDC  (vers le bas)
Health Factor      = 100 × 150 × 80 % / 8 000           = 1,5                 (prix centraux)
prix de liquidation = 8 000 / (100 × 80 %)              = 100 $
SOL à conserver    = 8 000 × 1,001 / 70 % / 149,85      = 76,343009677        (vers le haut)
SOL retirables     = 100 − 76,343009677                 = 23,656990323
```

Et 60 secondes plus tard, avec 80 % d'utilisation, donc un taux d'emprunt de 10 % par an :

```
intérêts           = environ 8 000 × 10 % × 60 / 31 536 000  = 0,001523 USDC
dette prévue       = 8 000,001523 USDC
SOL retirables     = 23,656975789
Health Factor      = 1,49999..., affiché 1.49
```

La marge rend la borne prudente. Sans elle, « Max » proposerait un montant que le programme refuserait quelques secondes après.

### Le chemin d'une action

| Étape | Question posée | Si c'est non |
|-------|----------------|--------------|
| Contrôle | Le texte est il un montant permis par les règles connues ? | Phrase sous le champ, aucune requête de transaction |
| Construction | Quelles instructions, dans une seule transaction ? | Échec expliqué |
| Simulation | Le programme accepterait il maintenant ? | Erreur nommée, rien à signer |
| Récapitulatif | La personne veut elle cela ? | Elle annule |
| Signature et envoi | Le portefeuille signe, le programme revérifie | Erreur expliquée |

### La limite de calcul et le défaut corrigé

Un pool n'accumule ses intérêts que si une seconde s'est écoulée depuis sa dernière mise à jour. Simulée dans la même seconde, une transaction ne paie pas ce calcul. Exécutée une seconde plus tard, elle le paie. Un retrait échouait ainsi environ une fois sur six.

```
simulation sans accumulation            : 25 393 unités
exécution avec accumulation             : 34 430 unités
limite par défaut de la bibliothèque    : 25 393 + 9,6 % arrondi vers le haut  = 27 830    échec
limite de l'application                 : 29 202 + 40 000                      = 69 202    passe
```

`29 202` est `25 393 × 1,15` arrondi vers le haut. Les deux chiffres ont été mesurés sur le validateur local : 34 237 unités une seconde après la dernière mise à jour (valeur du rapport de phase), 34 430 neuf secondes après (valeur reprise par `app/tests/send.test.ts`). Les deux dépassent 27 830. La marge par défaut de la bibliothèque (version 0.23.0 de `@solana/kit-plugin-rpc`) part de 10 % et diminue quand l'estimation grandit. Tant qu'aucun frais de priorité n'est payé, les unités en trop ne coûtent rien.

## 3. Lecture commentée des passages clés

Le passage 1 donne la réponse de l'exercice 14, le passage 4 celle de l'exercice 15. Pour les écrire sans modèle, fais les d'abord. Les chemins sont relatifs à `app/src/`.

### Passage 1 : du texte aux unités, et retour

Fichier `math/format.ts`, lignes 6 à 18, 34 à 40 et 61 à 65.

| Lignes | Étape | Pourquoi |
|--------|-------|----------|
| 7 et 8 | Nettoyage, champ vide | Un message propre à ce cas |
| 9 à 12 | Des chiffres, au plus un point, au moins un chiffre | Ni signe, ni virgule, ni `1e6` |
| 13 | Pas plus de décimales que le token | Tronquer changerait le montant voulu |
| 14 | Complète la partie décimale, colle, convertit | Aucun flottant n'intervient |
| 15 et 16 | Ni zéro, ni plus qu'un `u64` | Le programme ne peut pas le recevoir |

Au retour, `formatAmount` coupe la chaîne des chiffres sans jamais arrondir (lignes 36 et 37), et écrit `<0.0001` pour un solde positif trop petit (ligne 38). `formatHealth` (lignes 61 à 65) profite de cette troncature.

### Passage 2 : la même arithmétique que le programme

Fichiers `math/fixed.ts` (lignes 12 à 20), `math/health.ts` (lignes 43 à 53) et `math/position.ts` (lignes 62 à 77).

* `fixed.ts` 15 à 18 : le produit est calculé en entier avant la division, l'arrondi est un argument, et un résultat qui ne tiendrait pas dans un `u128` est refusé comme sur la chaîne.
* `health.ts` 49 à 52 : collatéral au prix **bas**, dette au prix **haut**, arrondis vers le bas, résultat borné à un `u64`. C'est `borrow_limit` de `crates/solend-math/src/health.rs`, ligne à ligne.
* `position.ts` 67 : on peut emprunter le plus petit de trois montants : place sous la limite, liquidité, place sous le plafond du pool.
* `position.ts` 69 à 75 : le programme enregistre la dette **normalisée**, arrondie vers le haut. La fonction `fits` rejoue cet enregistrement et retire une unité tant que le résultat dépasse.
* `position.ts` 76 : si la dette obtenue restait sous `min_borrow`, on n'offre rien.

La marge de temps est dans `ui/model.ts` (lignes 9 et 10, 27 à 38) et utilisée dans `ui/views/Borrow.tsx` (lignes 168 à 172). Les valeurs attendues de `app/tests/math.test.ts` viennent des tests Rust : les deux côtés doivent concorder au chiffre près.

### Passage 3 : contrôler, simuler, relire, signer

Fichier `ui/TransactionForm.tsx`, lignes 71 à 112, puis `math/intents.ts`, lignes 149 à 170.

| Lignes de `TransactionForm.tsx` | Étape |
|---------------------------------|-------|
| 71 | Le récapitulatif n'existe que pour le portefeuille qui l'a demandé |
| 74 à 78 | Modifier le champ efface le récapitulatif |
| 83 | Après « Max », le maximum est **relu** au moment de la demande |
| 85 à 90 | Contrôle local : en cas de refus, message et retour au champ |
| 93 à 95 | Construction, simulation, puis récapitulatif |
| 105 à 107 | Seulement après le clic : signature et envoi |
| 109 | Échec : une phrase tirée de `explainError` |
| 111 | Dans les deux cas, on relit la chaîne |

La ligne 83 corrige un défaut : « Max » écrivait un montant que quelques secondes d'intérêts rendaient périmé, et un remboursement total devenait un reste interdit.

`checkRepay` montre ce qu'est un contrôle local :

```ts
return { ok: true, amount: clears ? U64_MAX : parsed.amount, clears };
```

Un montant au moins égal à la dette signifie « tout » : on envoie le plus grand `u64`, et le programme ne prélève que la dette réelle, quels que soient les intérêts ajoutés entre temps. Un remboursement partiel qui laisserait moins que `min_borrow` est refusé avant toute signature. Le commentaire en tête du fichier fixe la hiérarchie : ces contrôles évitent des signatures inutiles, le programme reste l'autorité.

### Passage 4 : la limite de calcul

Fichier `chain/send.ts`, lignes 24 à 32, 34 à 49 et 51 à 69.

* Lignes 29 à 32 : `computeUnitLimit` ajoute 15 % (arrondis vers le haut) puis 40 000 unités, sans dépasser 1 400 000.
* Lignes 40 à 48 : `simulate` bâtit un message avec le payeur, un blockhash récent et les instructions, et rend l'estimation brute affichée dans le récapitulatif.
* Lignes 57 à 68 : `send` confie tout à la bibliothèque. La ligne 64 remplace sa règle de marge par la nôtre. La bibliothèque simule à nouveau, pose la limite, signe, envoie et attend la confirmation.

La ligne 64 est la plus fragile : sans elle, la fonction corrigée existe et ses tests passent, mais personne ne l'appelle.

### Passage 5 : comment une erreur arrive à l'écran

Fichier `chain/errors.ts`, lignes 19 à 44, 46 à 54 et 57 à 65.

1. Un `AppError` est un message écrit pour l'utilisateur : il passe tel quel (ligne 20).
2. `causes` (lignes 57 à 65) déroule les erreurs emballées les unes dans les autres, 8 niveaux au plus.
3. Un code de programme devient le message tiré de l'IDL, avec un conseil pour le prix périmé (lignes 46 à 51).
4. Un budget de calcul épuisé dit que rien n'a changé (lignes 26 à 28).
5. Refus de signature, absence de SOL pour les frais et nœud muet sont reconnus à leur texte (lignes 32 à 40).
6. Sinon, un détail raccourci à 200 caractères, débarrassé des consignes destinées aux développeurs (lignes 42 et 43).

À l'écran : un refus local s'affiche sous le champ, qui reprend le focus. Un obstacle connu d'avance (pas de portefeuille, prix périmé, position saine) désactive le bouton et s'écrit dessous. Un échec de simulation ou d'envoi s'affiche dans un encadré annoncé aux lecteurs d'écran.

## 4. Erreurs et failles possibles

Les noms ci dessous sont ceux des tests de `app/tests` (unitaires) et de `app/e2e/app.spec.ts` (navigateur, marqués « e2e »). Les 114 tests unitaires passent sur une copie du tag. **Mutation** : l'erreur a été introduite dans une copie et le test cité a échoué. **Lecture** : la correspondance vient de la lecture du test. Les parcours e2e n'ont pas été relancés pour ce guide.

| Erreur ou faille | Test qui la détecte | Preuve |
|------------------|---------------------|--------|
| Tronquer les décimales en trop | `rejects "0.0000001"` | Mutation |
| Accepter la virgule | `rejects "1,5"` | Mutation |
| Oublier la borne `u64`, ou le refus de zéro | `rejects "99999999999999999999"`, `rejects "0"` | Mutation |
| Ne pas nettoyer les espaces | `reads " 12.5 "` | Mutation |
| Arrondir à l'affichage | `groups thousands and never rounds a balance up`, `never lets an unhealthy position read as 1.00` | Mutation |
| Ignorer l'arrondi vers le haut de `mulDiv` | `rounds in the requested direction` | Mutation |
| Arrondir la dette ou l'index vers le bas | `matches the walkthrough at day 180 and day 210` | Mutation |
| Prendre le collatéral au prix central pour la limite | `takes collateral low and debt high when computing the limit` | Mutation |
| Envoyer la dette du moment au lieu de `U64_MAX` | `sends the largest number to clear a debt that is still growing` | Mutation |
| Supprimer la règle de poussière | `refuses { text: '7995' }` | Mutation |
| Oublier la dette minimale à l'emprunt | `refuses 5` | Mutation |
| Exiger toutes les parts prévues, sans tolérance | `protects the share price with a 0.1% floor` | Mutation |
| Revenir à une marge de 10 %, ou sans réserve fixe | `covers the interest accrual that the simulation skipped`, `covers two pools accruing, as a liquidation does` | Mutation |
| Oublier le plafond du réseau | `stays under the network maximum` | Mutation |
| Ne pas dérouler les causes d'une erreur | `names a program rule, even when the error is wrapped` | Mutation |
| Taire le budget de calcul épuisé | `asks to try again when the compute budget runs out` | Mutation |
| Montrer la consigne destinée aux développeurs, ou un message sans fin | `drops the decoding instructions of a production build`, `keeps an unknown message short` | Mutation |
| Accepter un prix périmé | `accepts a price up to its maximum age` | Mutation |
| Parler au mainnet | `never lets the app talk to mainnet, whatever the file says` | Lecture |
| Demander une signature sans contrôle local | e2e `explains why an amount is refused before asking for a signature` | Lecture |
| Envoyer le montant périmé écrit par « Max » | e2e `borrows, repays with Max after interest accrued, and leaves` | Lecture |
| Sauter la simulation avant le récapitulatif | e2e `supplies to a pool and takes everything back` (le récapitulatif doit contenir « Succeeded ») | Lecture |

Pour la ligne du prix central, la suite complète traîne au lieu d'échouer vite : les boucles de `withdrawableCollateral` (`math/position.ts`, lignes 91 et 92) avancent d'une unité à la fois, et un seul calcul a pris environ 17 secondes dans la copie fautive. Le test cité échoue quand on lance son seul fichier.

**Trous dans les tests unitaires.** Ces erreurs, introduites une par une, laissent les 114 tests au vert :

* lire le montant par un flottant (`Math.floor(Number(texte) * 10 ** décimales)`) : aucun cas testé ne perd d'unité. L'exercice 14 les ajoute ;
* **retirer la ligne 64 de `send.ts`** : le test de non régression juge la fonction, pas son branchement. Seul un parcours e2e pourrait le voir, et par intermittence ;
* retirer les 15 % en gardant les 40 000 unités, ou réduire la réserve à 20 000 ;
* refuser `U64_MAX` lui même à la saisie, ou un reste exactement égal à `min_borrow` au remboursement ;
* arrondir vers le bas la dette dans le Health Factor ;
* retirer la boucle `fits` de `availableToBorrow` : le test `offers a borrow amount the program accepts, and not one unit more` passe quand même ;
* ne plus brûler toutes les parts quand le retrait vaut tout le solde ;
* comparer au portefeuille le montant saisi au lieu du montant réellement dû ;
* **ne plus vérifier le propriétaire d'un compte** dans `programData` (`chain/market.ts`).

**Limites constatées** avec les fonctions de l'application :

* **La marge de temps assouplit la règle de poussière.** Dette de 8 000 USDC, `min_borrow` 10. Le contrôle suppose 8 000,001523 et accepte 7 990,001523. Cinq secondes après la lecture, le calcul miroir laisserait 9,998604 USDC : le programme refuserait. La simulation sert alors de second filet.
* **Recopier la dette affichée ne la solde pas.** Dans le même cas, taper `8000` est refusé comme poussière, car le contrôle compte les 60 secondes à venir. Il faut utiliser « Max ».

**Limites relevées à la lecture**, sans essai :

* Le code personnalisé 1 est toujours traduit par un solde de token insuffisant. Le programme système utilise aussi ce code, par exemple quand le SOL manque pour créer un compte.
* Si l'envoi réussit mais que la confirmation échoue, la signature n'est pas affichée. Avant de recommencer, vérifie tes soldes.
* Aucun test ne vérifie que le récapitulatif disparaît quand le portefeuille change.
* Le validateur local écoute sur toutes les interfaces réseau (rapport de phase).

## 5. À retenir

1. Un montant va du texte à un `bigint` d'unités de base sans jamais passer par un flottant, et l'affichage tronque.
2. Le miroir reprend les arrondis et les prix prudents du programme. Il prévoit, il n'autorise rien.
3. L'ordre est : contrôler, construire, simuler, relire, signer. Chaque filtre évite une signature inutile.
4. Une simulation décrit un instant. L'exécution peut coûter plus : il faut une marge de calcul, et un test qui la protège.
5. Une erreur utile dit ce qui s'est passé et quoi faire, en une phrase, même enfouie sous plusieurs emballages.

## 6. Questions d'auto évaluation

1. Token à 6 décimales. Que donnent les saisies `12.`, `.000001`, `1,5` et `0.0000010` ?
2. 100 SOL à `150 ± 0,15` $, dette de 6 000 USDC à `1 ± 0,001` $, LTV 70 %, seuil 80 %. Quel Health Factor, quel prix de liquidation, combien de SOL retirables (sans marge de temps) ?
3. Quelle limite l'application pose t elle pour une estimation de 60 000 unités ? Et pour 1 200 000 ?
4. Dette 500 USDC, `min_borrow` 10, 600 USDC en portefeuille. Que fait le contrôle pour 495, 490 et 600 ?
5. Tu cliques « Max » pour rembourser, tu attends 12 secondes, puis tu demandes le récapitulatif. Que se passerait il si le formulaire gardait le texte écrit au clic ?

## Réponses

1. 12 000 000 unités ; 1 unité ; refus de forme (virgule) ; refus pour 7 décimales, même si la dernière est un zéro.
2. `100 × 150 × 80 % / 6 000 = 2,0`. Liquidation sous `6 000 / 80 = 75` $. À conserver : `6 000 × 1,001 / 0,7 / 149,85`, soit 57,257257258 SOL, donc 42,742742742 retirables.
3. `69 000 + 40 000 = 109 000`. Pour 1 200 000, le calcul donne 1 420 000, ramené à 1 400 000.
4. 495 : refusé, il resterait 5. 490 : accepté, il reste 10. 600 : tout est remboursé, la transaction porte `U64_MAX` et seuls les 500 dus (plus les intérêts) sont prélevés.
5. La dette supposée aurait grandi au rafraîchissement suivant. L'ancien montant lui serait inférieur de très peu, donc traité comme un remboursement partiel laissant une poussière : refus.
