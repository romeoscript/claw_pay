import type { Commitment } from '@solana/web3.js';

export interface BagsClientConfig {
  bagsApiKey: string;
  rpcUrl: string;
  payerPrivateKey: string;
  partnerWallet: string;
  clawMint: string;
  commitment?: Commitment;
}

export interface SwapRouteParams {
  amountLamports: number;
  userPublicKey: string;
}

export interface SwapResult {
  transactionBase64: string;
  estimatedOutLamports: number;
  priceImpactPct: string;
  requestId: string;
}

export interface FeeShareClaimer {
  wallet: string;
  bps: number;
}

export interface FeeShareConfig {
  claimers: FeeShareClaimer[];
}

export interface PartnerFeeStats {
  claimedFees: string;
  unclaimedFees: string;
}

export interface ClaimableFeesResult {
  wallet: string;
  positions: Array<{ raw: unknown }>;
  totalPositions: number;
}

export interface PaymentSwapEvent {
  paymentId: string;
  merchantWallet: string;
  payerWallet: string;
  amountLamports: number;
  netAmountLamports: number;
  bagsSwapSig: string;
  bagsRequestId: string;
  timestamp: Date;
}
