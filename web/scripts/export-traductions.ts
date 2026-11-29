// Génère docs/traduction-kreyol.md : tableau français | kreyòl de toutes les phrases de l'interface,
// pour relecture par un locuteur natif.   npm run i18n:export
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fr } from '../src/i18n/fr';
import { ht } from '../src/i18n/ht';

const sections: Record<string, string> = {
  common: 'Mots courants', sec: 'Menu · sections', nav: 'Menu · écrans', shell: 'Cadre de l’application', role: 'Rôles', login: 'Connexion', net: 'Réseau',
  stage: 'Étapes du parcours', act: 'Types de rendez-vous', project: 'Types de projet', dash: 'Tableau de bord', agenda: 'Agenda', patients: 'Patients',
  bill: 'Facturation', receipt: 'Reçu imprimé (remis aux patientes)', cons: 'Consentements',
};
const esc = (s: string) => s.replace(/\|/g, '\\|');
const keys = Object.keys(fr) as (keyof typeof fr)[];
let md = `# Relecture de la traduction en kreyòl ayisyen\n\n${keys.length} phrases. Pour chaque ligne, vérifier que le kreyòl est juste, naturel et compréhensible par les patientes et le personnel.\nNoter les corrections dans la colonne de droite, puis les reporter dans \`web/src/i18n/ht.ts\`.\n\nLes mots entre accolades (\`{n}\`, \`{name}\`…) sont remplacés automatiquement : les garder tels quels.\n`;
for (const [prefix, title] of Object.entries(sections)) {
  const ks = keys.filter((k) => k.split('.')[0] === prefix);
  if (!ks.length) continue;
  md += `\n## ${title}\n\n| Français | Kreyòl | Correction |\n|---|---|---|\n`;
  for (const k of ks) md += `| ${esc(fr[k])} | ${esc(ht[k])} | |\n`;
}
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../docs/traduction-kreyol.md');
writeFileSync(out, md);
console.log(`${keys.length} phrases exportées dans ${path.relative(process.cwd(), out)}`);
