import { config } from '../config';
import { agentState } from '../harness/state';
import { checkCircuitBreaker } from './circuit-breaker';
import { calculatePositionSize, SizedTrade } from './position-sizer';
import { assessTokenSafety } from '../analysis/token-safety';
import { logger } from '../monitoring/logger';

export interface TradeSignal {
  action: 'BUY' | 'SELL';
  tokenMint: string;
  tokenSymbol: string;
  reason: string;
  confidence: number;
  suggestedSizePct: number;
  strategy: string;
}

export interface ApprovedTrade extends TradeSignal {
  sizing: SizedTrade;
  safetyScore?: number;
}

export interface RiskRejection {
  signal: TradeSignal;
  reason: string;
}

export async function evaluateTradeSignal(signal: TradeSignal): Promise<ApprovedTrade | RiskRejection> {
  // Check 1: Circuit breaker
  const circuitBreaker = checkCircuitBreaker();
  if (circuitBreaker.tripped) {
    return { signal, reason: `Circuit breaker: ${circuitBreaker.reason}` };
  }

  // Check 2: Cooldown after recent trade
  if (Date.now() - agentState.lastTradeTime < config.cooldownAfterTradeMs) {
    return { signal, reason: 'Trade cooldown active' };
  }

  // For BUY signals, run additional checks
  if (signal.action === 'BUY') {
    // Check 3: Open position limit
    if (agentState.positions.length >= config.maxPortfolioTokens) {
      return { signal, reason: `Max positions reached (${config.maxPortfolioTokens})` };
    }

    // Check 4: Already have position in this token
    if (agentState.getPosition(signal.tokenMint)) {
      return { signal, reason: 'Already have position in this token' };
    }

    // Check 5: Portfolio concentration
    const existingAllocation = agentState.positions
      .filter(p => p.tokenMint === signal.tokenMint)
      .reduce((sum, p) => {
        const price = agentState.tokenPrices.get(p.tokenMint) ?? 0;
        return sum + (p.amount * price);
      }, 0);
    const newAllocationPct = (existingAllocation / agentState.totalValueUsd) + signal.suggestedSizePct;
    if (newAllocationPct > config.maxSingleTokenPct) {
      return { signal, reason: `Would exceed max allocation ${(config.maxSingleTokenPct * 100)}% for single token` };
    }

    // Check 6: Token safety (skip for well-known tokens)
    const knownTokens = new Set([
      'So11111111111111111111111111111111111111112',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    ]);

    let safetyScore: number | undefined;
    if (!knownTokens.has(signal.tokenMint)) {
      try {
        const safety = await assessTokenSafety(signal.tokenMint);
        safetyScore = safety.score;
        if (!safety.safe) {
          return { signal, reason: `Token safety score ${safety.score}/100 below threshold (${config.sniperSafetyThreshold}). Warnings: ${safety.warnings.join(', ')}` };
        }
      } catch (err) {
        return { signal, reason: `Token safety check failed: ${(err as Error).message}` };
      }
    }

    // Check 7: Position sizing
    const sizing = calculatePositionSize(signal.suggestedSizePct, signal.strategy);
    if (!sizing.approved) {
      return { signal, reason: `Position sizing rejected: ${sizing.reason}` };
    }

    logger.info({
      action: signal.action,
      symbol: signal.tokenSymbol,
      strategy: signal.strategy,
      confidence: signal.confidence,
      sizeUsd: sizing.amountUsd.toFixed(2),
      safetyScore,
    }, 'Trade signal APPROVED');

    return { ...signal, sizing, safetyScore };
  }

  // SELL signals - less restrictive
  const sizing = calculatePositionSize(signal.suggestedSizePct, signal.strategy);
  return { ...signal, sizing };
}

export function isApproved(result: ApprovedTrade | RiskRejection): result is ApprovedTrade {
  return 'sizing' in result;
}
