import type { BagsClient } from './client.js';
import type { SwapResult, PaymentSwapEvent } from './types.js';

export class PaymentRouter {
  constructor(private readonly bags: BagsClient) {}

  async buildPaymentTransaction(
    paymentId: string,
    amountLamports: number,
    payerWallet: string,
    _merchantWallet: string,
  ): Promise<SwapResult & { paymentId: string }> {
    if (amountLamports <= 0) throw new Error('Payment amount must be positive');

    const { transaction, estimatedOutLamports, priceImpactPct, requestId } =
      await this.bags.buildPaymentSwap({ amountLamports, userPublicKey: payerWallet });

    return {
      paymentId,
      transactionBase64: this.bags.serializeTransaction(transaction),
      estimatedOutLamports,
      priceImpactPct,
      requestId,
    };
  }

  async confirmPayment(
    txSignature: string,
    paymentId: string,
    amountLamports: number,
    payerWallet: string,
    merchantWallet: string,
    requestId: string,
  ): Promise<PaymentSwapEvent> {
    return {
      paymentId,
      merchantWallet,
      payerWallet,
      amountLamports,
      netAmountLamports: Math.floor(amountLamports * 0.98),
      bagsSwapSig: txSignature,
      bagsRequestId: requestId,
      timestamp: new Date(),
    };
  }

  async getPaymentFeeEstimate(amountLamports: number) {
    const quote = await this.bags.getSwapQuote(amountLamports);
    const outAmount = Number(quote.outAmount);
    const feeLamports = amountLamports - outAmount;
    return {
      inputLamports: amountLamports,
      estimatedOutputLamports: outAmount,
      bagsFeeLamports: feeLamports,
      bagsFeePercent: ((feeLamports / amountLamports) * 100).toFixed(2),
      priceImpactPct: quote.priceImpactPct,
    };
  }
}
