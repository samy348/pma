# Installer ARTIS PMA dans une clinique

Le logiciel tourne sur un **serveur installé dans la clinique**, sur le réseau local. Une coupure d'Internet n'arrête donc pas le travail. Les sauvegardes partent hors site dès qu'Internet revient.

## 1. Matériel

| Élément | Recommandation | Pourquoi |
|---|---|---|
| Serveur | Mini-PC, 16 Go de RAM, SSD 500 Go, Linux (Ubuntu Server LTS) | Suffisant pour une clinique, silencieux, faible consommation |
| Onduleur / inverseur | Pour le serveur, le routeur Wi-Fi et 1 à 2 postes, avec au moins 2 h d'autonomie | Continuer pendant les coupures de courant et éviter de corrompre la base |
| Routeur Wi-Fi | Réseau dédié au personnel, protégé par mot de passe (WPA2/WPA3), séparé du Wi-Fi invités | Les données de santé ne doivent pas circuler sur un réseau ouvert |
| Disque externe | Chiffré, pour une copie hebdomadaire des sauvegardes | Copie hors ligne en cas de panne totale |

## 2. Installation

```bash
# Sur le serveur
sudo apt install -y docker.io docker-compose-v2 git age
git clone https://github.com/samy348/pma.git artis && cd artis
cp deploy/env.example .env
openssl rand -hex 32    # → DB_PASSWORD
openssl rand -hex 32    # → JWT_SECRET
```

**Clé de sauvegarde.** La générer **sur l'ordinateur de la direction, pas sur le serveur** :

```bash
age-keygen -o artis-sauvegarde.key     # affiche « Public key: age1… »
```

- Copier la clé publique (`age1…`) dans `BACKUP_AGE_RECIPIENT` du fichier `.env`.
- Conserver `artis-sauvegarde.key` en deux exemplaires hors du serveur : clé USB au coffre et gestionnaire de mots de passe de la direction.
- **Sans cette clé, les sauvegardes sont illisibles, même pour vous.**

```bash
docker compose up -d --build        # les migrations de la base sont appliquées au démarrage de l'API
docker compose exec api node dist/src/cli/create-admin.js --clinique "Nom de la clinique" --email admin@clinique.ht --nom "Prénom Nom"
```

L'outil crée la clinique (fuseau de Port-au-Prince, gourdes) et son premier administrateur. Il affiche **une seule fois** un mot de passe aléatoire, à changer dès la première connexion. Pour imposer le vôtre, préfixez la commande par `ADMIN_PASSWORD=…` (12 caractères minimum). Créez ensuite les comptes du personnel (`POST /api/v1/users`).

## 3. HTTPS sur le réseau local

Sans HTTPS, les mots de passe et les dossiers circulent en clair sur le Wi-Fi. Le service `web` (Caddy) émet un certificat avec sa propre autorité interne :

1. Donner un nom au serveur sur le routeur (DNS local ou réservation DHCP + nom), par exemple `artis.clinique.lan` = `ARTIS_HOST`.
2. Récupérer le certificat racine : `docker compose cp web:/data/caddy/pki/authorities/local/root.crt ./artis-racine.crt`
3. L'installer **une fois** sur chaque poste et chaque tablette, dans les autorités de confiance du système.
4. Ouvrir `https://artis.clinique.lan` : pas d'alerte de sécurité, et l'application devient installable comme une application.

Avec un nom de domaine public pointant vers la clinique, retirer `tls internal` du `web/Caddyfile` : Caddy obtient alors un certificat Let's Encrypt automatiquement.

## 4. Sauvegardes

- **Automatiques**, chaque nuit à `BACKUP_HOUR` (heure de Port-au-Prince), chiffrées, conservées `BACKUP_KEEP_DAYS` jours sur le serveur.
- **Hors site**, facultatif mais vivement recommandé :
  - `rclone config` (Backblaze B2, Google Drive, S3…) ;
  - copier `rclone.conf` dans `deploy/rclone/` ;
  - renseigner `RCLONE_REMOTE` ;
  - en cas d'échec (pas d'Internet), nouvel essai à la sauvegarde suivante.
- **Surveillance** : la direction voit une alerte sur son tableau de bord si la dernière sauvegarde a plus de 26 heures.
- **Copie manuelle hebdomadaire** sur le disque externe chiffré : `docker compose cp backup:/backups ./sauvegardes-$(date +%F)`.

### Exercice de restauration, une fois par mois (indispensable)

Une sauvegarde jamais restaurée n'est pas une sauvegarde. Sur un poste de test :

```bash
createdb artis_test_restauration
AGE_IDENTITY_FILE=artis-sauvegarde.key ./server/scripts/restore.sh artis-AAAAMMJJ-HHMMSS.dump.age postgresql://…/artis_test_restauration
```

Le script vérifie l'empreinte SHA-256 et refuse un fichier altéré. Contrôler ensuite le nombre de dossiers et la dernière consultation saisie.

## 5. Coupures réseau : ce que fait le logiciel

| Situation | Comportement |
|---|---|
| Internet coupé | Aucun effet sur le travail (serveur local). Les sauvegardes hors site reprennent au retour. |
| Wi-Fi qui décroche quelques secondes | Nouvelles tentatives automatiques, et le serveur ignore les doublons : pas de double paiement ni de double consultation. |
| Serveur injoignable plus longtemps | Bandeau rouge. Les saisies restent à l'écran et la session est conservée ; tout reprend automatiquement au retour. |
| Rechargement de la page pendant une coupure | L'application s'affiche (fichiers en cache), avec un écran d'attente au lieu d'une erreur du navigateur. |
| Gestes critiques (témoin, sortie de cuve, paiement) | Exigent toujours une réponse du serveur. Rien n'est validé « en différé ». |

**Aucune donnée de santé n'est stockée sur les postes** : seuls les fichiers de l'application sont mis en cache.

## 6. Portail patient

Les patientes se connectent depuis leur téléphone à l'adresse `https://<serveur>/#/p`, avec un code à 6 chiffres reçu par SMS. Elles n'ont pas de mot de passe.

- **Envoi des SMS** : renseigner `SMS_PROVIDER=twilio` et les trois valeurs `TWILIO_*` dans `.env` (compte Twilio avec un numéro ou un identifiant d'expéditeur autorisé vers Haïti). Sans cela, le portail reste fermé en production. En développement (`SMS_PROVIDER=console`), le code s'affiche dans les journaux de l'API.
- **Accès depuis l'extérieur** : pour que les patientes s'y connectent depuis chez elles, le serveur doit être joignable depuis Internet (nom de domaine et certificat public). Sur le seul réseau local de la clinique, le portail ne fonctionne qu'au sein de la clinique.
- **Protections** : code valable 10 minutes, 5 essais, 3 codes par quart d'heure et par numéro, limites par adresse IP. La réponse à une demande de code ne révèle pas si le numéro est connu. Fermer un accès depuis le dossier coupe la session en cours. Connexions et consultations sont tracées dans le journal d'audit.
- **Contenu** : rendez-vous, étape du parcours et consignes, documents à signer à la clinique, factures. Aucun résultat d'examen ni information de laboratoire.

## 7. Mises à jour

```bash
git pull && docker compose up -d --build
```

Faire une sauvegarde manuelle juste avant :

```bash
docker compose exec backup artis-backup
```

## Limites connues

- Les images Docker n'ont pas pu être construites dans l'environnement de développement, faute d'accès réseau pour `apt` et Docker Hub. **La première construction sur le serveur de la clinique sert de validation** : prévoir une demi-journée avec un technicien.
- Le cadre légal haïtien sur l'hébergement des données de santé et le délai de réflexion (réglable par clinique) est à faire valider par un juriste.
