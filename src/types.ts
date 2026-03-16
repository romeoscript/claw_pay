import type { Context } from 'hono';

// ─── Hono context variables ───────────────────────────────────────────────────
// Set by auth middleware, available in all protected routes via c.get(...)

export type Env = {
  Variables: {
    merchantId: string;
    merchantWallet: string;
  };
};

export type AppContext = Context<Env>;

// Cast unknown metadata to any so postgres json() is happy.
// Our metadata is always a plain object — safe.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const asJson = (v: unknown): any => v;
