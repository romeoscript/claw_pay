import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { sql } from '../db/index.js';
import { auth } from '../middleware/index.js';
import { type Env } from '../types.js';
import { sendWebhook } from '../services/webhook.js';

const app = new Hono<Env>();
app.use('*', auth);

const createSchema = z.object({
  planId: z.string().uuid(),
  subscriberWallet: z.string().min(32).max(44),
});

function nextPeriodEnd(interval: string, from: Date): Date {
  const d = new Date(from);
  if (interval === 'month') d.setMonth(d.getMonth() + 1);
  else if (interval === 'week') d.setDate(d.getDate() + 7);
  else if (interval === 'day') d.setDate(d.getDate() + 1);
  else d.setFullYear(d.getFullYear() + 100); // 'once'
  return d;
}

app.post('/', zValidator('json', createSchema), async (c) => {
  const merchantId = c.get('merchantId');
  const { planId, subscriberWallet } = c.req.valid('json');

  const plans = await sql<{ id: string; interval: string }[]>`
    SELECT id, interval FROM plans
    WHERE id = ${planId} AND merchant_id = ${merchantId} AND active = TRUE
  `;
  if (!plans.length) return c.json({ ok: false, error: 'Plan not found or inactive' }, 404);

  const now = new Date();
  const periodEnd = nextPeriodEnd(plans[0].interval, now);

  const rows = await sql`
    INSERT INTO subscriptions (plan_id, subscriber_wallet, current_period_start, current_period_end)
    VALUES (${planId}, ${subscriberWallet}, ${now.toISOString()}, ${periodEnd.toISOString()})
    RETURNING *
  `;

  await sendWebhook(merchantId, 'subscription.created', { subscription: rows[0] });
  return c.json({ ok: true, data: rows[0] }, 201);
});

app.get('/', async (c) => {
  const merchantId = c.get('merchantId');
  const status = c.req.query('status');

  const rows = status
    ? await sql`
        SELECT s.* FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE p.merchant_id = ${merchantId} AND s.status = ${status}
        ORDER BY s.created_at DESC`
    : await sql`
        SELECT s.* FROM subscriptions s JOIN plans p ON p.id = s.plan_id
        WHERE p.merchant_id = ${merchantId}
        ORDER BY s.created_at DESC`;

  return c.json({ ok: true, data: rows });
});

app.get('/:id', async (c) => {
  const merchantId = c.get('merchantId');
  const rows = await sql`
    SELECT s.* FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.id = ${c.req.param('id')} AND p.merchant_id = ${merchantId}
  `;
  if (!rows.length) return c.json({ ok: false, error: 'Subscription not found' }, 404);
  return c.json({ ok: true, data: rows[0] });
});

app.delete('/:id', async (c) => {
  const merchantId = c.get('merchantId');
  const rows = await sql`
    UPDATE subscriptions SET status = 'cancelled', cancelled_at = NOW()
    WHERE id = ${c.req.param('id')}
      AND status = 'active'
      AND plan_id IN (SELECT id FROM plans WHERE merchant_id = ${merchantId})
    RETURNING *
  `;
  if (!rows.length) return c.json({ ok: false, error: 'Subscription not found or already cancelled' }, 404);

  await sendWebhook(merchantId, 'subscription.cancelled', { subscription: rows[0] });
  return c.json({ ok: true, data: rows[0] });
});

export default app;
