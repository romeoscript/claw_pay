import type { MiddlewareHandler } from 'hono';
import type { Env } from '../types.js';
import { sql } from '../db/index.js';

export const auth: MiddlewareHandler<Env> = async (c, next) => {
  const key =
    c.req.header('x-api-key') ??
    c.req.header('authorization')?.replace('Bearer ', '');

  if (!key) return c.json({ ok: false, error: 'Missing API key' }, 401);

  const rows = await sql<{ id: string; wallet: string }[]>`
    SELECT id, wallet FROM merchants WHERE api_key = ${key}
  `;

  if (!rows.length) return c.json({ ok: false, error: 'Invalid API key' }, 401);

  c.set('merchantId', rows[0].id);
  c.set('merchantWallet', rows[0].wallet);
  return next();
};

export const errorHandler = (err: Error, c: AppContext) => {
  console.error('[error]', err.message);
  return c.json({ ok: false, error: 'Internal server error' }, 500);
};

import type { AppContext } from '../types.js';
