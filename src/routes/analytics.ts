import { Hono } from 'hono';
import { sql } from '../db/index.js';
import { auth } from '../middleware/index.js';
import { type Env } from '../types.js';

const app = new Hono<Env>();
app.use('*', auth);

app.get('/', async (c) => {
  const merchantId = c.get('merchantId');

  const revenue = await sql<{ total: string; completed: string }[]>`
    SELECT
      COALESCE(SUM(amount_lamports), 0)::TEXT AS total,
      COALESCE(SUM(CASE WHEN status = 'completed' THEN amount_lamports ELSE 0 END), 0)::TEXT AS completed
    FROM payments WHERE merchant_id = ${merchantId}
  `;

  const subs = await sql<{ active: string; total: string }[]>`
    SELECT
      COUNT(*) FILTER (WHERE s.status = 'active')::TEXT AS active,
      COUNT(*)::TEXT AS total
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE p.merchant_id = ${merchantId}
  `;

  const mrr = await sql<{ mrr: string }[]>`
    SELECT COALESCE(SUM(
      CASE p.interval
        WHEN 'month' THEN p.amount_lamports
        WHEN 'week'  THEN p.amount_lamports * 4
        WHEN 'day'   THEN p.amount_lamports * 30
        ELSE 0
      END
    ), 0)::TEXT AS mrr
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE p.merchant_id = ${merchantId} AND s.status = 'active'
  `;

  return c.json({
    ok: true,
    data: {
      totalRevenueLamports: revenue[0].total,
      completedRevenueLamports: revenue[0].completed,
      activeSubscriptions: subs[0].active,
      totalSubscriptions: subs[0].total,
      mrrLamports: mrr[0].mrr,
    },
  });
});

export default app;
