# Guide de la phase 10 : préparer Devnet

Temps de lecture : 10 à 15 minutes. Deux exercices en TypeScript : [18, la plus grande offre de liquidation acceptée](../../exercises/ts18-largest-offer/README.md) et [19, les garde-fous avant la signature](../../exercises/ts19-guarded-command/README.md).

Sources : le code au tag Git `phase-10-devnet-ready`, le [rapport de phase](../reports/10-rapport.md), le [guide d'exploitation](../devnet.md) et les décisions [ADR 0012](../adr/0012-minimum-agreed-at-borrow.md) et [ADR 0013](../adr/0013-operator-commands.md). Les numéros de ligne cités valent pour ce tag : `git show phase-10-devnet-ready:app/scripts/ops/run.ts` affiche par exemple un fichier tel qu'il était.

> **Au tag, le déploiement sur Devnet n'est pas fait.** La phase le prépare. SoLend n'est pas audité et ne doit détenir aucun fonds de valeur.
>
> **Mise à jour du 2026-12-05.** Les deux programmes et un marché de démonstration sont maintenant sur Devnet. La création du marché a d'abord buté sur la limite de débit du nœud public, corrigée dans `app/src/chain/rpc.ts`. Détails dans le [rapport de phase](../reports/10-rapport.md#déploiement-sur-devnet-2026-12-05).

## 1. Objectif de la phase

La question change : **comment mettre le protocole sur un réseau public, puis le piloter, sans signer par erreur ?**

La phase livre des commandes pour l'opérateur (`pnpm --dir app ops`), le guide d'exploitation en anglais et deux corrections, sur le minimum de dette et sur l'offre de liquidation.

```mermaid
flowchart TD
    OP["Opérateur : commande ops"] --> GEN{"Empreinte de genèse attendue ?"}
    GEN -->|"non"| STOP["Refus"]
    GEN -->|"oui"| SIM(["Montrer et simuler"])
    SIM --> SEND{"Option --send ?"}
    SEND -->|"non"| DRY["Répétition : rien n'est signé"]
    SEND -->|"oui"| TYPE{"Nom du réseau tapé au terminal ?"}
    TYPE -->|"non"| NONE["Rien n'est envoyé"]
    TYPE -->|"oui"| CHAIN[("Programme sur la chaîne")]
    CHAIN -->|"export, lecture seule"| FILES["pool-config.json et positions.json"]
    FILES --> RISK(["Moteur de risque : analyze puis apply"])
    RISK -->|"fichier relu, puis risk-update"| OP
```

**Comment le lire.** De haut en bas, les barrières qu'une commande franchit avant de signer. Chaque losange peut l'arrêter. Le bas du schéma est une boucle : les paramètres lus sur la chaîne partent au moteur de risque, une personne relit le fichier proposé, et `risk-update` le renvoie par le même chemin.

Cette boucle ferme un manque signalé à la phase 9. Le moteur Python ne détient aucune clé : il lit et écrit des fichiers.

## 2. Les concepts

### Le rent, et ce qu'une mise à jour immobilise

Sur Solana, un compte doit garder un dépôt en lamports proportionnel à sa taille, le **rent**. Un programme déployé garde son code dans un compte de données. Sur la machine de développement, `solend.so` pèse 462 552 octets :

```
octets comptés = 128 (surcoût d'un compte) + 45 (en tête) + 462 552 = 462 725
dépôt          = 462 725 × 2 575 lamports = 1 191 516 875 lamports, soit 1,19 SOL
```

Le tarif de 2 575 lamports par octet est **déduit** : il redonne les deux montants que le guide d'exploitation dit avoir mesurés sur Devnet le 2026-12-04. Il peut changer, vérifie avec `solana rent`.

Pour mettre à jour, le nouveau code est d'abord écrit dans un compte tampon (**buffer**) de taille voisine. Il faut donc avancer environ 1,19 SOL de plus, rendus ensuite.

| Étape, avec 3 SOL au départ | Solde libre, environ |
|-----------------------------|----------------------|
| Déploiement de `demo_oracle` (0,29) | 2,71 |
| Déploiement de `solend` (1,19) | 1,52 |
| Comptes de programme, frais, marché de démonstration | 1,50 |
| Pendant une mise à jour de `solend` | 0,31 |
| Après la mise à jour, moins les frais | 1,50 |

Avec 2 SOL au départ, il en resterait environ 0,50 : le déploiement passerait, la mise à jour non.

Les prix coûtent peu : une transaction de 0,000005 SOL les republie tous. Toutes les 120 secondes, cela fait `720 × 0,000005 = 0,0036` SOL par jour.

Un piège : sans `--buffer`, un déploiement qui échoue affiche la **phrase de récupération** d'un compte temporaire. Traite cette sortie comme un secret.

### Répétition, genèse et confirmation

Une **répétition** (dry run) montre et simule, sans signer. C'est le comportement par défaut.

| Tu tapes | Clé lue ? | Résultat |
|----------|-----------|----------|
| `--authority <adresse>` | non | répétition |
| `--keypair <fichier>` | oui | répétition |
| `--send` sans `--keypair` | non | refus |
| `--send --keypair`, réponse envoyée par un tube | oui | refus : il faut un terminal |
| `--send --keypair`, tu réponds `y` | oui | rien n'est envoyé |
| `--send --keypair`, tu tapes `devnet` | oui | signature et envoi |

Avant tout cela, le nœud doit annoncer la bonne **empreinte de genèse** (l'identifiant du premier bloc, vu à la phase 9). Cette barrière attrape les erreurs de configuration, pas un nœud malveillant.

L'adresse du nœud n'est affichée que réduite à son hôte : pour `https://node.example/?key=hidden`, le journal montre `node.example`.

### Le minimum accepté à l'emprunt

La phase 9 laissait un piège : un `min_borrow` relevé à un peu plus de la moitié d'une dette la rendait « petite », donc liquidable en entier. Désormais chaque position retient `agreed_min_borrow`, le minimum en vigueur à son dernier emprunt. Celui qui la contraint est **le plus petit** de ce montant et du minimum actuel.

Bob doit 6 440,806274 USDC, avec un Health Factor de 0,9688, et a accepté un minimum de 10. Le responsable du risque porte le minimum à 3 220,403137 :

| | Au tag de la phase 9 | Au tag de la phase 10 |
|---|----------------------|-----------------------|
| Minimum appliqué à Bob | 3 220,403137 | `min(10 ; 3 220,403137) = 10` |
| Part liquidable en un appel | 6 440,806274 | 3 220,403137 |

La suite, sans compter les intérêts :

| Moment | Minimum du pool | Accepté | Bob |
|--------|-----------------|---------|-----|
| Il emprunte 8 000 | 10 | 10 | |
| Le pool relève, il rembourse 1 000 | 8 000 | 10 | accepté, reste 7 000 |
| Il réemprunte 1 000 | 8 000 | **8 000** | il accepte le minimum du jour |
| Il veut rembourser 1 000 | 8 000 | 8 000 | refus (`DustDebtRemaining`) |
| Le pool baisse, il rembourse 7 000 | 1 000 | 8 000 | accepté, reste 1 000 |

Le pool peut assouplir ce que l'emprunteur a accepté, jamais le durcir.

### La plus grande offre, par dichotomie

Dette de 205 USDC, 2,055 SOL à 100 $, seuil 95 %, bonus 5 %, minimum 100. Le Health Factor vaut 0,952. Le close factor limite un appel à la moitié, 102,5 USDC. Mais ce montant laisserait une **miette** de collatéral : le programme refuse.

Le collatéral restant diminue quand le remboursement augmente. Il y a donc un plafond, et la **dichotomie** le trouve en coupant l'intervalle en deux :

| Essai (USDC) | Verdict | Le plafond est entre |
|--------------|---------|----------------------|
| 102,5 | miette | 0 et 102,5 |
| 51,25 | accepté | 51,25 et 102,5 |
| 76,875 | accepté | 76,875 et 102,5 |
| 89,6875 | accepté | 89,6875 et 102,5 |
| 96,09375 | miette | 89,6875 et 96,09375 |

En 27 essais, au millionième près : 95,714286. L'application retire 0,5 % (0,478571) et propose 95,235715. Le programme n'est pas modifié : chaque liquidateur choisit son montant.

## 3. Lecture commentée des passages clés

Les passages 1 et 2 donnent la réponse de l'exercice 19, le passage 4 celle de l'exercice 18. Fais les d'abord si tu veux écrire sans modèle.

### Passage 1 : les barrières

Fichier `app/scripts/ops/guard.ts`, lignes 10 à 56.

| Lignes | Rôle | Pourquoi |
|--------|------|----------|
| 11 à 20 | Lire le fichier de déploiement, puis juger la genèse | Un nœud mal choisi est écarté d'emblée |
| 22 à 34 | `parseKeypair` : un message fixe | Un fichier désigné par erreur peut contenir un secret |
| 26 à 30 | L'erreur de `JSON.parse` est remplacée | La sienne peut citer le texte |
| 37 à 39 | La clé reste en mémoire | Elle n'est pas écrite ailleurs |
| 41 à 43 | La réponse doit être le nom du réseau | `yes` s'écrit par réflexe |
| 49 | Pas de terminal, pas d'envoi | Un script ne consent pas |

### Passage 2 : le déroulement

Fichier `app/scripts/ops/run.ts`, lignes 31 à 67.

```ts
for (const step of input.independent ? steps : steps.slice(0, 1)) {
```

| Lignes | Étape |
|--------|-------|
| 32 à 36 | Afficher réseau (hôte seul), signataire et étapes |
| 38 à 44 | Simuler tout, ou la première seulement si les suivantes s'appuient sur elle |
| 45 à 48 | Sans `--send`, s'arrêter |
| 49 à 52 | Demander la confirmation, **après** la simulation |
| 55 à 59 | Envoyer dans l'ordre |
| 60 à 64 | En cas d'échec : donner la signature incertaine, compter ce qui est passé, s'arrêter |

Une suite de transactions n'est pas atomique : un marché créé à moitié reste à moitié.

### Passage 3 : le minimum dans le programme

Fichiers `programs/solend/src/state/borrow.rs` (lignes 21 à 27) et `state/loan.rs` (lignes 42, 43 et 57 à 62).

```rust
pub fn minimum_debt(&self, pool_minimum: u64) -> u64 {
    self.agreed_min_borrow.min(pool_minimum)
}
```

* `loan.rs` 42 : un emprunt doit atteindre le minimum **actuel**.
* Ligne 43 : puis la position le retient. Seul un emprunt, signé par le propriétaire, écrit ce champ après l'ouverture (`instructions/borrow_position.rs`, ligne 39, le met à zéro).
* Lignes 57 à 62 : le remboursement utilise le minimum applicable, et laisse diminuer une dette déjà dessous.
* `instructions/liquidation.rs`, lignes 130 à 132 : la liquidation reçoit le même.

La position grossit de 8 octets. Le changement a été fait avant tout déploiement, il n'y a donc aucun compte à migrer.

### Passage 4 : la recherche de l'offre

Fichier `app/src/math/liquidation.ts`, lignes 63 à 76.

| Lignes | Étape | Pourquoi |
|--------|-------|----------|
| 65 et 66 | Demander tout, rendre si ce n'est pas une miette | Le cas courant ne cherche rien |
| 68 et 69 | Bornes : 0 accepté, la dette refusée | Sous le close factor, offrir la dette revient à offrir la moitié |
| 70 à 74 | Couper en deux jusqu'à des bornes voisines | Une trentaine de devis au lieu de millions |
| 75 | Retirer 0,5 % et refaire le devis | Le prix peut bouger avant l'exécution |

Le calcul reste hors de la chaîne. Le réduire dans le programme aurait ajouté du calcul et changé le sens de `max_repay` (ADR 0012).

### Passage 5 : la boucle des prix

Fichier `app/scripts/ops/main.ts`, lignes 214 à 230.

La première republication passe par la confirmation (ligne 214). La boucle répond ensuite `true` à la place de la personne (ligne 227) : une seule confirmation couvre tout, jusqu'à Ctrl+C, et la ligne 212 le dit avant. Regarde aussi la ligne 219, hors du `catch` de la ligne 229 : voir plus bas.

Dans le même fichier, les lignes 77 à 81 choisissent le signataire, et les lignes 191 à 194 n'écrivent le fichier de déploiement que si **toutes** les transactions sont passées.

## 4. Erreurs et failles possibles

Pour ce guide, sur une copie du tag : 171 tests web et 173 tests Rust passent, ces derniers avec les binaires déjà présents dans `target/deploy`. **Mutation** : l'erreur a été introduite dans la copie et le test cité a échoué. **Lecture** : la correspondance vient de la lecture du test, le programme n'ayant pas été recompilé. Les parcours dans le navigateur (e2e) et les tests Python n'ont pas été relancés.

### Ce qu'un test détecte

| Erreur | Test | Preuve |
|--------|------|--------|
| La répétition envoie, ou affiche toute l'adresse RPC | `signs nothing unless sending was asked for` | Mutation |
| La réponse de la personne est ignorée | `signs nothing without the confirmation of a person` | Mutation |
| `yes` vaut confirmation | `accepts only the name of the cluster as a confirmation` | Mutation |
| L'erreur de clé cite le contenu | `refuses another content without repeating it` | Mutation |
| `pause` ajoute des drapeaux au lieu de les remplacer | `replaces the flags of the named pool` | Mutation |
| Un montant dépasse 64 bits | `refuses an amount beyond 64 bits` | Mutation |
| L'export oublie les intérêts | `lists debts in token units with the interest owed at the time of the read` | Mutation |
| L'export oublie la date de la dernière baisse de seuil | `writes the on chain parameters in the shape of the contract` | Mutation |
| L'offre maximale perd sa recherche ou sa marge | `offers less when everything would leave a crumb, with room for the price to move` | Mutation |
| Un refus avant diffusion passe pour un envoi incertain | `has nothing to follow when the node refused it before sending` | Mutation |
| Les bornes `>=` et `<` des deux règles de liquidation | `a_debt_of_exactly_the_minimum_is_a_small_debt`, `the_collateral_left_may_buy_exactly_the_minimum` | Mutation |
| Un minimum relevé ouvre ou bloque une dette | `a_minimum_raised_up_to_a_debt_does_not_open_the_whole_of_it`, `a_minimum_raised_up_to_a_debt_leaves_it_free_to_shrink` | Lecture |
| Un nouvel emprunt ne met pas à jour le minimum accepté | `borrowing_again_accepts_the_minimum_of_the_day` | Lecture |
| Une baisse du minimum n'aide pas les dettes ouvertes | `a_lowered_minimum_helps_open_debts_at_once` | Lecture |

### Ce qu'aucun test web ne détecte

> **Mise à jour après le tag.** `app/tests/ops-guards.test.ts` couvre maintenant les quatre premières lignes du tableau ci dessous, le choix du signataire, `minimumDebt` et la lecture du minimum accepté. Les vues et la ligne de commande `main.ts` restaient alors sans test. Depuis, les commandes sont passées dans `app/scripts/ops/cli.ts`, testées par `app/tests/ops-cli.test.ts` et `app/e2e/cli.spec.ts`, et `app/e2e/minimum.spec.ts` couvre le minimum accepté dans les vues.

Chaque erreur ci dessous a été introduite : **les 171 tests web passaient toujours**.

| Erreur introduite | Conséquence |
|-------------------|-------------|
| `run.ts` n'affiche plus la signature incertaine | Risque d'envoyer deux fois |
| `run.ts` continue après un échec | Des étapes sont envoyées sur une base manquante |
| `guard.ts` n'exige plus de terminal | Un tube peut répondre `devnet` |
| `guard.ts` ne juge plus la genèse | `assertAllowedGenesis` reste testée, son branchement ici non |
| `main.ts` : `--send` accepté sans clé, fichier écrit après un marché partiel, intervalle sans plancher | La ligne de commande n'est importée par aucun test |
| `minimumDebt` (`app/src/math/debt.ts`) rend le minimum du pool | L'application juge avec le mauvais minimum |
| Même erreur dans `Liquidations.tsx` ou `Borrow.tsx`, ou minimum accepté lu comme zéro (`positions.ts`) | Même effet. Le programme reste l'autorité |

Le guide d'exploitation dit les commandes couvertes par des tests navigateur. À la lecture, `app/e2e/ops.spec.ts` (lignes 13 à 18) importe leurs **modules**, pas `main.ts` : les options, la saisie au terminal et l'écriture des fichiers n'y passent pas.

### Limites constatées au tag

> **Mise à jour après le tag.** Les points sur la boucle des prix, la lecture de `risk-update` et `--pool ""` sont corrigés, chacun avec un test d'abord rouge. `--every` est borné entre 30 et 240 secondes. Le commentaire de la marge dit désormais ce qu'elle absorbe vraiment. La boucle est passée dans `app/scripts/ops/prices.ts`. Les numéros de ligne de ce guide restent ceux du tag.

* **Une lecture ratée arrête la boucle des prix.** `fetchMarket` et `priceStep` (`main.ts`, ligne 219) ne sont protégés par aucun `catch` dans la boucle : l'erreur remonte à la ligne 248 et le programme sort. Cinq minutes plus tard, les prix sont périmés : ni emprunt, ni retrait de collatéral avec une dette, ni liquidation. Constat de **lecture**, non reproduit (il faudrait signer). Surveille ce terminal.
* **La marge de 0,5 % tolère moins de baisse qu'elle ne le suggère.** Dans l'exemple, l'offre 95,235715 passe à 99,76 $ et devient une miette à 99,75 $ (vérifié sur la copie). La marge porte sur l'offre (0,48 USDC), la baisse sur tout le collatéral (environ 196 USDC après bonus). La transaction échoue alors, sans perte de fonds hors frais.
* **`risk-update` lit moins strictement que le schéma.** Il accepte un `version` différent de 1 et deux entrées pour le même pool (vérifié sur la copie). Relis la liste des changements affichée.
* **`--pool ""` vise tous les pools** (vérifié sur la copie), par exemple si une variable du shell est vide.
* **Le minimum accepté ne ferme pas tout.** Une dette réduite pendant une baisse du minimum, puis dépassée quand il remonte, peut encore finir avec une miette (ADR 0012).

Non vérifié : rien n'a tourné sur Devnet, la reprise d'un déploiement interrompu non plus. Aucun portefeuille d'extension réel n'a été essayé.

## 5. À retenir

1. Sur un réseau public, taper une commande ne doit pas suffire : répétition par défaut, option d'envoi, clé nommée, mot tapé.
2. Un programme immobilise un rent proportionnel à sa taille, et sa mise à jour en demande autant pendant l'opération.
3. Un paramètre modifiable après coup ne doit pas durcir ce qu'un utilisateur a accepté.
4. Quand une règle fait refuser les grands montants, une dichotomie hors chaîne trouve le plus grand montant admis, sans changer le programme.
5. Tester les modules ne teste pas le point d'entrée qui les assemble. Écris ce qui n'a ni test ni essai réel.

## 6. Questions d'auto évaluation

1. Ton portefeuille Devnet contient 2 SOL. Tu déploies les deux programmes et crées le marché. Peux tu mettre `solend` à jour ?
2. Bob doit 500 USDC, minimum accepté 10. Le pool passe à 400. Il rembourse 200, emprunte 100, puis veut rembourser 50. Que se passe t il à chaque étape, sans intérêts ?
3. Tu lances `pause --block all --keypair k.json --send` en redirigeant vers la commande un fichier qui contient `devnet`. Résultat ? Quel test protège cette règle ?
4. Un pool ne bloque que les dépôts. Tu lances `pause --block borrow` sur lui. Que bloque t il ensuite ?
5. Le plafond d'une offre vaut `95_714_286`. Calcule l'offre proposée. Est elle encore acceptée si SOL tombe à 99,70 $ ?

## Réponses

1. Non. Il reste environ `2 − 0,29 − 1,19 − 0,02 = 0,50` SOL, et la mise à jour en demande environ 1,19.
2. Il rembourse 200 : le minimum applicable vaut 10, il reste 300, accepté. Il emprunte 100 : la dette atteint 400, le minimum actuel, accepté, et il retient 400. Rembourser 50 laisserait 350, sous 400, alors que la dette l'atteignait : refus.
3. La simulation a lieu, puis `Sending needs a person at a terminal.` : l'entrée n'est pas un terminal. Aucun test automatique ne protège cette ligne.
4. Seulement l'emprunt : `--block` décrit l'état voulu en entier, les dépôts rouvrent. Pour garder les deux : `--block deposit,borrow`.
5. `95_714_286 × 50 / 10_000 = 478_571` (vers le bas), donc `95_235_715`. À 99,70 $ elle laisse une miette : la tolérance s'arrête entre 99,76 et 99,75 $.
