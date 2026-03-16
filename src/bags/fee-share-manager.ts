import type { BagsClient } from './client.js';
import type { FeeShareClaimer } from './types.js';

export class FeeShareManager {
  constructor(private readonly bags: BagsClient) {}

  async updateHolderDistribution(
    holderSnapshot: Array<{ wallet: string; clawBalance: bigint }>,
  ): Promise<string[]> {
    const totalBalance = holderSnapshot.reduce((sum, h) => sum + h.clawBalance, 0n);
    if (totalBalance === 0n) throw new Error('Cannot distribute to holders with zero total balance');

    const rawClaimers: FeeShareClaimer[] = holderSnapshot.map((h) => ({
      wallet: h.wallet,
      bps: Number((h.clawBalance * 10000n) / totalBalance),
    }));

    // Fix rounding drift — add remainder to largest holder
    const bpsSum = rawClaimers.reduce((sum, c) => sum + c.bps, 0);
    if (bpsSum !== 10000) {
      const largest = rawClaimers.sort((a, b) => b.bps - a.bps)[0];
      largest.bps += 10000 - bpsSum;
    }

    const claimers = rawClaimers.filter((c) => c.bps > 0);
    return this.bags.upsertFeeShareConfig({ claimers });
  }

  async claimTreasuryFees() {
    const stats = await this.bags.getPartnerFeeStats();
    const signatures = await this.bags.claimPartnerFees();
    return { signatures, stats };
  }

  async getHolderClaimableAmount(holderWallet: string) {
    return this.bags.getClaimableFeesForHolder(holderWallet);
  }

  async buildHolderClaimTransactions(holderWallet: string): Promise<string[]> {
    const txs = await this.bags.buildClaimTransactions(holderWallet);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return txs.map((tx) => this.bags.serializeTransaction(tx as any));
  }

  async getPartnerDashboardStats() {
    const [stats, config] = await Promise.all([
      this.bags.getPartnerFeeStats(),
      this.bags.getPartnerConfig(),
    ]);
    return {
      partnerWallet: this.bags.payerPublicKey.toBase58(),
      claimedFees: stats.claimedFees,
      unclaimedFees: stats.unclaimedFees,
      partnerConfigExists: config !== null,
      partnerConfigBps: (config as { bps?: number } | null)?.bps ?? 0,
      totalAccumulatedFees: (config as { totalAccumulatedFees?: bigint } | null)
        ?.totalAccumulatedFees?.toString() ?? '0',
    };
  }
}
