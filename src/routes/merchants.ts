import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { sql } from '../db/index.js';
import crypto from 'node:crypto';

const app = new Hono();

const registerSchema = z.object({
  wallet: z.string().min(32).max(44),
  name: z.string().min(1).max(100).optional(),
  webhookUrl: z.string().url().optional(),
});

// POST /merchants/register — idempotent
app.post('/register', zValidator('json', registerSchema), async (c) => {
  const { wallet, name, webhookUrl } = c.req.valid('json');

  const existing = await sql<{ id: string; apiKey: string }[]>`
    SELECT id, api_key FROM merchants WHERE wallet = ${wallet}
  `;
  if (existing.length) {
    return c.json({ ok: true, data: { merchantId: existing[0].id, apiKey: existing[0].apiKey } });
  }

  const apiKey = `cpay_live_${crypto.randomBytes(24).toString('hex')}`;
  const rows = await sql<{ id: string }[]>`
    INSERT INTO merchants (wallet, api_key, name, webhook_url)
    VALUES (${wallet}, ${apiKey}, ${name ?? null}, ${webhookUrl ?? null})
    RETURNING id
  `;

  return c.json({ ok: true, data: { merchantId: rows[0].id, apiKey } }, 201);
});

export default app;
