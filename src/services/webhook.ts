import { sql } from '../db/index.js';

type EventType =
  | 'subscription.created' | 'subscription.cancelled' | 'subscription.renewed'
  | 'payment.completed' | 'payment.failed';

export async function sendWebhook(
  merchantId: string,
  eventType: EventType,
  payload: Record<string, unknown>,
) {
  await sql`
    INSERT INTO webhook_events (merchant_id, event_type, payload)
    VALUES (${merchantId}, ${eventType}, ${JSON.stringify(payload)})
  `;

  const merchants = await sql<{ webhookUrl: string | null }[]>`
    SELECT webhook_url FROM merchants WHERE id = ${merchantId}
  `;
  const url = merchants[0]?.webhookUrl;
  if (!url) return;

  // Fire-and-forget — don't block the response
  deliver(merchantId, eventType, payload, url).catch(
    (e: Error) => console.error('[webhook] delivery failed:', e.message),
  );
}

async function deliver(
  merchantId: string,
  eventType: string,
  payload: Record<string, unknown>,
  url: string,
) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: eventType, ...payload }),
      signal: AbortSignal.timeout(5000),
    });

    await sql`
      UPDATE webhook_events SET delivered = ${res.ok}, attempts = attempts + 1
      WHERE merchant_id = ${merchantId} AND event_type = ${eventType}
        AND delivered = FALSE ORDER BY created_at DESC LIMIT 1
    `;
  } catch {
    await sql`
      UPDATE webhook_events SET attempts = attempts + 1
      WHERE merchant_id = ${merchantId} AND event_type = ${eventType}
        AND delivered = FALSE ORDER BY created_at DESC LIMIT 1
    `;
  }
}
