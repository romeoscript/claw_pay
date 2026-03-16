import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { sql } from '../db/index.js';
import { auth } from '../middleware/index.js';
import { type Env, asJson } from '../types.js';

const app = new Hono<Env>();
app.use('*', auth);

const createSchema = z.object({
  name: z.string().min(1).max(100),
  amountLamports: z.number().int().positive(),
  interval: z.enum(['month', 'week', 'day', 'once']),
  metadata: z.record(z.unknown()).optional(),
});

app.post('/', zValidator('json', createSchema), async (c) => {
  const merchantId = c.get('merchantId');
  const { name, amountLamports, interval, metadata = {} } = c.req.valid('json');

  const rows = await sql`
    INSERT INTO plans (merchant_id, name, amount_lamports, interval, metadata)
    VALUES (${merchantId}, ${name}, ${amountLamports}, ${interval}, ${sql.json(asJson(metadata))})
    RETURNING *
  `;
  return c.json({ ok: true, data: rows[0] }, 201);
});

app.get('/', async (c) => {
  const merchantId = c.get('merchantId');
  const rows = await sql`
    SELECT * FROM plans WHERE merchant_id = ${merchantId} ORDER BY created_at DESC
  `;
  return c.json({ ok: true, data: rows });
});

app.get('/:id', async (c) => {
  const merchantId = c.get('merchantId');
  const rows = await sql`
    SELECT * FROM plans WHERE id = ${c.req.param('id')} AND merchant_id = ${merchantId}
  `;
  if (!rows.length) return c.json({ ok: false, error: 'Plan not found' }, 404);
  return c.json({ ok: true, data: rows[0] });
});

app.delete('/:id', async (c) => {
  const merchantId = c.get('merchantId');
  const rows = await sql`
    UPDATE plans SET active = FALSE
    WHERE id = ${c.req.param('id')} AND merchant_id = ${merchantId}
    RETURNING id
  `;
  if (!rows.length) return c.json({ ok: false, error: 'Plan not found' }, 404);
  return c.json({ ok: true, data: { id: rows[0].id } });
});

export default app;
