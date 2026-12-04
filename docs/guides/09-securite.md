# Guide de la phase 9 : la revue de sécurité

Temps de lecture : 10 à 15 minutes. Deux exercices en Rust : [16, le minimum de dette et la miette de collatéral](../../exercises/ex16-minimum-and-crumb/README.md) et [17, trouver la vérification de compte oubliée](../../exercises/ex17-missing-account-check/README.md).

Sources : le code au tag Git `phase-9-security`, le [rapport de phase](../reports/09-rapport.md), la décision [ADR 0011](../adr/0011-minimum-after-change-and-filter-floors.md) et [SECURITY.md](../../SECURITY.md). Les numéros de ligne cités valent pour ce tag : `git show phase-9-security:programs/solend/src/state/loan.rs` affiche par exemple un fichier tel qu'il était. Le code a pu évoluer depuis. Les guides 06 et 07 et les exercices 10 et 11 décrivent les règles d'avant cette phase.

> Cette revue a été faite au sein du projet. **Ce n'est pas un audit indépendant.** SoLend ne doit détenir aucun fonds de valeur.

## 1. Objectif de la phase

Jusqu'ici, chaque phase vérifiait que les règles faisaient ce qu'on voulait. La phase 9 pose la question inverse : **que peut obtenir une personne qui essaie de détourner ces règles, et qu'est ce qui prouve qu'elle n'obtient rien ?**

Elle livre :

* dix défauts trouvés et corrigés, deux de gravité moyenne et huit faibles, avec un test écrit avant la correction ;
* `programs/solend/tests/security.rs`, 16 tests qui attaquent le programme ;
* l'ADR 0011, pour les trois règles du programme qui changent ;
* une liste écrite des risques acceptés et de ce qui n'a pas été vérifié.

```mermaid
flowchart LR
    CODE["Code de la phase 8 bis"] --> REV(["Revue avec des listes de contrôle"])
    REV -->|"défaut trouvé"| RED(["Test écrit, il échoue"])
    RED --> FIX(["Correction"])
    FIX --> GREEN["Le test passe"]
    REV -->|"attaque déjà bloquée"| ATT(["Test d'attaque"])
    REV -->|"limite conservée"| RISK[("Risques écrits")]
    ATT -.->|"on retire exprès une protection"| MUT(["Des tests doivent échouer"])
```

**Comment le lire.** De gauche à droite, les trois issues possibles de ce que la revue examine. Un défaut suit la branche « Test écrit » : on voit le test échouer avant de corriger. Une attaque déjà bloquée ne change aucune ligne du programme, mais un test fige la protection. Une limite conservée est écrite dans le rapport et dans `SECURITY.md`. La flèche pointillée n'est pas un livrable : c'est un contrôle des tests eux mêmes, fait pendant la revue sur l'accumulation des intérêts.

## 2. Les concepts

### La substitution de compte

Sur Solana, l'appelant fournit la liste des comptes d'une instruction. Un coffre est un compte de token ordinaire : n'importe qui peut en créer un autre, pour le même token. La **substitution** consiste à présenter ce sosie à la place du vrai.

Marché des tests : Alice a déposé 10 000 USDC, Bob a bloqué 100 SOL et emprunté 8 000 USDC. Le coffre contient 2 000 USDC. Bob « rembourse » 8 000 USDC vers un autre compte de token à lui.

| | Programme réel | Si la comparaison d'adresse manquait |
|---|----------------|--------------------------------------|
| Transaction | refusée (`ConstraintHasOne`) | acceptée |
| Contenu du vrai coffre | 2 000 | 2 000 |
| Liquidités notées par le pool | 2 000 | 10 000 |
| Dette de Bob | 8 000 | 0 |
| Pour Bob | rien ne change | il garde les 8 000 USDC et peut reprendre ses 100 SOL (15 000 $ à 150 $) |

La colonne de droite est un raisonnement : le programme n'a jamais eu ce défaut. La revue a ajouté les tests qui le prouvent.

### La miette de collatéral qui cache une créance perdue

Une perte n'est constatée que lorsqu'il ne reste **aucun** collatéral. 100 SOL à 50 $, dette de 6 440,806274 USDC, bonus 5 % :

```
tout le collatéral achète   = 100 × 50 / 1,05            = 4 761,904762 USDC (vers le haut)
offre de Carol              = 4 761,904761               (un millionième de moins)
SOL saisis                  = 4 761,904761 × 1,05 / 50   = 99,999999981 SOL
miette laissée              = 19 lamports, moins d'un millionième de dollar
dette laissée               = 6 440,806274 − 4 761,904761 = 1 678,901513 USDC
```

Avant la phase 9, cet appel passait. Le pool continuait de compter 1 678,90 USDC dans les avoirs des prêteurs, et les intérêts couraient dessus. Personne n'a intérêt à payer des frais pour aller chercher 19 lamports. Un prêteur qui retirait entre temps sortait sans sa part de la perte et laissait le trou aux autres.

La règle ajoutée : après une liquidation partielle, **le collatéral restant doit permettre de rembourser au moins le minimum applicable**, ici 10 USDC.

| Offre | Reste en lamports | Ce reste achète | Verdict |
|-------|-------------------|-----------------|---------|
| 4 761,904761 | 19 | 0,000001 USDC | refus (`DustCollateralRemaining`) |
| 4 751,904763 | 209 999 977 | 9,999999 USDC | refus |
| 4 751,904761 | 210 000 019 | 10,000001 USDC | accepté |
| 4 761,904762 | 0 | rien | accepté, 1 678,901512 USDC effacés |

### Le minimum relevé

`min_borrow` est la plus petite dette d'un pool. Le responsable du risque peut le changer. La liquidation traite aussi une dette d'au plus `2 × min_borrow` comme « petite », donc liquidable en entier. Bob doit 6 440,806274 USDC, son Health Factor vaut 0,9688 (SOL à 78 $), et le minimum passe de 10 à 1 000 000 USDC :

| | Avant la phase 9 | Au tag |
|---|------------------|--------|
| Minimum appliqué à Bob | 1 000 000 | 0, sa dette ne l'atteint pas |
| Dette « petite » ? | oui | non |
| Part liquidable en un appel | 6 440,806274 USDC | 3 220,403137 USDC |
| SOL saisis au plus | 86,70316138 | 43,35158069 |
| Bob rembourse 1 000 USDC | refusé | accepté |

Un **minimum applicable** est donc le minimum du pool pour une dette qui l'atteint, et zéro sinon. Un emprunt neuf doit toujours atteindre le nouveau minimum.

### Des filtres de prix qui arrêtent les liquidations

Chaque pool refuse un prix trop vieux ou trop incertain. Sans prix, ni emprunt, ni retrait de collatéral avec une dette, ni liquidation. Un réglage trop strict a donc le même effet qu'une pause des liquidations, que le programme n'offre pourtant pas.

Prix `150 ± 0,15` $, publié il y a 12 secondes. L'incertitude vaut `0,15 / 150`, soit 10 points de base (bps).

| Réglage | Permis avant ? | Exigence | Ce prix |
|---------|----------------|----------|---------|
| confiance 1 bps | oui | au plus ± 0,015 $ | refusé (`ConfidenceTooWide`) |
| confiance 50 bps (plancher) | oui | au plus ± 0,75 $ | accepté |
| âge 1 s | oui | 1 s au plus | refusé (`StalePrice`) |
| âge 30 s (plancher) | oui | 30 s au plus | accepté |

Les réglages à 1 bps et à 1 s sont désormais refusés. Les planchers ne font pas publier un oracle : un oracle en panne arrête toujours les liquidations.

### Le test par mutation

Un test qui passe ne prouve rien tant qu'on ne l'a pas vu échouer. La **mutation** introduit exprès une erreur dans une copie du code, relance les tests et attend un échec. Une erreur qui survit révèle un trou.

* Pendant la revue, l'accumulation des intérêts a été retirée dans trois instructions : 4 tests échouaient (rapport de phase).
* Pour ce guide, 29 erreurs choisies à la main ont été introduites dans une copie du tag (6 dans le calcul, 15 dans l'application web, 8 autour du moteur de risque) : 22 détectées, 7 survivantes, soit `22 / 29 = 76 %`. Ce taux ne juge que ces 29 choix.

### La politique de contenu (CSP)

La **Content Security Policy** est une consigne donnée au navigateur : d'où la page peut charger du code ou des images, et où elle peut se connecter. Elle limite les dégâts si du contenu hostile se glisse dans la page.

| Tentative dans la build | Verdict | Règle |
|-------------------------|---------|-------|
| Script chargé depuis un autre site | bloqué | `script-src 'self'` |
| Script écrit directement dans la page | bloqué | `script-src 'self'` |
| Image venue d'un autre site | bloquée | `img-src 'self' data:` |
| Requête vers `http://exemple.com` | bloquée | `connect-src` |
| Requête vers **n'importe quel** site en `https:` | permise | `connect-src` |
| Page affichée dans le cadre d'un autre site | permise tant que l'hébergeur n'envoie pas l'en tête `frame-ancestors` | une balise `meta` ne le peut pas |

Les deux dernières lignes sont des limites. L'adresse du nœud n'est connue qu'à l'exécution, d'où l'ouverture à tout `https:`.

### L'empreinte de genèse

Chaque réseau Solana a un premier bloc. Son **empreinte** (genesis hash) identifie le réseau. L'application la demande au nœud avant de s'en servir.

| Le nœud sert | Fichier `devnet` | Fichier `localnet` |
|--------------|------------------|--------------------|
| mainnet | refus | refus |
| devnet | **accepté** | refus |
| testnet | refus | refus |
| une chaîne privée | refus | **accepté** |

Avant, seul le mainnet était refusé : 6 cases sur 8 passaient. Il en reste 2. Cette barrière attrape les erreurs de configuration. Un nœud malveillant peut annoncer l'empreinte qu'il veut.

## 3. Lecture commentée des passages clés

Le passage 1 aide à résoudre l'exercice 17, les passages 2 et 3 donnent la réponse de l'exercice 16. Pour les écrire sans modèle, fais les d'abord.

### Passage 1 : les comptes d'un dépôt et d'un retrait

Fichier `programs/solend/src/instructions/lender.rs`, lignes 37 à 55.

```rust
#[account(mut, has_one = mint, has_one = liquidity_vault)]
pub pool: Box<Account<'info, Pool>>,
```

| Lignes | Vérification | Ce qu'elle empêche |
|--------|--------------|--------------------|
| 40 | `Signer` | Agir au nom d'un autre |
| 41 et 42 | `has_one` : les adresses enregistrées dans le pool sont celles présentées | Le faux mint, le faux coffre |
| 41 et 42 | Le type `Account<'info, Pool>` | Des octets écrits par un autre programme, ou un autre type de compte |
| 43 à 48 | La position est la PDA de ce pool et de ce signataire | Utiliser la position d'autrui |
| 52 et 53 | Le compte du prêteur porte le bon token | Un mélange de tokens |
| 54 | `Program<'info, Token>` | Un faux programme de token |

Pourquoi `has_one` est vital pour l'argent qui **entre** : dans `token.rs` (lignes 17 à 27), c'est le payeur qui signe le transfert. Le programme de token vérifie qu'il possède la source, pas que la destination soit le coffre du pool. Pour l'argent qui sort (lignes 39 à 55), le pool signe, et le programme de token refuserait en plus une source que le pool ne contrôle pas.

Côté test, `security.rs` fabrique des sosies (lignes 25 à 32) puis exige `ConstraintHasOne` au dépôt et au retrait (lignes 63 à 77).

### Passage 2 : le devis d'une liquidation

Fichier `crates/solend-math/src/liquidation.rs`, lignes 63 à 129.

| Lignes | Étape | Pourquoi |
|--------|-------|----------|
| 63 | Le minimum applicable est calculé une fois | Les deux règles qui suivent s'en servent |
| 64 à 75 | Offre, puis plafonnement si le collatéral manque | Comme à la phase 7 |
| 81 à 86 | Tout est saisi : le reste est la créance perdue | Aucune règle de poussière ne doit empêcher de reconnaître une perte |
| 89 à 91 | La dette restante atteint le minimum applicable | Pas de dette dérisoire |
| 93 à 95 | Le collatéral restant en achète autant | La miette |
| 105 à 111 | `binding_minimum` : le minimum ou zéro | Le minimum relevé |
| 118 et 119 | La « petite dette » se juge avec ce minimum | Le close factor reste en place |

Les lignes 145 à 161 chiffrent ce qu'achète une quantité de collatéral, en arrondissant vers le haut. La même fonction sert désormais deux fois : pour tout le collatéral, et pour ce qui en reste.

Refuser l'appel a été préféré à prendre la miette au profit du pool : le pool aurait retiré à l'emprunteur un collatéral sans contrepartie (ADR 0011). Le liquidateur doit rembourser un autre montant.

### Passage 3 : le remboursement et les planchers

Fichier `programs/solend/src/state/loan.rs`, lignes 53 à 61.

```rust
require!(
    after >= self.risk.min_borrow || before < self.risk.min_borrow,
    SolendError::DustDebtRemaining
);
```

| `before` | `after` | `min_borrow` | Verdict |
|----------|---------|--------------|---------|
| 8 000 | 7 000 | 10 | accepté |
| 8 000 | 5 | 10 | refusé |
| 8 000 | 7 000 | relevé à 1 000 000 | accepté, la dette était déjà dessous |
| 8 000 | 0 | peu importe | accepté, la condition n'est même pas évaluée (ligne 53) |

L'application reprend la règle dans `app/src/math/intents.ts` (lignes 164 à 174). Elle juge « tout rembourser » sur la dette attendue dans 60 secondes, mais le reste d'un remboursement partiel sur la dette **actuelle** (ligne 168). La transaction peut passer avant que ces intérêts existent.

Les planchers sont dans `state/config.rs` (lignes 11 à 15), appliqués aux lignes 58 à 62. L'effet des filtres est dans `oracle.rs` : l'âge aux lignes 45 à 51, la confiance aux lignes 57 à 61. Le test `price_filters_cannot_be_tightened_until_no_price_passes` (`tests/risk_config.rs`, ligne 100) essaie 29 s et 49 bps, puis accepte 30 s et 50 bps.

### Passage 4 : les deux barrières du navigateur

Fichiers `app/src/config/deployment.ts`, lignes 72 à 82, et `app/vite.config.ts`, lignes 6 à 31.

* `deployment.ts` 73 à 75 : le mainnet est refusé quel que soit le fichier.
* Lignes 76 à 78 : un déploiement `devnet` exige **exactement** l'empreinte de Devnet. C'est une liste de ce qui est permis.
* Lignes 79 à 81 : un déploiement `localnet` ne peut pas exiger une empreinte précise, celle d'un validateur local n'étant pas connue à l'avance. Il refuse donc les réseaux publics connus. Les lignes 42 à 47 exigent en plus des adresses sur cette machine.
* `app/src/ui/App.tsx` 33 : le branchement, avec le réseau lu dans le fichier.
* `vite.config.ts` 7 à 18 : la politique. Lignes 21 à 31 : une balise ajoutée en tête de page.
* Ligne 23 : `apply: "build"`. Le serveur de développement n'a **pas** de politique, car il dépend d'un script écrit dans la page.

### Passage 5 : un envoi dont on ignore l'issue

Fichiers `app/src/chain/errors.ts`, lignes 53 à 63, et `app/src/ui/TransactionForm.tsx`, lignes 106 à 113 et 198 à 205.

Bob signe un remboursement, puis la confirmation échoue. La transaction peut quand même passer. Sans signature affichée, il recommence, et risque de rembourser deux fois.

| Lignes de `errors.ts` | Question | Réponse |
|-----------------------|----------|---------|
| 54 | L'erreur vient elle de l'envoi ? | Sinon rien à suivre |
| 55 à 60 | Un programme a t il refusé, ou le nœud avant diffusion ? | Alors l'issue est connue |
| 61 et 62 | Une signature existe t elle ? | On la rend, sinon `null` |

À l'écran, la phrase « It was signed and may still go through » demande de vérifier les soldes avant de réessayer (ligne 201 de `TransactionForm.tsx`).

## 4. Erreurs et failles possibles

Sur une copie du tag, 166 tests Rust (avec le binaire du programme déjà présent dans `target/deploy`), 137 tests web et 110 tests Python passent. **Mutation** : pour ce guide, l'erreur a été introduite dans la copie et le test cité a échoué. **Lecture** : la correspondance vient de la lecture du test. Les mutations du programme lui même n'ont pas été rejouées (il faudrait le recompiler), ni les parcours dans le navigateur (e2e).

### Les défauts corrigés

| Erreur ou faille | Test qui la détecte | Preuve |
|------------------|---------------------|--------|
| Une miette cache une créance perdue | `bad_debt_cannot_be_kept_alive_by_a_crumb_of_collateral`, `the_collateral_left_under_bad_debt_must_still_buy_the_minimum` (calcul) | Mutation |
| Arrondir vers le bas la dette qu'achète le collatéral | `when_collateral_runs_out_the_rest_is_bad_debt` | Mutation |
| Un minimum relevé ouvre la dette entière | `a_raised_minimum_does_not_open_a_debt_to_full_liquidation`, `a_debt_below_a_raised_minimum_can_still_be_partly_liquidated` (calcul) | Mutation |
| Un minimum relevé bloque les remboursements partiels | `a_raised_minimum_never_blocks_a_partial_repayment` (`tests/borrowing.rs`) | Lecture |
| Des filtres de prix trop stricts | `price_filters_cannot_be_tightened_until_no_price_passes` | Lecture |
| Le schéma ou le programme change un plancher seul | `test_price_filters_below_the_program_floors_are_refused`, `test_the_price_filter_limits_of_the_schema_match_the_program` | Mutation |
| Un fichier `devnet` accepte une autre chaîne | `accepts only devnet behind a devnet deployment` | Mutation |
| Un fichier `localnet` accepte un réseau public | `accepts only a private chain behind a localnet deployment` | Mutation |
| Build sans politique de contenu | e2e `ships a content policy that only runs its own scripts` | Lecture |
| Signature perdue après un envoi incertain | `keeps the signature of a transaction that may still land` | Mutation |
| Remboursement partiel jugé sur la dette future | `judges what is left on the debt as it is now, not on the interest to come` | Mutation |
| SOL manquant annoncé comme token manquant | `recognises a balance that is too small, whether in tokens or in SOL` | Mutation |
| `apply` ne date pas sa baisse de seuil | `test_a_decrease_is_dated_so_a_rerun_on_its_own_output_waits` | Mutation |
| `apply` n'avertit pas des positions atteintes | `test_a_decrease_says_which_healthy_positions_it_opens_to_liquidation`, `test_apply_warns_that_a_lower_threshold_reaches_open_positions` | Mutation |
| Série hebdomadaire ou colonne en double acceptée | `test_unusable_csv_is_refused` | Mutation |
| Entier géant qui fait planter le moteur | `test_an_amount_that_is_not_a_finite_number_is_refused` | Mutation |
| Propriétaire d'un compte non vérifié par l'application (trou signalé au guide 08 bis) | `is refused when another program owns it` | Mutation |
| Limite de calcul non branchée (même origine) | `sets the limit computed here on what it sends` | Mutation |

La règle de la miette et le minimum applicable existent aussi dans le miroir de l'application. Leur retrait y fait échouer `app/tests/math.test.ts` (mutation).

### Les attaques déjà bloquées

Tests de `programs/solend/tests/security.rs`, preuve par lecture.

| Attaque | Test |
|---------|------|
| Faux coffre au dépôt, au retrait, à l'emprunt, au remboursement | `lender_actions_refuse_a_look_alike_vault`, `borrowing_and_repaying_refuse_a_look_alike_vault` |
| Faux coffre de collatéral, ou en liquidation | `collateral_moves_only_through_the_pool_vault`, `liquidation_refuses_a_look_alike_vault_on_either_side` |
| Un autre marché à la place du bon | `another_market_cannot_stand_in_for_the_pools_own` |
| Réinitialiser un marché pour changer son responsable | `a_market_cannot_be_initialized_twice` |
| Ouvrir un pool avec un mint Token 2022 | `a_token_2022_mint_cannot_open_a_pool` |
| Collecter les réserves sans être admin | `strangers_cannot_collect_reserves` |
| Profiter d'intérêts pas encore comptés | `borrowing_brings_the_pool_up_to_date_first`, `liquidation_counts_the_interest_nobody_had_booked`, `a_new_rate_model_does_not_rewrite_the_past` |

### Les trous trouvés par mutation

Les 7 erreurs survivantes, introduites une par une :

* `binding_minimum` écrit avec `>` au lieu de `>=` : les tests du calcul restent verts. L'exercice 16 couvre cette borne ;
* la règle de la miette écrite avec `<=` au lieu de `<` : même constat, même exercice ;
* `App.tsx` passe toujours `"localnet"` à `assertAllowedGenesis` : les 137 tests web passent ;
* `Borrow.tsx` passe la dette future comme `debtNow` : les 137 passent ;
* `unsettledSignature` ignore le refus avant diffusion (`preflightData`) : les 137 passent ;
* `TransactionForm.tsx` n'affiche plus la signature d'un envoi incertain : les 137 passent ;
* le greffon de politique de contenu est retiré : les 137 passent. Seul le parcours e2e cité plus haut devrait le voir.

### Limites constatées au tag

Les deux premières ont été reproduites avec la fonction `quote`, sur une copie. Elles ne figurent pas parmi les risques écrits du rapport.

> **Mise à jour (phase 10).** Les deux premières limites ci dessous ont été traitées après ce tag : voir l'[ADR-0012](../adr/0012-minimum-agreed-at-borrow.md). Les deux bornes de `liquidation.rs` et le refus avant diffusion listés plus haut ont aussi reçu un test.

* **Un minimum relevé entre la moitié de la dette et la dette piège encore.** Avec la dette de Bob (6 440,806274 USDC, HF 0,9688), un minimum de 3 220,403136 laisse la moitié liquidable. À 3 220,403137, la dette devient « petite » : tout est liquidable. Si le minimum égale la dette, un remboursement partiel qui laisse moins est refusé, en liquidation comme par `Pool::repay` (ce second point vient de la lecture). Le commentaire « raising it traps nobody » (`liquidation.rs`, ligne 104) ne vaut que pour une dette passée **sous** le nouveau minimum.
* **La règle de la miette peut refuser l'offre maximale.** Dette 205 USDC, minimum 100, seuil 95 %, bonus 5 %, 2,055 SOL à 100 $ (HF 0,952). Le close factor limite l'appel à 102,5 USDC. Cette offre est refusée (`DustCollateralRemaining`), 96 aussi, mais 95 passe. Il faut rembourser **moins**, alors que l'application conseille « Repay a little more ». À la lecture de `Liquidations.tsx` (lignes 135 et 148), elle afficherait aussi « Nothing » comme montant maximal.
* **Un minimum relevé laisse revenir la miette** pour les dettes passées dessous (risque accepté par l'ADR 0011).

### Risques acceptés et non vérifiés

* Un emprunteur peut choisir le meilleur prix parmi ceux encore frais, si le pool ne fixe pas son compte de prix.
* Le close factor vaut par appel. Près d'un seuil de 95 %, une liquidation partielle peut faire baisser le Health Factor.
* Le responsable du risque peut relever le bonus immédiatement. L'autorité de mise à jour du programme et les autorités des mints sont au dessus de toutes ces règles.
* Les dépendances Rust et Python n'ont pas été auditées (`cargo-audit` et `pip-audit` absents). Aucun portefeuille d'extension réel n'a été essayé, la CI n'a jamais tourné, les événements ne sont pas testés.
* `apply` produit un fichier, mais rien ne lit la configuration sur la chaîne ni ne prépare `update_risk_config`. Prévu en phase 10.

## 5. À retenir

1. L'appelant choisit les comptes. Chacun doit être jugé : qui a signé, qui a écrit ses données, quelle adresse un autre compte impose.
2. Une règle protectrice peut se retourner : une poussière interdite sur la dette revenait par le collatéral, un minimum relevé enfermait les petits emprunteurs.
3. Un paramètre a besoin d'un plancher autant que d'un plafond quand une valeur extrême bloque une action vitale.
4. Un test vaut ce qu'il détecte. Introduis l'erreur et regarde le échouer.
5. Une revue réduit le risque, elle ne le supprime pas. Écris ce qui reste ouvert et ce qui n'a pas été regardé.

## 6. Questions d'auto évaluation

1. 10 SOL à 40 $, dette de 500 USDC, bonus 5 %, `min_borrow` 10. Le Health Factor vaut 0,64. Que deviennent les offres de 370, 378 et 400 USDC ?
2. Bob doit 300 USDC avec un Health Factor de 0,97. Le minimum passe de 10 à 1 000, ou à 200. Dans chaque cas, combien peut on liquider en un appel, et Bob peut il rembourser 150 ?
3. Un prix `150 ± 0,90` $ a été publié il y a 45 secondes. Le pool exige 30 secondes et 50 bps. Quelle erreur sort ? Et si l'âge permis passe à 60 secondes ?
4. Le fichier dit `devnet` et le nœud rend l'empreinte du testnet. Que se passait il avant la phase 9, et au tag ?
5. La mutation `>=` vers `>` survit dans `binding_minimum`. Quel cas de test la tuerait ?

## Réponses

1. Tout le collatéral achète `400 / 1,05 = 380,952381` USDC. 370 : saisie de 9,7125 SOL, il reste 0,2875 SOL qui achètent 10,952381 : accepté. 378 : il reste 0,0775 SOL qui achètent 2,952381 : refus. 400 : tout est saisi, Carol paie 380,952381 et 119,047619 sont effacés.
2. Minimum 1 000 : la dette ne l'atteint pas, la moitié est liquidable (150), et Bob rembourse librement. Minimum 200 : la dette l'atteint et vaut moins de 400, donc tout est liquidable (300). Rembourser 150 laisserait 150, sous le minimum : refus. Bob doit rendre au plus 100, ou tout.
3. `StalePrice` : l'âge est jugé avant la confiance. À 60 secondes, `0,90 / 150 = 60` bps dépasse 50 : `ConfidenceTooWide`.
4. Avant, le nœud était accepté, car seul le mainnet était refusé. Au tag, il est refusé avec un message disant que ce n'est pas Devnet.
5. Une dette **égale** au minimum, légèrement malsaine. Par exemple dette et minimum de 20 USDC, HF 0,97 : le code du tag permet de rembourser 20. La version mutée juge le minimum applicable nul, la dette n'est plus « petite » et seuls 10 sont permis.
