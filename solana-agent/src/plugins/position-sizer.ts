import { config } from '../config';
import { agentState } from '../harness/state';
import { logger } from '../monitoring/logger';

export interface SizedTrade {
  amountUsd: number;
  amountSol: number;
  sizePct: number;
  approved: boolean;
  reason?: string;
}

export function calculatePositionSize(
  suggestedPct: number,
  strategy: string,
): SizedTrade {
  const portfolioValue = agentState.totalValueUsd;
  const solPrice = agentState.tokenPrices.get('So11111111111111111111111111111111111111112') ?? 0;

  if (portfolioValue <= 0 || solPrice <= 0) {
    return { amountUsd: 0, amountSol: 0, sizePct: 0, approved: false, reason: 'Portfolio value or SOL price unknown' };
  }

  // Cap at strategy-specific limits
  let maxPct = config.maxPositionSizePct;
  if (strategy === 'sniper') {
    maxPct = config.sniperMaxSizePct;
  }

  const sizePct = Math.min(suggestedPct, maxPct);
  const amountUsd = portfolioValue * sizePct;

  // Min trade size check
  if (amountUsd < config.minTradeUsd) {
    return {
      amountUsd: 0,
      amountSol: 0,
      sizePct: 0,
      approved: false,
      reason: `Trade size $${amountUsd.toFixed(2)} below minimum $${config.minTradeUsd}`,
    };
  }

  // Leave some SOL for transaction fees
  const reserveSol = 0.01;
  const availableSol = Math.max(0, agentState.solBalance - reserveSol);
  const maxAmountSol = availableSol;
  const amountSol = Math.min(amountUsd / solPrice, maxAmountSol);
  const actualAmountUsd = amountSol * solPrice;

  if (amountSol <= 0) {
    return { amountUsd: 0, amountSol: 0, sizePct: 0, approved: false, reason: 'Insufficient SOL balance' };
  }

  logger.debug({
    strategy,
    sizePct: (sizePct * 100).toFixed(1) + '%',
    amountUsd: actualAmountUsd.toFixed(2),
    amountSol: amountSol.toFixed(6),
  }, 'Position sized');

  return {
    amountUsd: actualAmountUsd,
    amountSol,
    sizePct,
    approved: true,
  };
}
