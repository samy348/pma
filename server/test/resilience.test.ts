import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db.js';
import { getApp, login } from './helpers.js';

let mdToken: string, deskToken: string, dirToken: string;
let dossierId: string, womanId: string;

/** Requête brute avec en-tête Idempotency-Key. */
async function send(token: string, method: 'POST' | 'PATCH', url: string, payload: unknown, key?: string) {
  const app = await getApp();
  const r = await app.inject({ method, url: `/api/v1${url}`, payload: payload as never, headers: { authorization: `Bearer ${token}`, ...(key ? { 'idempotency-key': key } : {}) } });
  return { status: r.statusCode, body: r.json(), replayed: r.headers['idempotent-replayed'] === 'true' };
}

beforeAll(async () => {
  [mdToken, deskToken, dirToken] = await Promise.all([login('medecin@demo.ht'), login('accueil@demo.ht'), login('direction@demo.ht')]);
  const d = await prisma.dossier.findFirstOrThrow({ where: { woman: { lastName: 'Charles' } } });
  dossierId = d.id; womanId = d.womanId;
});
afterAll(async () => { delete process.env.BACKUP_DIR; await (await getApp()).close(); await prisma.$disconnect(); });

describe('Anti-doublon (réseau instable)', () => {
  const consult = () => ({ patientId: womanId, type: 'SUIVI', motif: 'Contrôle (test anti-doublon)' });

  it('une consultation renvoyée avec la même clé n’est créée qu’une fois', async () => {
    const key = randomUUID();
    const before = await prisma.consultation.count({ where: { dossierId } });
    const a = await send(mdToken, 'POST', `/dossiers/${dossierId}/consultations`, consult(), key);
    const b = await send(mdToken, 'POST', `/dossiers/${dossierId}/consultations`, consult(), key);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.replayed).toBe(true);
    expect(b.body.id).toBe(a.body.id);
    expect(await prisma.consultation.count({ where: { dossierId } })).toBe(before + 1);
  });

  it('un paiement rejoué n’est jamais encaissé deux fois', async () => {
    const inv = (await send(deskToken, 'POST', `/dossiers/${dossierId}/invoices`, { lines: [{ label: 'Consultation', unitPrice: 2500 }] })).body;
    await send(deskToken, 'POST', `/invoices/${inv.id}/issue`, {});
    const key = randomUUID();
    const pay = { amount: 1000, method: 'MOBILE_MONEY', provider: 'MonCash', reference: 'MC-RESEAU-1' };
    const first = await send(deskToken, 'POST', `/invoices/${inv.id}/payments`, pay, key);
    const retry = await send(deskToken, 'POST', `/invoices/${inv.id}/payments`, pay, key);
    expect(first.body.paid).toBe(1000);
    expect(retry.body.paid).toBe(1000);
    expect(await prisma.payment.count({ where: { invoiceId: inv.id } })).toBe(1);
  });

  it('refuse une clé réutilisée pour une autre requête', async () => {
    const key = randomUUID();
    await send(mdToken, 'POST', `/dossiers/${dossierId}/consultations`, consult(), key);
    const other = await send(mdToken, 'PATCH', `/dossiers/${dossierId}`, { indication: 'x' }, key);
    expect(other.status).toBe(422);
  });

  it('les clés sont propres à chaque utilisateur', async () => {
    const key = randomUUID();
    const a = await send(mdToken, 'POST', `/dossiers/${dossierId}/consultations`, consult(), key);
    const coord = await login('coord@demo.ht');
    const b = await send(coord, 'POST', `/dossiers/${dossierId}/consultations`, consult(), key);
    expect(b.replayed).toBe(false);
    expect(b.body.id).not.toBe(a.body.id);
  });

  it('sans clé, le comportement est inchangé', async () => {
    const a = await send(mdToken, 'POST', `/dossiers/${dossierId}/consultations`, consult());
    const b = await send(mdToken, 'POST', `/dossiers/${dossierId}/consultations`, consult());
    expect(a.body.id).not.toBe(b.body.id);
  });
});

describe('État des sauvegardes', () => {
  const status = async (token: string) => {
    const app = await getApp();
    const r = await app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { authorization: `Bearer ${token}` } });
    return { status: r.statusCode, body: r.json() };
  };
  it('est réservé à la direction', async () => {
    expect((await status(mdToken)).status).toBe(403);
    expect((await status(dirToken)).status).toBe(200);
  });
  it('signale : non configuré, aucune sauvegarde, à jour, en retard', async () => {
    delete process.env.BACKUP_DIR;
    expect((await status(dirToken)).body.backup.status).toBe('non_configure');
    const dir = mkdtempSync(path.join(tmpdir(), 'artis-bk-'));
    process.env.BACKUP_DIR = dir;
    expect((await status(dirToken)).body.backup.status).toBe('aucune');
    const marker = (h: number) => writeFileSync(path.join(dir, 'last-backup.json'), JSON.stringify({ at: new Date(Date.now() - h * 3600e3).toISOString(), file: 'artis-x.dump.age', sizeBytes: 1000, sha256: 'x', encryption: 'age', offsite: 'ok' }));
    marker(3);
    const ok = (await status(dirToken)).body.backup;
    expect(ok.status).toBe('ok');
    expect(ok.ageHours).toBeCloseTo(3, 0);
    marker(30);
    expect((await status(dirToken)).body.backup.status).toBe('en_retard');
    // visible sur le tableau de bord de la direction uniquement
    const app = await getApp();
    const dash = async (t: string) => (await app.inject({ method: 'GET', url: '/api/v1/dashboard', headers: { authorization: `Bearer ${t}` } })).json();
    expect((await dash(dirToken)).backup.status).toBe('en_retard');
    expect((await dash(mdToken)).backup).toBeNull();
  });
});
