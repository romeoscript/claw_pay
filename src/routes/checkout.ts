import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { sql } from '../db/index.js';
import { auth } from '../middleware/index.js';
import { type Env } from '../types.js';

const app = new Hono<Env>();

const createSchema = z.object({
  planId: z.string().uuid(),
  successUrl: z.string().url(),
  cancelUrl: z.string().url(),
});

// POST /checkout — merchant creates a hosted payment session
app.post('/', auth, zValidator('json', createSchema), async (c) => {
  const merchantId = c.get('merchantId');
  const { planId, successUrl, cancelUrl } = c.req.valid('json');

  const plans = await sql`
    SELECT id FROM plans WHERE id = ${planId} AND merchant_id = ${merchantId} AND active = TRUE
  `;
  if (!plans.length) return c.json({ ok: false, error: 'Plan not found' }, 404);

  const rows = await sql<{ id: string; expiresAt: string }[]>`
    INSERT INTO checkout_sessions (plan_id, success_url, cancel_url)
    VALUES (${planId}, ${successUrl}, ${cancelUrl})
    RETURNING id, expires_at
  `;

  const base = process.env.API_BASE_URL ?? 'http://localhost:3000';
  return c.json({
    ok: true,
    data: {
      sessionId: rows[0].id,
      url: `${base}/checkout/${rows[0].id}`,
      expiresAt: rows[0].expiresAt,
    },
  }, 201);
});

// GET /checkout/:id — public, fetch session for display
app.get('/:id', async (c) => {
  const rows = await sql`
    SELECT cs.id, cs.expires_at, cs.success_url, cs.cancel_url,
           p.name, p.amount_lamports, p.interval, p.currency
    FROM checkout_sessions cs
    JOIN plans p ON p.id = cs.plan_id
    WHERE cs.id = ${c.req.param('id')} AND cs.used = FALSE AND cs.expires_at > NOW()
  `;
  if (!rows.length) return c.json({ ok: false, error: 'Session not found or expired' }, 404);
  return c.json({ ok: true, data: rows[0] });
});

export default app;
