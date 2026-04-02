import { TradeSignal } from '../plugins/risk-manager';

export abstract class BaseStrategy {
  abstract readonly name: string;
  abstract readonly description: string;

  abstract scan(): Promise<TradeSignal[]>;

  protected createSignal(
    action: 'BUY' | 'SELL',
    tokenMint: string,
    tokenSymbol: string,
    reason: string,
    confidence: number,
    suggestedSizePct: number,
  ): TradeSignal {
    return {
      action,
      tokenMint,
      tokenSymbol,
      reason,
      confidence: Math.max(0, Math.min(1, confidence)),
      suggestedSizePct,
      strategy: this.name,
    };
  }
}
