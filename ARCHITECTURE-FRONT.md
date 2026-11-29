# ARTIS PMA — logiciel clinique de PMA (version unifiée)

Application web React + TypeScript + Tailwind. Elle fusionne les quatre sources de maquettes fournies en une seule application cohérente et interactive.

> Données entièrement fictives. Les aides au calcul (déclenchement, risque HSO, cinétique β-hCG, TMS) sont **indicatives** et ne remplacent ni les protocoles du centre ni la décision médicale.

## Lancer le projet

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # build de production dans dist/
npm run build:single   # un seul fichier HTML autonome (dans web/)
```

## 1. Analyse des sources

| Source | Points forts | Faiblesses |
|---|---|---|
| **Stitch « ARTIS PMA »** (28 écrans) | Couverture métier très complète : bloc, embryologie, cryo, PGT, andrologie, TEC, β-hCG, grossesse, RIF, ALD 31, AMP-vigilance, Cerfa, registre ABM. Vocabulaire et réglementation exacts. | Chaque écran est isolé, avec sa propre navigation et ses propres patientes. Densité extrême, hiérarchie visuelle faible, alertes répétées partout. Écrans mobiles séparés. Aucune interaction réelle. |
| **UX Pilot « Fertilis »** | Tableau de bord très lisible : KPI, pipeline des étapes, planning du jour, monitoring avec aide à la décision, labo, témoin, cryo, qualité, tâches. | Un seul écran. |
| **UX Pilot « Ovalis »** | Contexte patient en tête du monitoring, cartographie folliculaire par ovaire, alertes et vigilance, portail patient, comparaison au national. | Un seul écran. |
| **Genspark « Ovia »** (app React) | Navigation filtrée par rôle, saisie d'écho, création de dossier et de cycle, dossier patient (ordonnances, courriers, examens), messagerie, parcours inclusifs (couple de femmes, femme seule). | Périmètre labo et réglementaire réduit ; style éloigné d'un poste clinique dense. |

## 2. Choix de conception (la « meilleure version »)

1. **Un seul jeu de données partagé** : la même patiente apparaît, avec les mêmes valeurs, dans le dashboard, le monitoring, le bloc, le labo, la facturation… (`src/data/mock.ts`).
2. **Navigation organisée selon le parcours AMP** : Pilotage → Parcours clinique → Laboratoire → Réglementaire. Elle est **filtrée par rôle** (repris d'Ovia) : médecin, embryologiste, coordinatrice, accueil, direction.
3. **Bandeau patient + frise du cycle** sur chaque écran clinique. Chaque étape de la frise renvoie à son écran de travail.
4. **Double contrôle (témoin électronique) en composant réutilisable** : déclenchement, tube de ponction, décongélation, transfert, décision J5. Chaque validation est tracée dans le journal d'audit.
5. **Aides à la décision calculées, pas codées en dur** (`src/lib/clinical.ts`) :
   - déclenchement : ≥ 3 follicules ≥ 17 mm, choix hCG ou agoniste selon le risque HSO, ponction à H+36 ;
   - temps de doublement et verdict de cinétique β-hCG ;
   - TMS et orientation FIV/ICSI ;
   - quotas ALD 31.
6. **Vraies interactions persistantes** (localStorage) :
   - saisir une écho, ajuster une dose, valider un déclenchement ;
   - attribuer le devenir des embryons ;
   - ajouter une β-hCG, signer un consentement, déclarer un EIG ;
   - créer un dossier, rédiger une ordonnance ou un courrier.
7. **Design system « Clinical Reproductive Precision »** (repris de Stitch, allégé) : Plus Jakarta Sans pour l'interface et JetBrains Mono pour toutes les valeurs mesurées, coins serrés, bordures fines, rouge réservé aux alertes critiques. Mode sombre complet.
8. **Responsive** : une seule application qui s'adapte au mobile, au lieu d'écrans mobiles séparés. Recherche globale ⌘K (dossiers, écrans, paillettes).
9. **Inclusivité et conformité** : parcours couple de femmes et femme seule (loi de bioéthique 2021), relance annuelle de conservation (L2141-4 CSP), AMP-vigilance sous 48 h, check-list HAS au bloc.

## 3. Correspondance écrans sources → application

| Écran | Route | Sources fusionnées |
|---|---|---|
| Tableau de bord (selon le rôle) | `/` | Fertilis, Ovalis, Stitch tableau de bord, Ovia |
| Agenda & bloc | `/agenda` | Stitch agenda bloc (+ vue mobile), Ovia agenda / planning |
| Patients & couples (liste / kanban, création) | `/patients` | Ovia patients, Ovalis parcours |
| Dossier patient (synthèse, bilan, examens, ordonnances, courriers, administratif) | `/patients/:id` | Stitch dossier, consultation initiale, Ovia record |
| Monitoring & déclenchement | `/stimulation` | Stitch déclenchement H-36, Fertilis/Ovalis monitoring, Ovia saisie écho |
| Bloc : ponction & transfert | `/bloc` | Stitch monitoring bloc ponction, transfert écho-guidé |
| Suivi β-hCG | `/hcg` | Stitch cinétique hCG, consultation d'annonce |
| Grossesse & relais | `/grossesse` | Stitch échos 6–7 SA, calendrier T1, déclaration / relais |
| Staff RCP | `/staff` | Stitch fiche staff, staff RIF, feuille de route RIF |
| Embryologie | `/labo/embryologie` | Stitch labo embryologie, Ovia lab |
| Andrologie | `/labo/andrologie` | Stitch poste de spermiologie |
| Biopsie PGT | `/labo/pgt` | Stitch poste PGT/DPI |
| Cryobanque | `/labo/cryobanque` | Stitch cartographie cuves LN2 |
| Décongélation TEC | `/labo/decongelation` | Stitch procédure de décongélation |
| Témoin électronique | `/labo/temoin` | Fertilis témoin, Ovia witness |
| Consentements & devenir | `/admin/consentements` | Stitch registre devenir, attestation Cerfa |
| AMP-vigilance | `/admin/vigilance` | Stitch AMPAVIGILANCE |
| Registre & qualité ABM | `/admin/registre` | Stitch registre ABM, Ovalis taux par âge |
| Facturation & ALD 31 | `/admin/facturation` | Stitch facturation ALD 31 |
| Portail patient | `/portail` | Stitch portail calendrier injections, Ovia portal |

## 4. Structure du code

```
src/
  data/mock.ts          jeu de données unique (couples, agenda, embryons, cuves, paillettes…)
  lib/clinical.ts       calculs cliniques
  lib/store.tsx         état global (rôle, thème, dossiers, embryons, consentements, témoin) + persistance
  components/ui.tsx     design system (Card, Badge, Button, Stat, Alert, Modal, Table…)
  components/charts.tsx graphiques SVG sans dépendance (folliculométrie, β-hCG log, courbes, barres)
  components/patient.tsx bandeau patient, frise du cycle
  components/Layout.tsx shell, navigation par rôle, recherche ⌘K, modale témoin, notifications
  pages/                écrans
```

## 5. Pour passer en production

- Backend + base de données (ex. PostgreSQL), API FHIR, hébergement certifié HDS.
- Authentification forte (Pro Santé Connect / carte CPS) et droits par rôle côté serveur.
- Journal d'audit inaltérable côté serveur.
- Connecteurs : time-lapse, automates, SESAM-Vitale, DMP, MSSanté, télé-déclaration ABM/ARS.
- Validation clinique des règles d'aide à la décision ; marquage CE (dispositif médical logiciel) si elles restent décisionnelles.
