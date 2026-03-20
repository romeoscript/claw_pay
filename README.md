
# @clawpay/sdk

Stripe-like payments for Solana agents. Every payment routes through Bags, generating fee share for $CLAW holders.

## Install

```bash
npm install @clawpay/sdk
```

## Quick start

```typescript
import { ClawPay } from '@clawpay/sdk';

const clawpay = new ClawPay({
  apiKey: 'cpay_live_...',
  baseUrl: 'https://api.clawpay.xyz', // or your self-hosted URL
});
```

## Plans

```typescript
// Create a recurring plan
const plan = await clawpay.plans.create({
  name: 'Pro Agent Access',
  amountLamports: 500_000_000, // 0.5 SOL
  interval: 'month',
});

// List all plans
const plans = await clawpay.plans.list();

// Get a plan
const plan = await clawpay.plans.get('plan_id');

// Deactivate (soft delete)
await clawpay.plans.deactivate('plan_id');
```

## Subscriptions

```typescript
// Subscribe a wallet to a plan
const sub = await clawpay.subscriptions.create({
  planId: plan.id,
  subscriberWallet: 'ABC...wallet',
});

// List active subscriptions
const active = await clawpay.subscriptions.list({ status: 'active' });

// Cancel
await clawpay.subscriptions.cancel(sub.id);
```

## Charges (agent payments)

For agents paying per-call / per-use. Two-step flow — build tx, sign, confirm:

```typescript
// Step 1: build the unsigned Bags swap transaction
const intent = await clawpay.charges.create({
  amountLamports: 10_000_000, // 0.01 SOL
  payerWallet: agentWallet,
  memo: 'getTokenPrice API call',
});

// Step 2: agent signs + broadcasts intent.transactionBase64, then confirms
const payment = await clawpay.charges.confirm({
  paymentId: intent.paymentId,
  txSignature: broadcastedSignature,
});
```

## Checkout (hosted page for humans)

```typescript
const session = await clawpay.checkout.create({
  planId: plan.id,
  successUrl: 'https://myapp.com/success',
  cancelUrl: 'https://myapp.com/cancel',
});

// Redirect user to session.url
```

## Analytics

```typescript
const stats = await clawpay.analytics.get();
// { mrrLamports, activeSubscriptions, completedRevenueLamports, ... }
```

## Error handling

```typescript
import { ClawPayError } from '@clawpay/sdk';

try {
  await clawpay.plans.get('bad-id');
} catch (e) {
  if (e instanceof ClawPayError) {
    console.log(e.message, e.status, e.code);
  }
}
```
