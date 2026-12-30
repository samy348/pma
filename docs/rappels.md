# Textes des rappels SMS et WhatsApp

Textes produits par le serveur (`server/src/lib/reminders.ts`), avec une clinique d'exemple. Ils sont à faire relire par un locuteur natif du kreyòl, comme les écrans (voir `traduction-kreyol.md`), puis à faire approuver comme **modèles WhatsApp** chez Twilio avant la mise en service.

Le kreyòl est la langue par défaut ; chaque personne peut choisir le français (dossier ou portail).

## Mode standard

| Rappel | Kreyòl | Français |
|---|---|---|
| Rendez-vous (ici une ponction) | Centre de Fertilité Démo · Pétion-Ville : nou raple w randevou ou (ponksyon) demen a 08:30. Vini san manje. Si w pa ka vini, fè nou konnen. Kontak : +509 2940 0000. | Centre de Fertilité Démo · Pétion-Ville : rappel de votre rendez-vous (ponction) demain à 08:30. Venez à jeun. En cas d'empêchement, prévenez-nous. Contact : +509 2940 0000. |
| Injection de stimulation | Centre de Fertilité Démo · Pétion-Ville : pa bliye piki 150 UI ou a 20:00. Kenbe medikaman an nan frijidè. | Centre de Fertilité Démo · Pétion-Ville : n'oubliez pas votre injection de 150 UI à 20:00. Gardez le traitement au frais. |
| Déclenchement | Centre de Fertilité Démo · Pétion-Ville : piki deklanchman (Ovitrelle) jodi a a 22:00 jis. Ponksyon samdi 16 janvye a 08:00, vini san manje. Kontak : +509 2940 0000. | Centre de Fertilité Démo · Pétion-Ville : injection de déclenchement (Ovitrelle) aujourd'hui à 22:00 précises. Ponction samedi 16 janvier à 08:00, venez à jeun. Contact : +509 2940 0000. |
| β-hCG | Centre de Fertilité Démo · Pétion-Ville : jodi a se jou tès san β-hCG ou. Ekip la ap ba w rezilta a. Kontak : +509 2940 0000. | Centre de Fertilité Démo · Pétion-Ville : votre prise de sang β-hCG est prévue aujourd'hui. L'équipe vous communiquera le résultat. Contact : +509 2940 0000. |

## Mode discret

Ni nom de clinique ni détail médical (téléphone partagé).

| Rappel | Kreyòl | Français |
|---|---|---|
| Rendez-vous | Rapèl : randevou demen a 08:30. Kontak : +509 2940 0000. | Rappel : rendez-vous demain à 08:30. Contact : +509 2940 0000. |
| Injection | Rapèl : swen an prevwa a 20:00. | Rappel : soin prévu à 20:00. |
| Déclenchement | Rapèl enpòtan : swen an jodi a a 22:00 jis. Kontak : +509 2940 0000. | Rappel important : soin aujourd'hui à 22:00 précises. Contact : +509 2940 0000. |
| β-hCG | Rapèl : tès san an prevwa jodi a. Kontak : +509 2940 0000. | Rappel : prise de sang prévue aujourd'hui. Contact : +509 2940 0000. |

## Longueur et coût des SMS

Un SMS contenant des lettres accentuées du kreyòl (è, ò) ou le caractère β est découpé en segments de 70 caractères, au lieu de 160. Un rappel standard compte ainsi 2 ou 3 segments, chacun facturé. Un nom de clinique court réduit le coût ; le mode discret tient en un ou deux segments. WhatsApp n'a pas cette limite.
