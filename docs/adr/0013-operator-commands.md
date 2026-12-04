# ADR-0013 : des commandes opérateur qui ne signent que sur demande

**Date** : 2026-12-04
**Statut** : acceptée

## Contexte

Les paramètres validés par le moteur de risque doivent arriver au programme « par une configuration contrôlée ». Il faut aussi créer le marché de démonstration sur Devnet, publier ses prix et pouvoir le mettre en pause. Ces gestes demandent la clé de l'administrateur.

## Décision

Une commande, `pnpm ops`, dans l'application web :

* elle réutilise les clients générés, la simulation et l'envoi de l'application ;
* sans `--send`, elle montre et simule seulement. `--authority <adresse>` permet de répéter sans lire aucune clé ;
* avec `--send`, il faut `--keypair`, la simulation doit réussir, puis une personne tape le nom du réseau dans un terminal. Un script ou un tube ne peut pas répondre ;
* le nœud doit répondre avec l'empreinte de genèse du réseau annoncé, et seul le nom d'hôte de son adresse est affiché ;
* `export` lit la chaîne et écrit les deux fichiers que le moteur de risque attend.

## En clair

Taper la commande ne suffit jamais à envoyer une transaction. Il faut l'option d'envoi, le fichier de clé et le mot `devnet` tapé à la main.

## Alternatives

| Alternative | Avantage | Pourquoi écartée |
|-------------|----------|------------------|
| Page d'administration dans l'application | Aucune clé lue par un script | Beaucoup d'interface en plus, et aucun portefeuille d'extension n'a encore été testé |
| Scripts qui prennent la clé par défaut de la machine | Moins à taper | Une clé choisie sans le dire, et un réseau qui dépend de la configuration globale |
| Signature par le moteur Python | Un seul outil | Le moteur de risque ne doit détenir aucune clé |

## Conséquences et limites

* La commande lit un fichier de clé sur le disque : à réserver à un portefeuille dédié, sur Devnet.
* La confirmation de `prices --every` vaut pour toute la boucle, qui ne fait que republier.
* Pas de signature à plusieurs.
