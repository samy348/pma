# ARTIS PMA

Logiciel clinique pour centres de PMA (procréation médicalement assistée), conçu pour Haïti et commercialisable sur plusieurs établissements.

```
web/      interface React + TypeScript + Tailwind (20 écrans, données de démo intégrées)
server/   API Node.js + Fastify + Prisma + PostgreSQL
```

**Modules reliés à l'API** : connexion, tableau de bord (adapté au rôle), agenda, patients & dossiers (création comprise), consultations (brouillon, signature, avenant), démarrage de cycle, monitoring de stimulation et déclenchement, facturation (grille tarifaire, encaissement, reçu, caisse du jour), consentements & registre de conservation, cryobanque (dépôt et sortie avec double contrôle), bloc (ponction et transfert), laboratoire d'embryologie, suivi β-hCG, journal du témoin électronique, grossesse & relais obstétrical, andrologie (spermogramme), AMP-vigilance, statistiques & qualité, staff RCP, diagnostic préimplantatoire (PGT), décongélation TEC, portail patient, rappels SMS & WhatsApp.

Tous les écrans sont désormais reliés à l'API ; les données fictives ne servent plus qu'à la version de démonstration autonome (`npm run build:single`).

## Démarrage en local

Prérequis : Node.js 20+ et PostgreSQL 16.

```bash
cd server
cp .env.example .env        # renseigner DATABASE_URL et JWT_SECRET
npm install
npm run db:migrate          # crée les tables
npm run db:seed             # clinique et comptes de démonstration
npm run dev                 # API sur http://localhost:3000, documentation sur /docs
```

```bash
cd web
npm install
npm run dev                 # interface sur http://localhost:5173 (redirige /api vers le port 3000)
```

Pour un serveur d'API sur une autre adresse : `VITE_API_URL=https://api.exemple.ht/api/v1 npm run build`.
`npm run build:single` produit une version de démonstration autonome (un seul fichier HTML, sans serveur).

Comptes de démo (mot de passe `Demo-Artis-2026`) : `admin@demo.ht`, `medecin@demo.ht`, `embryo@demo.ht`, `coord@demo.ht`, `accueil@demo.ht`, `direction@demo.ht`.

Tests (77, sur une vraie base `artis_test` réinitialisée à chaque lancement) :

```bash
cd server && npm test
```

## API (`/api/v1`) — documentée sur `/docs`

| Domaine | Points clés |
|---|---|
| Authentification | Connexion JWT (8 h), limitation à 10 essais/min, message d'erreur identique que le compte existe ou non |
| Utilisateurs | 6 rôles : ADMIN, MEDECIN, EMBRYOLOGISTE, COORDINATRICE, ACCUEIL, DIRECTION |
| Patients & dossiers | Couple, couple de femmes, femme seule, préservation · numérotation `AMP-26-0001` sans trou · pièces d'identité CIN/NIF |
| **Consultations** | Historique par dossier et par personne · constantes et IMC calculé · brouillon modifiable par son auteur · **signature = document figé** (verrou en base) · correction par avenant lié |
| Cycles | Étapes contrôlées (pas de saut) · saisie d'écho · aide au déclenchement calculée par le serveur · ponction à H+36 · **ponction** : check-list de sécurité complète, consentements signés (prise en charge, ICSI) et contrôle d'identité par témoin obligatoires · **laboratoire** : cohérence ovocytes ≥ MII ≥ 2PN, embryons notés (Gardner) et devenir · **transfert** : embryons marqués ou paillettes décongelées du dossier uniquement, justification écrite au-delà d'un embryon, contrôle d'identité, date de β-hCG calculée (J+11 blastocyste, J+14 J2/J3) · β-hCG avec temps de doublement · issue du cycle (grossesse, négatif, fausse couche, GEU, freeze-all, naissance) |
| Laboratoire | Embryons (grade, score, devenir) · cuves LN2 et relevés · paillettes (emplacement unique) |
| Grossesse | Échographies (sacs, embryons, activité cardiaque, LCC) · terme par la LCC (Robinson) ou le transfert, écart signalé · date prévue d'accouchement (transfert + 266 j − âge de l'embryon) · grossesse multiple et extra-utérine signalées · lettre de relais imprimable · issue (naissance, fausse couche, GEU) |
| Andrologie | Spermogramme comparé aux seuils OMS 2021, conclusion automatique (normo-, oligo-, asthéno-, tératozoospermie, OAT, azoospermie…) · orientation indicative selon le TMS · identité de l'échantillon contrôlée par témoin |
| AMP-vigilance | Numérotation `EI-26-001` · événement grave : déclaration à l'autorité sanitaire sous 48 h, retard signalé sur le tableau de bord · clôture impossible sans cause, actions correctives et, si grave, déclaration |
| Staff RCP | Réunions planifiées, liste des présents · quorum obligatoire (au moins un médecin et un embryologiste) · seul un médecin présent décide, motif argumenté · fiche de synthèse calculée (tentatives, transferts négatifs, paillettes, spermogramme, vigilance) · suggestions automatiques (2 transferts négatifs, fausse couche, GEU, événement grave) · clôture impossible tant qu'un dossier reste à discuter, dossiers reportés inscrits d'office à la réunion suivante · décisions figées après clôture et reprises dans le dossier patient · compte rendu imprimable |
| Diagnostic préimplantatoire (PGT) | Consentement PGT signé obligatoire · biopsie d'un blastocyste désigné (J5 à J7, expansion ≥ 3) sous double contrôle du tube · vitrification enchaînée, paillette rattachée au prélèvement · envoi groupé numéroté (`ENV-26-001`) uniquement d'embryons vitrifiés, bordereau sans identité des patients · résultats contrôlés selon l'indication (PGT-A, PGT-M, PGT-SR), mosaïque à préciser · décongélation et transfert refusés si résultat en attente, aneuploïde ou atteint ; mosaïque ou non concluant sur accord explicite et justification · relance au-delà de 3 semaines |
| Décongélation TEC | Liste des cycles TEC ouverts avec les embryons vitrifiés du dossier et le transfert prévu à l'agenda · **sortie de cuve sous double contrôle** du code de la paillette, mêmes règles qu'en cryobanque (décision de devenir, résultat PGT, accord si mosaïque ou non concluant) · protocole de réchauffement minuté (TS, DS, WS1, WS2), étapes validées dans l'ordre et horodatées · **évaluation de survie sous double contrôle** à la mise en culture (complète, partielle avec % de cellules lysées, dégénéré ; ré-expansion) · transfert refusé tant que la survie n'est pas saisie, ou si l'embryon a dégénéré · taux de survie sur 30 jours |
| Portail patient | Application mobile séparée (`#/p`), en kreyòl ou en français · accès ouvert par l'accueil depuis le dossier, un numéro par personne · connexion par code SMS (10 min, 5 essais, 3 codes par quart d'heure, aucune indication sur l'existence du numéro) · jeton distinct, refusé sur toutes les routes du personnel · rendez-vous, étape et consignes (heure du déclenchement, jeûne, date de la β-hCG), documents à signer, factures et solde · aucun résultat d'examen · fermeture immédiate de l'accès, connexions et consultations tracées |
| Rappels SMS & WhatsApp | Générés depuis l'agenda et les cycles : rendez-vous la veille (18 h, réglable), injection du soir avec la dose du dernier monitoring, déclenchement 1 h avant (même la nuit), β-hCG le matin · kreyòl par défaut ou français, SMS, WhatsApp ou aucun, au choix de chaque personne (dossier ou portail) · rendez-vous déplacé ou annulé → rappel annulé, sans doublon · rien entre 21 h et 7 h · 3 tentatives puis échec visible à l'accueil, renvoi manuel · numéro absent ou invalide signalé · **mode discret** sans nom de clinique ni détail médical · textes à relire dans `docs/rappels.md` |
| Statistiques | Calculées sur les cycles réels : fécondation, blastulation, grossesse clinique par transfert et par ponction, grossesses multiples, annulations, freeze-all, hyperstimulations, par tranche d'âge et par technique · export CSV pour tableur en français |
| Traçabilité | Témoin électronique : concordance calculée par le serveur, **le témoin s'authentifie avec son propre mot de passe**, témoin ≠ opérateur · **dépôt et sortie** de paillette impossibles sans contrôle concordant, authentifié et de moins de 30 min · plan de cuve, emplacement libre proposé, relevés d'azote, historique de chaque paillette |
| Consentements | **Chaque membre du dossier doit signer** (vérifié par identifiant) · décision obligatoire pour la conservation : maintien, don à un couple, don à la recherche, arrêt · maintien → relance annuelle planifiée · don ou arrêt → **confirmation après un délai de réflexion** (90 jours par défaut, réglable par clinique) · **destruction impossible sans arrêt confirmé**, décongélation refusée si le projet parental n'est plus maintenu · relances (portail, SMS, WhatsApp…), refus motivé, statut « échu » automatique · registre de conservation |
| Agenda | Journée calculée dans le fuseau de la clinique (Port-au-Prince, heure d'été comprise) · conflits de salle refusés · déplacement, arrivée, absence |
| Facturation | **Grille tarifaire par clinique** (modifiable par la direction) · HTG ou USD · brouillon modifiable puis numéro définitif à l'émission · paiements : espèces, **mobile money (MonCash, Natcash : référence obligatoire)**, carte, virement, chèque, assurance · trop-perçu refusé · **annulation motivée** (le numéro reste, impossible s'il y a un paiement ; facture émise : direction uniquement) · **caisse du jour** par mode de paiement · reçu imprimable |
| Audit | Chaque création, modification, signature **et consultation de dossier** est journalisée · journal **inaltérable** (UPDATE/DELETE bloqués en base) |

## Sécurité déjà en place

- Isolation stricte entre cliniques : chaque requête est filtrée par l'établissement de l'utilisateur, avec un test dédié.
- Droits par rôle vérifiés côté serveur.
- Mots de passe hachés (bcrypt) et d'au moins 10 caractères.
- En-têtes de sécurité HTTP, CORS restreint, limitation de débit.
- Validation stricte de toutes les entrées (Zod).
- Aucune donnée de santé ni aucun jeton dans les journaux techniques.

## Déploiement en clinique

Serveur installé sur place (le travail continue sans Internet), interface servie en **HTTPS** sur le réseau local, **sauvegardes quotidiennes chiffrées** (clé publique `age`, la clé privée reste chez la direction) avec copie hors site facultative. Guide pas à pas : **[docs/deploiement.md](docs/deploiement.md)**.

```bash
cp deploy/env.example .env    # ARTIS_HOST, DB_PASSWORD, JWT_SECRET, BACKUP_AGE_RECIPIENT…
docker compose up -d --build  # base + API + interface HTTPS (Caddy) + sauvegardes
```

**Langues** : français et **kreyòl ayisyen**, au choix de chaque utilisateur (sélecteur FR | KR, préférence enregistrée sur le compte). Traduits : connexion, menu, tableau de bord, agenda, patients, facturation, consentements, et **reçus imprimés en kreyòl ou en français au choix**, avec un libellé kreyòl facultatif pour chaque acte de la grille tarifaire. Les écrans cliniques et de laboratoire restent en français. Traduction à faire relire : **[docs/traduction-kreyol.md](docs/traduction-kreyol.md)** (régénérer avec `npm run i18n:export` dans `web/`).

**Résilience réseau** : nouvelles tentatives automatiques avec clé anti-doublon (un paiement ou une consultation rejoués ne sont enregistrés qu'une fois) ; bandeau en cas de coupure ; session conservée ; application disponible au rechargement (fichiers en cache, **jamais les données de santé**).

## Feuille de route

1. **Portail patient et rappels** : configurer l'envoi de SMS (Twilio), faire approuver les modèles WhatsApp des rappels, et rendre le serveur joignable depuis Internet (voir `docs/deploiement.md`).
2. **Faire valider le délai de réflexion et les règles de conservation** par un juriste au regard du droit haïtien (le délai est réglable par clinique).
3. **Mode hors ligne complet** (saisies différées pendant une longue coupure du réseau local) : à envisager après retour d'expérience ; le serveur sur place couvre déjà les coupures d'Internet.
4. **Langues** : faire relire le kreyòl par un locuteur natif (document fourni) ; traduire ensuite les écrans cliniques si le personnel le souhaite, et le portail patient.
5. **Valider la construction Docker** et l'installation complète sur le premier serveur de clinique.
6. **Exploitation commerciale** : création de clinique en libre-service, abonnements, sauvegardes par établissement.
7. **Conformité** : cadre du MSPP (Ministère de la Santé publique et de la Population) et règles locales de protection des données, à valider avec un juriste haïtien. Le marquage CE n'est requis que pour une vente dans l'Union européenne.

Voir `ARCHITECTURE-FRONT.md` pour l'analyse des maquettes d'origine.
