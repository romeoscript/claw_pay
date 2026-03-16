import { createBagsIntegration } from '../bags/index.js';

type BagsIntegration = ReturnType<typeof createBagsIntegration>;
let instance: BagsIntegration | null = null;

export function getBags(): BagsIntegration {
  if (!instance) {
    const required = (k: string) => {
      const v = process.env[k];
      if (!v) throw new Error(`${k} env var is required`);
      return v;
    };
    instance = createBagsIntegration({
      bagsApiKey:      required('BAGS_API_KEY'),
      rpcUrl:          required('SOLANA_RPC_URL'),
      payerPrivateKey: required('TREASURY_PRIVATE_KEY'),
      partnerWallet:   required('PARTNER_WALLET'),
      clawMint:        required('CLAW_MINT'),
    });
  }
  return instance;
}
