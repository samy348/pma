import { Badge, type Tone } from './ui';
import type { PgtIndication, PgtResult, PgtStatus } from '../lib/api';

export const pgtResultLabel: Record<PgtResult, string> = { EUPLOIDE: 'Euploïde', ANEUPLOIDE: 'Aneuploïde', MOSAIQUE: 'Mosaïque', INDEMNE: 'Indemne', ATTEINT: 'Atteint', NON_CONCLUANT: 'Non concluant' };
export const pgtResultTone: Record<PgtResult, Tone> = { EUPLOIDE: 'good', INDEMNE: 'good', ANEUPLOIDE: 'bad', ATTEINT: 'bad', MOSAIQUE: 'warn', NON_CONCLUANT: 'warn' };
export const pgtIndicationLabel: Record<PgtIndication, string> = { PGT_A: 'PGT-A (aneuploïdies)', PGT_M: 'PGT-M (maladie monogénique)', PGT_SR: 'PGT-SR (remaniement chromosomique)' };
export const PGT_RESULTS: Record<PgtIndication, PgtResult[]> = {
  PGT_A: ['EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE', 'NON_CONCLUANT'], PGT_SR: ['EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE', 'NON_CONCLUANT'], PGT_M: ['INDEMNE', 'ATTEINT', 'NON_CONCLUANT'],
};
/** Résultat qui exige un accord explicite avant décongélation ou transfert. */
export const pgtNeedsAck = (r: PgtResult | null | undefined) => r === 'MOSAIQUE' || r === 'NON_CONCLUANT';
export const pgtBlocks = (r: PgtResult | null | undefined) => !r || r === 'ANEUPLOIDE' || r === 'ATTEINT';

export function PgtBadge({ pgt }: { pgt: { status: PgtStatus; result: PgtResult | null } | null | undefined }) {
  if (!pgt) return null;
  if (!pgt.result) return <Badge tone="info">PGT : {pgt.status === 'ENVOYE' ? 'résultat attendu' : 'à envoyer'}</Badge>;
  return <Badge tone={pgtResultTone[pgt.result]}>PGT : {pgtResultLabel[pgt.result].toLowerCase()}</Badge>;
}
