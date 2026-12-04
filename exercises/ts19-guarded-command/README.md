# Exercice 19 : les garde-fous avant la signature

Phase 10. Difficulté : moyenne. Durée : environ 40 minutes.

## Objectif

Écrire ce qui sépare une commande d'administration d'une signature : le bon réseau, une clé lue sans fuite, une répétition par défaut et une personne qui tape le nom du réseau.

## Énoncé

L'administrateur d'un marché lance des commandes qui peuvent changer des paramètres ou bloquer des pools. Taper la commande ne doit **jamais** suffire à envoyer une transaction. Le réseau, le terminal et le journal sont simulés par des objets que les tests te passent : aucun réseau n'est contacté, aucune clé n'existe.

Écris deux fonctions.

### 1. `parseKeypair`

Le contenu doit être une liste JSON d'exactement 64 entiers entre 0 et 255. Tu rends ces octets dans un `Uint8Array`.

Tout autre contenu lève une erreur dont le message est exactement `KEYPAIR_REFUSAL`. L'erreur ne doit rien répéter du contenu, ni dans son message ni dans sa propriété `cause` : le fichier désigné par erreur peut contenir un secret écrit autrement.

### 2. `runCommand`

Dans cet ordre :

1. demande l'empreinte de genèse (`network.genesisHash()`) et refuse, par une erreur portant le message indiqué, **avant** toute autre action :

| Cas | Message |
|-----|---------|
| le nœud sert le mainnet, quel que soit `cluster` | `MAINNET_REFUSAL` |
| `cluster` vaut `devnet` et l'empreinte n'est pas celle de Devnet | `NOT_DEVNET_REFUSAL` |
| `cluster` vaut `localnet` et l'empreinte est celle de Devnet ou du testnet | `PUBLIC_REFUSAL` |

2. écris en **première ligne** du journal `Network: <cluster> (<hôte>)`. De l'adresse RPC, seul l'hôte (avec son port) apparaît ;
3. simule : **toutes** les étapes si elles sont indépendantes, sinon **seulement la première**. Un refus de la simulation remonte tel quel ;
4. si `send` est faux, écris `DRY_RUN` et rends une liste vide ;
5. sinon, si le terminal n'est pas interactif, lève une erreur `NEEDS_PERSON`. Sinon, pose la question `Type <cluster> to sign and send: ` (avec l'espace final). La réponse, débarrassée des blancs autour, doit être exactement le nom du réseau. Sinon, écris `NOT_CONFIRMED` et rends une liste vide ;
6. envoie les étapes dans l'ordre et rends leurs signatures.

Quand un envoi échoue, rien d'autre n'est envoyé et **la même erreur** remonte. Avant cela, le journal reçoit :

* si l'erreur est un `SendFailure` qui porte une signature : `This transaction may still go through: <signature>` ;
* dans tous les cas : `Stopped at "<étape>". <n> transaction(s) before it are on chain.`

Tu peux ajouter d'autres lignes au journal après la première. `DRY_RUN` et `NOT_CONFIRMED` doivent toutefois rester la dernière ligne quand ils s'appliquent.

### Un exemple

Trois étapes indépendantes, `send` vrai, la personne tape `devnet`, le deuxième envoi perd sa confirmation :

```
genèse            lue, c'est Devnet
journal           Network: devnet (node.example:8443)
simulations       First, Second, Third
question          Type devnet to sign and send:
envoi First       réussi
envoi Second      échec, signature connue
journal           This transaction may still go through: ...
journal           Stopped at "Second". 1 transaction(s) before it are on chain.
envoi Third       n'a pas lieu
```

## La signature

Dans `guarded-command.ts` :

```ts
export function parseKeypair(content: string): Uint8Array {
  throw new Error("write your answer here");
}

export async function runCommand(command: Command): Promise<string[]> {
  throw new Error("write your answer here");
}
```

Les types, les messages, les empreintes et la classe `SendFailure` sont fournis dans le même fichier.

## Autorisé et interdit

| Autorisé | Interdit |
|----------|----------|
| `JSON.parse`, `Number.isInteger`, `new URL()` | tout import depuis `app/`, toute bibliothèque |
| des fonctions auxiliaires dans ton fichier | lire un fichier de clé, contacter un réseau |
| les constantes et la classe fournies | afficher le contenu reçu par `parseKeypair` |

## Lancer les tests

Depuis la racine du dépôt, avec Node 22.18 ou plus récent (il lit le TypeScript sans compilation ni installation) :

```bash
node --test exercises/ts19-guarded-command/guarded-command.test.ts
```

Au départ, les 15 tests échouent avec `write your answer here`. Modifie seulement `guarded-command.ts`. Node retire les types sans les vérifier : une erreur de type n'arrête pas les tests.

## Indices

<details>
<summary>Indice 1 : le message de <code>JSON.parse</code></summary>

Quand le texte n'est pas du JSON, l'erreur de `JSON.parse` en cite souvent un morceau. Attrape la, puis lance ta propre erreur sans lui attacher la première. Après la lecture, vérifie trois choses : c'est un tableau, sa longueur, et chacune de ses valeurs (une chaîne `"1"` n'est pas un octet).

</details>

<details>
<summary>Indice 2 : du moins cher au plus grave</summary>

Chaque barrière se place avant ce qu'elle protège : la genèse avant tout, la simulation avant la question, la question avant le premier envoi. Pour les réseaux, juge le mainnet à part, puis chaque valeur de `cluster` avec sa propre règle : l'une est une liste de ce qui est permis, l'autre une liste de ce qui est interdit. Un objet `URL` a une propriété qui rend l'hôte et le port, sans le chemin ni la requête.

</details>

<details>
<summary>Indice 3 : la boucle d'envoi</summary>

Garde les signatures dans un tableau : sa longueur donne le nombre d'envois réussis. Entoure **chaque** envoi d'un `try`. Dans le `catch`, écris les lignes puis relance l'erreur reçue, sans en créer une autre. Pour reconnaître un `SendFailure`, `instanceof` suffit.

</details>

## Où voir la solution de l'application

Après ton essai (numéros de ligne relevés au tag `phase-10-devnet-ready`) :

* `app/scripts/ops/guard.ts`, lignes 11 à 56 : la connexion, la clé, la confirmation ;
* `app/scripts/ops/run.ts`, lignes 31 à 67 : le déroulement d'une commande ;
* `app/src/config/deployment.ts`, lignes 72 à 82 : les règles sur l'empreinte de genèse ;
* `app/tests/ops.test.ts`, lignes 191 à 287 : les tests de l'application.

L'application réunit ces rôles dans plusieurs fichiers et traduit l'erreur d'envoi en phrase avant de la relancer.
