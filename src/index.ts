import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';

import { migrate } from './db/index.js';
import { auth } from './middleware/index.js';
import merchantsRoute from './routes/merchants.js';
import plansRoute from './routes/plans.js';
import subscriptionsRoute from './routes/subscriptions.js';
import chargesRoute from './routes/charges.js';
import checkoutRoute from './routes/checkout.js';
import analyticsRoute from './routes/analytics.js';
import type { Env } from './types.js';

const app = new Hono<Env>();

app.use('*', cors());
app.use('*', logger());

app.onError((err, c) => {
  console.error('[error]', err.message);
  return c.json({ ok: false, error: 'Internal server error' }, 500);
});

app.route('/merchants', merchantsRoute);
app.route('/plans', plansRoute);
app.route('/subscriptions', subscriptionsRoute);
app.route('/charges', chargesRoute);
app.route('/checkout', checkoutRoute);
app.route('/analytics', analyticsRoute);

app.get('/health', (c) => c.json({ ok: true, version: '0.1.0' }));

const PORT = Number(process.env.PORT ?? 3000);

async function start() {
  if (process.env.DATABASE_URL) {
    await migrate();
  } else {
    console.warn('[boot] DATABASE_URL not set — skipping migrations');
  }

  const { serve } = await import('@hono/node-server');
  serve({ fetch: app.fetch, port: PORT }, () => {
    console.log(`[api] ClawPay API on http://localhost:${PORT}`);
  });
}

start().catch(console.error);
