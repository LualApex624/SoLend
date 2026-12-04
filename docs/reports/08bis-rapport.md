# Rapport de la phase 8 bis : interface web

## Fait

* Application dans `app/` : React 19, Vite, Tailwind, `@solana/kit`, clients générés par Codama depuis les IDL.
* Quatre vues : marchés (dépôt, retrait, courbe de taux), emprunt (collatéral, emprunt, remboursement, Health Factor, repère de prix), liquidations, risque (exposition calculée en direct, rapport du moteur, paramètres proposés).
* Chaque action suit le même chemin : contrôle du montant, simulation, récapitulatif, signature.
* Portefeuilles au standard Wallet Standard. En local, un portefeuille de test temporaire, gardé en mémoire seulement.
* `pnpm localnet` : validateur local, marché de démonstration, robinet de test limité à cette machine.
* Le mainnet est refusé par la configuration et par l'empreinte de genèse du nœud.

## Tests

| Commande (dossier `app/`) | Résultat |
|---------------------------|----------|
| `pnpm test` (calculs, formats, erreurs, décodage, limite de calcul) | 114 tests, 114 réussis |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | réussis |
| `pnpm e2e` (Chromium, programmes réels sur validateur local) | 8 parcours, 8 réussis |
| Accessibilité automatique (axe) sur les 4 vues, clair et sombre | aucune violation détectée |
| Palette des graphiques (validateur du skill `dataviz`) | réussie en clair et en sombre avec `#0d9488` |

Vérification manuelle dans le navigateur, en local : dépôt, ajout de collatéral, emprunt (Health Factor 1,59), baisse du prix de test, liquidation (7 500 tUSDC remboursés contre 65,6 tSOL), vues risque et mobile, thèmes clair et sombre. Aucune transaction n'a été envoyée vers Devnet ou le mainnet.

## Défaut trouvé et corrigé : budget de calcul

Un retrait échouait environ une fois sur six avec « budget de calcul dépassé ». Mesure : simulé dans la seconde de la dernière mise à jour du pool, il coûte 25 393 unités (aucun intérêt à calculer). Exécuté plus tard, de 34 237 (une seconde après) à 34 430 unités (neuf secondes après), soit au moins 35 % de plus, au delà de la marge d'environ 10 % de la bibliothèque. La limite posée est désormais `estimation × 1,15 + 40 000` (`app/src/chain/send.ts`). Test de non régression dans `app/tests/send.test.ts`, puis 20 répétitions du parcours sans échec. Sans frais de priorité, cette marge ne coûte rien.

Autres défauts corrigés pendant les essais : le bouton Max écrivait un montant périmé après quelques secondes d'intérêts (un remboursement total devenait un reste interdit), un changement de vue provoquait une page blanche, et la colonne d'action débordait sur téléphone.

## Audit de l'interface

Les motifs interdits par ton cahier des charges (police à mot en italique, surtitres en capitales, sections numérotées, fonds crème, halos flous, apparitions au défilement, tirets de ponctuation, mots creux) ont été cherchés dans les sources : aucun trouvé. La revue selon les « Web Interface Guidelines » a relevé les points suivants, corrigés :

| Fichier et ligne | Problème | Correction |
|------------------|----------|------------|
| `app/src/ui/TransactionForm.tsx:122` | focus du champ à peine visible | contour de 2 px autour du champ |
| `app/src/ui/TransactionForm.tsx:88` | erreur sans retour au champ | le champ reprend le focus |
| `app/src/ui/TransactionForm.tsx:126` | champ sans `name` | ajouté (aussi `Liquidations.tsx:254`) |
| `app/src/ui/TransactionForm.tsx:71` | récapitulatif conservé après changement de portefeuille | il disparaît |
| `app/src/ui/charts/RateCurve.tsx:49` | le graphique bloquait le défilement tactile | `touch-pan-y` |
| `app/src/ui/charts/PriceRuler.tsx:45` | légende coupée sur deux lignes | libellés raccourcis |
| `app/src/ui/primitives.tsx:77` | quatre actions mal réparties | grille de deux colonnes |
| `app/src/ui/views/Risk.tsx:19` | dates brutes | `Intl.DateTimeFormat` |
| `app/src/ui/views/Liquidations.tsx:43` | apostrophe droite | apostrophe typographique |
| `app/src/ui/App.tsx:138` | nom du produit traduisible | `translate="no"` |
| `app/src/app.css:72` | couleur de surbrillance tactile par défaut | choisie explicitement |

Écarts assumés : titres en casse de phrase plutôt qu'en casse de titre, bouton désactivé tant qu'aucun portefeuille n'est connecté (la raison est écrite dessous), choix du pool non conservé dans l'URL, liste des positions non virtualisée.

## Diagrammes mis à jour

`workflow/05` (nouveau diagramme « Une action dans l'application ») et `workflow/07` (l'application lit les positions en direct ; les exports du moteur de risque restent à écrire).

## Limites

* Aucun portefeuille d'extension réel (Phantom, Solflare) n'a été essayé : seul le signataire temporaire l'a été. À vérifier avant le déploiement Devnet.
* Les tests axe couvrent une partie seulement de l'accessibilité ; aucun essai avec un lecteur d'écran.
* Le validateur local écoute sur toutes les interfaces réseau (ports 8899, 8900, 9900) : `solana-test-validator` 4.1.2 n'offre pas d'option pour le limiter. Une machine du même réseau local pourrait l'atteindre si le pare-feu le permet. Il ne contient que des jetons sans valeur.
* Les parcours navigateur ne tournent pas dans la CI (il faudrait un validateur). Le job web de la CI n'a jamais été exécuté.
* La liste des positions lit tous les comptes du programme : convenable en Devnet, pas à grande échelle.

## Suite

Phase 9 : revue de sécurité.
