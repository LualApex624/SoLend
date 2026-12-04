# User stories

Priorités : **P1** indispensable, **P2** importante, **P3** confort.

## Administrateur

### US-01 : créer un marché (P1)
En tant qu'administrateur, je veux créer un marché pour regrouper des pools sous mes règles.
* **Given** un portefeuille avec assez de SOL
* **When** j'appelle `initialize_market` avec un responsable du risque et un programme d'oracle non nul
* **Then** le marché existe, je suis `admin`, le programme d'oracle ne pourra plus changer

### US-02 : ajouter un pool (P1)
* **Given** un marché dont je suis `admin` et un mint SPL Token de 12 décimales au plus
* **When** j'appelle `initialize_pool` avec des paramètres dans les bornes
* **Then** le pool et ses deux coffres existent, l'index vaut 1,0
* **Given** des paramètres hors bornes ou un appelant qui n'est pas `admin`
* **When** j'appelle `initialize_pool`
* **Then** la transaction échoue avec une erreur nommée

### US-03 : gérer les rôles et la pause (P2)
* **Given** je suis `admin`
* **When** je propose un nouvel administrateur et qu'il accepte
* **Then** il devient `admin`, et pas avant son acceptation
* **Given** un pool en pause d'emprunt
* **When** un emprunteur appelle `borrow`
* **Then** c'est refusé, mais `repay` et `liquidate` restent possibles

### US-04 : encaisser les réserves (P3)
* **Given** des réserves accumulées et des liquidités disponibles
* **When** j'appelle `collect_reserves`
* **Then** je reçois au plus le minimum des réserves et des liquidités, et la valeur des parts ne change pas

## Prêteur

### US-05 : déposer (P1)
* **Given** un pool actif et un solde suffisant
* **When** je dépose un montant avec un minimum de parts attendu
* **Then** mes parts augmentent selon le prix courant et les liquidités du pool augmentent
* **Given** un dépôt qui dépasserait `supply_cap`, donnerait zéro part ou moins que le minimum
* **When** je dépose
* **Then** c'est refusé et rien ne bouge

### US-06 : retirer (P1)
* **Given** des parts et des liquidités suffisantes
* **When** je retire des parts
* **Then** je reçois leur valeur arrondie vers le bas, intérêts compris
* **Given** un pool dont les fonds sont presque tous prêtés
* **When** je demande plus que les liquidités disponibles
* **Then** c'est refusé avec l'erreur de liquidités insuffisantes

### US-07 : être protégé contre la manipulation du prix des parts (P1)
* **Given** un pool vide dans lequel quelqu'un envoie des tokens directement au coffre
* **When** je dépose ensuite
* **Then** mes parts sont les mêmes que sans ce don

### US-08 : suivre mon rendement (P2)
* **Given** une position de prêteur
* **When** j'ouvre l'application
* **Then** je vois la valeur actuelle de mes parts, le taux prêteur et l'utilisation

## Emprunteur

### US-09 : déposer un collatéral (P1)
* **Given** une position ouverte sur une paire de pools
* **When** je dépose un collatéral sous `collateral_cap`
* **Then** il est conservé dans le coffre et ma capacité d'emprunt augmente

### US-10 : emprunter (P1)
* **Given** un collatéral, un prix frais et précis, des liquidités
* **When** j'emprunte un montant sous ma capacité
* **Then** je reçois les tokens et ma dette est enregistrée avec l'index courant
* **Given** un prix périmé, trop incertain, ou un montant au-dessus du LTV, du `borrow_cap` ou sous `min_borrow`
* **When** j'emprunte
* **Then** c'est refusé avec l'erreur correspondante

### US-11 : rembourser (P1)
* **Given** une dette
* **When** je rembourse une partie ou le tout
* **Then** ma dette baisse, même si l'oracle est en panne ou le pool en pause
* **Given** un `min_borrow` relevé après mon emprunt
* **When** je rembourse une partie, en laissant au moins le minimum accepté à l'emprunt
* **Then** c'est accepté

### US-12 : retirer mon collatéral et fermer (P1)
* **Given** une dette
* **When** je retire du collatéral
* **Then** c'est accepté seulement si la dette reste sous le LTV
* **Given** aucune dette
* **When** je retire tout puis ferme la position
* **Then** aucun prix n'est exigé et je récupère le rent

### US-13 : connaître ma santé (P1)
* **Given** une position avec dette
* **When** j'ouvre l'application
* **Then** je vois le Health Factor, le prix de liquidation et un avertissement clair près du seuil

## Liquidateur

### US-14 : trouver les positions liquidables (P2)
* **Given** des positions ouvertes
* **When** j'affiche la liste
* **Then** je vois celles dont le HF est inférieur à 1, avec le montant remboursable et le collatéral attendu

### US-15 : liquider (P1)
* **Given** une position avec `HF < 1` et des prix valides
* **When** j'appelle `liquidate` avec un maximum à rembourser et un minimum de collatéral
* **Then** je paie au plus le maximum autorisé et je reçois le collatéral avec bonus
* **Given** une position saine, ou un résultat sous mon minimum de collatéral
* **When** j'appelle `liquidate`
* **Then** c'est refusé
* **Given** un montant qui laisserait une miette de collatéral sous une dette impayable
* **When** j'appelle `liquidate`
* **Then** c'est refusé avec `DustCollateralRemaining`, et l'application propose au plus un montant que le programme accepte

### US-16 : solder une position insolvable (P1)
* **Given** une position dont le collatéral vaut moins que la dette augmentée du bonus
* **When** je liquide tout le collatéral
* **Then** je ne paie que ce qu'il vaut, la dette restante est effacée et signalée

## Analyste risque

### US-17 : mesurer le risque d'un actif (P2)
* **Given** un historique de prix
* **When** je lance le moteur
* **Then** j'obtiens volatilité, maximum drawdown, corrélations et une note de risque, avec la source des données indiquée

### US-18 : simuler un choc (P2)
* **Given** un instantané des positions
* **When** je lance un stress test
* **Then** je vois les positions liquidables, la dette exposée et la perte potentielle

### US-19 : proposer et appliquer des paramètres (P2)
* **Given** une proposition produite par le moteur et conforme au schéma
* **When** je la relis et la signe avec la clé `risk_authority`
* **Then** le programme l'applique seulement si elle respecte les bornes
