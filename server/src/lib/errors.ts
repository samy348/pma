import { ZodError, type ZodTypeAny, type z } from 'zod';

export class HttpError extends Error {
  constructor(public statusCode: number, message: string, public details?: unknown) {
    super(message);
  }
}
export const notFound = (what = 'Ressource') => new HttpError(404, `${what} introuvable`);
export const forbidden = (msg = 'Action non autorisée pour votre rôle') => new HttpError(403, msg);
export const conflict = (msg: string) => new HttpError(409, msg);
export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);

/** Valide une entrée avec Zod ; renvoie une 400 lisible en cas d'erreur. */
export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  try {
    return schema.parse(data);
  } catch (e) {
    if (e instanceof ZodError) {
      throw badRequest('Données invalides', e.issues.map((i) => ({ champ: i.path.join('.'), message: i.message })));
    }
    throw e;
  }
}
