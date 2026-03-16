import { BagsSDK } from '@bagsfm/bags-sdk';
import {
  Connection,
  Keypair,
  PublicKey,
  VersionedTransaction,
  sendAndConfirmRawTransaction,
  type BlockheightBasedTransactionConfirmationStrategy,
} from '@solana/web3.js';
import bs58 from 'bs58';
import type {
  BagsClientConfig,
  SwapRouteParams,
  SwapResult,
  PartnerFeeStats,
  FeeShareConfig,
  ClaimableFeesResult,
} from './types.js';

export class BagsClient {
  private sdk: BagsSDK;
  private connection: Connection;
  private payerKeypair: Keypair;
  private partnerWallet: PublicKey;
  private clawMint: PublicKey;
  private solMint: PublicKey;

  constructor(config: BagsClientConfig) {
    this.payerKeypair = Keypair.fromSecretKey(bs58.decode(config.payerPrivateKey));
    this.connection = new Connection(config.rpcUrl, config.commitment ?? 'confirmed');
    this.sdk = new BagsSDK(config.bagsApiKey, this.connection, config.commitment ?? 'confirmed');
    this.partnerWallet = new PublicKey(config.partnerWallet);
    this.clawMint = new PublicKey(config.clawMint);
    this.solMint = new PublicKey('So11111111111111111111111111111111111111112');
  }

  // ─── Partner Config ───────────────────────────────────────────────────────────

  async getPartnerConfig() {
    try {
      return await this.sdk.partner.getPartnerConfig(this.partnerWallet);
    } catch {
      return null;
    }
  }

  async initPartnerConfig(): Promise<string> {
    const existing = await this.getPartnerConfig();
    if (existing) return this.partnerWallet.toBase58();

    const { transaction, blockhash } =
      await this.sdk.partner.getPartnerConfigCreationTransaction(this.partnerWallet);

    return this._sendAndConfirm(transaction, blockhash.lastValidBlockHeight);
  }

  async getPartnerFeeStats(): Promise<PartnerFeeStats> {
    const stats = await this.sdk.partner.getPartnerConfigClaimStats(this.partnerWallet);
    return { claimedFees: stats.claimedFees, unclaimedFees: stats.unclaimedFees };
  }

  async claimPartnerFees(): Promise<string[]> {
    const txs = await this.sdk.partner.getPartnerConfigClaimTransactions(this.partnerWallet);
    const sigs: string[] = [];
    for (const { transaction, blockhash } of txs) {
      sigs.push(await this._sendAndConfirm(transaction, blockhash.lastValidBlockHeight));
    }
    return sigs;
  }

  // ─── Fee Share ────────────────────────────────────────────────────────────────

  async upsertFeeShareConfig(config: FeeShareConfig): Promise<string[]> {
    const totalBps = config.claimers.reduce((sum, c) => sum + c.bps, 0);
    if (totalBps !== 10000) throw new Error(`Fee share BPS must sum to 10000, got ${totalBps}`);

    const sigs: string[] = [];

    if (config.claimers.length > 15) {
      const { creationTransaction, extendTransactions } =
        await this.sdk.feeShareAdmin.getUpdateConfigLookupTableTransactions({
          feeClaimers: config.claimers.map((c) => ({
            user: new PublicKey(c.wallet),
            userBps: c.bps,
          })),
          payer: this.payerKeypair.publicKey,
        });

      sigs.push(await this._sendAndConfirm(creationTransaction, undefined));
      for (const tx of extendTransactions) {
        sigs.push(await this._sendAndConfirm(tx, undefined));
      }
    }

    const updateTxs = await this.sdk.feeShareAdmin.getUpdateConfigTransactions({
      feeClaimers: config.claimers.map((c) => ({
        user: new PublicKey(c.wallet),
        userBps: c.bps,
      })),
      payer: this.payerKeypair.publicKey,
      baseMint: this.clawMint,
    });

    for (const { transaction, blockhash } of updateTxs) {
      sigs.push(await this._sendAndConfirm(transaction, blockhash.lastValidBlockHeight));
    }

    return sigs;
  }

  // ─── Swap ─────────────────────────────────────────────────────────────────────

  async buildPaymentSwap(params: SwapRouteParams): Promise<{
    transaction: VersionedTransaction;
    estimatedOutLamports: number;
    priceImpactPct: string;
    requestId: string;
  }> {
    const { amountLamports, userPublicKey } = params;

    const forwardQuote = await this.sdk.trade.getQuote({
      inputMint: this.solMint,
      outputMint: this.clawMint,
      amount: amountLamports,
      slippageMode: 'auto',
    });

    const reverseQuote = await this.sdk.trade.getQuote({
      inputMint: this.clawMint,
      outputMint: this.solMint,
      amount: Number(forwardQuote.outAmount),
      slippageMode: 'auto',
    });

    const { transaction } = await this.sdk.trade.createSwapTransaction({
      quoteResponse: reverseQuote,
      userPublicKey: new PublicKey(userPublicKey),
    });

    return {
      transaction,
      estimatedOutLamports: Number(reverseQuote.outAmount),
      priceImpactPct: reverseQuote.priceImpactPct,
      requestId: reverseQuote.requestId,
    };
  }

  async getSwapQuote(amountLamports: number) {
    return this.sdk.trade.getQuote({
      inputMint: this.solMint,
      outputMint: this.clawMint,
      amount: amountLamports,
      slippageMode: 'auto',
    });
  }

  // ─── Holder Claims ────────────────────────────────────────────────────────────

  async getClaimableFeesForHolder(holderWallet: string): Promise<ClaimableFeesResult> {
    const wallet = new PublicKey(holderWallet);
    const positions = await this.sdk.fee.getAllClaimablePositions(wallet);
    return {
      wallet: holderWallet,
      positions: positions.map((p) => ({ raw: p })),
      totalPositions: positions.length,
    };
  }

  async buildClaimTransactions(holderWallet: string) {
    const wallet = new PublicKey(holderWallet);
    const positions = await this.sdk.fee.getAllClaimablePositions(wallet);
    const allTxs = [];
    for (const position of positions) {
      const txs = await this.sdk.fee.getClaimTransaction(wallet, position);
      allTxs.push(...txs);
    }
    return allTxs;
  }

  // ─── Utils ────────────────────────────────────────────────────────────────────

  async _sendAndConfirm(tx: VersionedTransaction, lastValidBlockHeight?: number): Promise<string> {
    tx.sign([this.payerKeypair]);
    const rawTx = Buffer.from(tx.serialize());

    if (lastValidBlockHeight !== undefined) {
      const blockhash = await this.connection.getLatestBlockhash('confirmed');
      const sig = await this.connection.sendRawTransaction(rawTx, { skipPreflight: false });
      const strategy: BlockheightBasedTransactionConfirmationStrategy = {
        signature: sig,
        blockhash: blockhash.blockhash,
        lastValidBlockHeight,
      };
      await this.connection.confirmTransaction(strategy, 'confirmed');
      return sig;
    }

    return sendAndConfirmRawTransaction(this.connection, rawTx, { commitment: 'confirmed' });
  }

  serializeTransaction(tx: VersionedTransaction): string {
    return Buffer.from(tx.serialize()).toString('base64');
  }

  deserializeTransaction(base64: string): VersionedTransaction {
    return VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
  }

  get payerPublicKey(): PublicKey { return this.payerKeypair.publicKey; }
  get sdkInstance(): BagsSDK { return this.sdk; }
}
