import { ExternalLink, MessageSquareText, ShieldCheck, Smartphone } from 'lucide-react';
import { Alert, Card, PageHeader } from '../../components/ui';

/** Page d'information pour l'équipe : le portail lui-même est une application séparée (#/p). */
export default function PortalInfo() {
  const url = `${window.location.origin}${window.location.pathname}#/p`;
  return (
    <div className="space-y-4">
      <PageHeader title="Portail patient" subtitle="Accès des patientes et de leur conjoint depuis leur téléphone, en kreyòl ou en français" />
      <Card>
        <p className="text-[13px]">Adresse à communiquer aux patientes :</p>
        <a href="#/p" target="_blank" rel="noreferrer" className="num mt-1 inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-600 hover:underline dark:text-brand-300">{url}<ExternalLink size={14} /></a>
      </Card>
      <div className="grid gap-3 md:grid-cols-3">
        <Card title={<span className="flex items-center gap-2"><Smartphone size={15} />Ouvrir un accès</span>}><p className="text-[13px]">Dans le dossier de la patiente (synthèse), carte « Portail patient » : vérifier le numéro de téléphone et ouvrir l’accès. Le conjoint peut avoir son propre accès, avec un autre numéro.</p></Card>
        <Card title={<span className="flex items-center gap-2"><MessageSquareText size={15} />Connexion</span>}><p className="text-[13px]">La patiente saisit son numéro et reçoit un code à 6 chiffres par SMS, valable 10 minutes. Pas de mot de passe à retenir.</p></Card>
        <Card title={<span className="flex items-center gap-2"><ShieldCheck size={15} />Ce qu’elle voit</span>}><p className="text-[13px]">Rendez-vous, étape du parcours et consignes (heure du déclenchement, jeûne avant ponction, date de la prise de sang), documents à signer à la clinique, factures et solde. Aucun résultat d’examen ni information de laboratoire.</p></Card>
      </div>
      <Alert tone="info" title="Fermer un accès">Depuis le dossier, « Fermer l’accès » coupe immédiatement la session en cours (téléphone perdu, changement de numéro). Chaque connexion et chaque consultation sont tracées dans le journal d’audit.</Alert>
    </div>
  );
}
