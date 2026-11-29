import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

export const PWD = 'Demo-Artis-2026';
let app: FastifyInstance | undefined;
export async function getApp() { return (app ??= await buildApp()); }

export async function login(email: string, password = PWD) {
  const a = await getApp();
  const r = await a.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } });
  return r.json().token as string;
}

export function api(token?: string) {
  const call = async (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) => {
    const a = await getApp();
    const r = await a.inject({ method, url: `/api/v1${url}`, payload: payload as never, headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
  return {
    get: (u: string) => call('GET', u), post: (u: string, p?: unknown) => call('POST', u, p ?? {}),
    patch: (u: string, p: unknown) => call('PATCH', u, p), put: (u: string, p: unknown) => call('PUT', u, p), del: (u: string) => call('DELETE', u),
  };
}
