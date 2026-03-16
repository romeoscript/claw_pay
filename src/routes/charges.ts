import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { sql } from '../db/index.js';
import { auth } from '../middleware/index.js';
import { type Env } from '../types.js';
import { getBags } from '../services/bags.js';
import { sendWebhook } from '../services/webhook.js';

const app = new Hono<Env>();
app.use('*', auth);

const createSchema = z.object({
  amountLamports: z.number().int().positive(),
  payerWallet: z.string().min(32).max(44),
  memo: z.string().max(200).optional(),
});

const confirmSchema = z.object({
  paymentId: z.string().uuid(),
  txSignature: z.string().min(64),
});

// Step 1 — build the unsigned Bags swap tx for the agent to sign
app.post('/', zValidator('json', createSchema), async (c) => {
  const merchantId = c.get('merchantId');
  const merchantWallet = c.get('merchantWallet');
  const { amountLamports, payerWallet, memo } = c.req.valid('json');

  const rows = await sql<{ id: string }[]>`
    INSERT INTO payments (merchant_id, amount_lamports, status, memo)
    VALUES (${merchantId}, ${amountLamports}, 'pending', ${memo ?? null})
    RETURNING id
  `;
  const paymentId = rows[0].id;

  const { transactionBase64, estimatedOutLamports, requestId } =
    await getBags().router.buildPaymentTransaction(
      paymentId, amountLamports, payerWallet, merchantWallet,
    );

  return c.json({ ok: true, data: { paymentId, transactionBase64, estimatedOutLamports, requestId } }, 201);
});

// Step 2 — agent signed + broadcast; we record confirmation
app.post('/confirm', zValidator('json', confirmSchema), async (c) => {
  const merchantId = c.get('merchantId');
  const { paymentId, txSignature } = c.req.valid('json');

  const pending = await sql<{ id: string; amountLamports: number }[]>`
    SELECT id, amount_lamports FROM payments
    WHERE id = ${paymentId} AND merchant_id = ${merchantId} AND status = 'pending'
  `;
  if (!pending.length) return c.json({ ok: false, error: 'Payment not found' }, 404);

  const rows = await sql`
    UPDATE payments
    SET status = 'completed', tx_signature = ${txSignature}, bags_swap_sig = ${txSignature}
    WHERE id = ${paymentId}
    RETURNING *
  `;

  await sendWebhook(merchantId, 'payment.completed', { payment: rows[0] });
  return c.json({ ok: true, data: rows[0] });
});

// GET /charges — list merchant payments
app.get('/', async (c) => {
  const merchantId = c.get('merchantId');
  const rows = await sql`
    SELECT * FROM payments WHERE merchant_id = ${merchantId}
    ORDER BY created_at DESC LIMIT 50
  `;
  return c.json({ ok: true, data: rows });
});

export default app;
