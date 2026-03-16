import postgres from 'postgres';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

export const sql = postgres(process.env.DATABASE_URL, {
  max: 10,
  idle_timeout: 30,
  transform: postgres.camel,
});

export async function migrate() {
  await sql`
    CREATE TABLE IF NOT EXISTS merchants (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      wallet      TEXT NOT NULL UNIQUE,
      api_key     TEXT NOT NULL UNIQUE,
      name        TEXT,
      webhook_url TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS plans (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      merchant_id     UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
      name            TEXT NOT NULL,
      amount_lamports BIGINT NOT NULL CHECK (amount_lamports > 0),
      currency        TEXT NOT NULL DEFAULT 'SOL',
      interval        TEXT NOT NULL CHECK (interval IN ('month','week','day','once')),
      active          BOOLEAN NOT NULL DEFAULT TRUE,
      metadata        JSONB NOT NULL DEFAULT '{}',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      plan_id              UUID NOT NULL REFERENCES plans(id),
      subscriber_wallet    TEXT NOT NULL,
      status               TEXT NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active','cancelled','past_due','expired')),
      current_period_start TIMESTAMPTZ NOT NULL,
      current_period_end   TIMESTAMPTZ NOT NULL,
      created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      cancelled_at         TIMESTAMPTZ
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS payments (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      merchant_id     UUID NOT NULL REFERENCES merchants(id),
      subscription_id UUID REFERENCES subscriptions(id),
      amount_lamports BIGINT NOT NULL CHECK (amount_lamports > 0),
      status          TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','completed','failed')),
      tx_signature    TEXT,
      bags_swap_sig   TEXT,
      memo            TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS webhook_events (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      merchant_id UUID NOT NULL REFERENCES merchants(id),
      event_type  TEXT NOT NULL,
      payload     JSONB NOT NULL,
      delivered   BOOLEAN NOT NULL DEFAULT FALSE,
      attempts    INT NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS checkout_sessions (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      plan_id     UUID NOT NULL REFERENCES plans(id),
      success_url TEXT NOT NULL,
      cancel_url  TEXT NOT NULL,
      used        BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at  TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 minutes',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  console.log('[db] migrations done');
}
