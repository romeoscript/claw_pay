export { BagsClient } from './client.js';
export { PaymentRouter } from './payment-router.js';
export { FeeShareManager } from './fee-share-manager.js';
export type {
  BagsClientConfig,
  SwapRouteParams,
  SwapResult,
  FeeShareConfig,
  FeeShareClaimer,
  PartnerFeeStats,
  ClaimableFeesResult,
  PaymentSwapEvent,
} from './types.js';

import { BagsClient } from './client.js';
import { PaymentRouter } from './payment-router.js';
import { FeeShareManager } from './fee-share-manager.js';
import type { BagsClientConfig } from './types.js';

export function createBagsIntegration(config: BagsClientConfig): {
  client: BagsClient;
  router: PaymentRouter;
  feeShare: FeeShareManager;
} {
  const client = new BagsClient(config);
  return {
    client,
    router: new PaymentRouter(client),
    feeShare: new FeeShareManager(client),
  };
}
