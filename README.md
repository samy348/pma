# ARTIS PMA

Logiciel clinique pour centres de PMA (procréation médicalement assistée), conçu pour Haïti et commercialisable sur plusieurs établissements.

```
web/      interface React + TypeScript + Tailwind (20 écrans, données de démo intégrées)
server/   API Node.js + Fastify + Prisma + PostgreSQL
```

**Modules reliés à l'API** : connexion, tableau de bord (adapté au rôle), agenda, patients & dossiers (création comprise), consultations (brouillon, signature, avenant), démarrage de cycle, monitoring de stimulation et déclenchement, facturation (grille tarifaire, encaissement, reçu, caisse du jour), consentements & registre de conservation, cryobanque (dépôt et sortie avec double contrôle), bloc (ponction et transfert), laboratoire d'embryologie, suivi β-hCG, journal du témoin électronique.

Encore en démonstration : grossesse & relais obstétrical, staff RCP, andrologie, biopsie PGT, AMP-vigilance, registre & statistiques, portail patient.
Les autres écrans affichent encore des données de démonstration, avec un bandeau qui le signale.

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

Tests (56, sur une vraie base `artis_test` réinitialisée à chaque lancement) :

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

## Déploiement

```bash
cp server/.env.example .env   # DB_PASSWORD, JWT_SECRET, CORS_ORIGIN
docker compose up -d          # PostgreSQL + API ; migrations appliquées au démarrage
```

## Feuille de route

1. **Relier les modules restants** : grossesse & relais, staff RCP, andrologie, biopsie PGT, AMP-vigilance, statistiques, portail patient.
2. **Faire valider le délai de réflexion et les règles de conservation** par un juriste au regard du droit haïtien (le délai est réglable par clinique).
3. **Mode hors ligne** : file d'attente locale et synchronisation. Indispensable avec les coupures de courant et d'Internet ; à concevoir tôt.
4. **Langues** : français et créole haïtien (interface et portail patient), anglais pour l'export.
5. **Portail patient et notifications** : SMS / WhatsApp pour les rappels d'injection et de rendez-vous.
6. **Sauvegardes chiffrées** hors site et plan de reprise ; serveur local dans la clinique + copie cloud si la connexion est instable.
7. **Exploitation commerciale** : création de clinique en libre-service, abonnements, sauvegardes par établissement.
8. **Conformité** : cadre du MSPP (Ministère de la Santé publique et de la Population) et règles locales de protection des données, à valider avec un juriste haïtien. Le marquage CE n'est requis que pour une vente dans l'Union européenne.

Voir `ARCHITECTURE-FRONT.md` pour l'analyse des maquettes d'origine.
