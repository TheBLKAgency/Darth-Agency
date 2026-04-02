import { BaseStrategy } from './base-strategy';
import { TradeSignal } from '../plugins/risk-manager';
import { agentState } from '../harness/state';
import { getRecentPools, getPumpFunGraduated, NewPool } from '../tools/pool-monitor';
import { getDexScreenerTokenInfo } from '../tools/token-info';
import { assessTokenSafety } from '../analysis/token-safety';
import { config } from '../config';
import { logger } from '../monitoring/logger';

// Track pools we've already evaluated to avoid re-checking
const evaluatedPools = new Set<string>();
const MAX_POOL_AGE_MS = 5 * 60_000; // Only consider pools < 5 minutes old

export class SniperStrategy extends BaseStrategy {
  readonly name = 'sniper';
  readonly description = 'New token sniping on Raydium pools and Pump.fun graduated tokens';

  async scan(): Promise<TradeSignal[]> {
    const signals: TradeSignal[] = [];

    // Check exits on sniper positions (tight take-profit/stop-loss)
    for (const position of agentState.positions) {
      if (position.strategy !== this.name) continue;

      const currentPrice = agentState.tokenPrices.get(position.tokenMint);
      if (!currentPrice) continue;

      const pnlPct = (currentPrice - position.entryPrice) / position.entryPrice;

      // Take profit at 100%+ gain
      if (pnlPct >= config.sniperTakeProfitPct) {
        signals.push(this.createSignal(
          'SELL',
          position.tokenMint,
          position.tokenSymbol,
          `Sniper take-profit: +${(pnlPct * 100).toFixed(1)}%`,
          0.9,
          1.0,
        ));
      }

      // Stop loss at 30% drawdown
      if (pnlPct <= -config.sniperStopLossPct) {
        signals.push(this.createSignal(
          'SELL',
          position.tokenMint,
          position.tokenSymbol,
          `Sniper stop-loss: ${(pnlPct * 100).toFixed(1)}%`,
          0.95,
          1.0,
        ));
      }
    }

    // Scan for new opportunities
    const candidates: NewPool[] = [];

    // Source 1: Raydium new pools (from WebSocket monitor)
    const recentPools = getRecentPools()
      .filter(p => Date.now() - p.timestamp < MAX_POOL_AGE_MS)
      .filter(p => !evaluatedPools.has(p.poolAddress));
    candidates.push(...recentPools);

    // Source 2: Pump.fun graduated tokens
    try {
      const pumpFunTokens = await getPumpFunGraduated();
      const newPumpFun = pumpFunTokens
        .filter(p => !evaluatedPools.has(p.baseMint))
        .slice(0, 5); // Only check top 5
      candidates.push(...newPumpFun);
    } catch {
      // Pump.fun API might be unavailable
    }

    // Evaluate each candidate
    for (const pool of candidates) {
      const mint = pool.baseMint;
      if (!mint || evaluatedPools.has(mint)) continue;
      evaluatedPools.add(mint);

      // Clean up old entries
      if (evaluatedPools.size > 1000) {
        const entries = Array.from(evaluatedPools);
        entries.slice(0, 500).forEach(e => evaluatedPools.delete(e));
      }

      try {
        // Get market data
        const dexInfo = await getDexScreenerTokenInfo(mint);
        if (!dexInfo) continue;

        // Quick filters
        if (dexInfo.liquidity < config.minLiquidityUsd) {
          logger.debug({ symbol: dexInfo.symbol, liquidity: dexInfo.liquidity }, 'Sniper: skipping low liquidity');
          continue;
        }

        // Run safety assessment
        const safety = await assessTokenSafety(mint);
        if (!safety.safe) {
          logger.debug({ symbol: dexInfo.symbol, score: safety.score, warnings: safety.warnings }, 'Sniper: token failed safety');
          continue;
        }

        // Score the opportunity
        let confidence = 0.3; // Base confidence for new tokens

        // Higher confidence for higher safety score
        if (safety.score >= 100) confidence += 0.2;
        else if (safety.score >= 75) confidence += 0.1;

        // Volume momentum
        if (dexInfo.priceChange5m > 10) confidence += 0.1;
        if (dexInfo.txns24h.buys > dexInfo.txns24h.sells * 2) confidence += 0.1;

        // Liquidity depth
        if (dexInfo.liquidity > 50_000) confidence += 0.05;
        if (dexInfo.liquidity > 100_000) confidence += 0.05;

        signals.push(this.createSignal(
          'BUY',
          mint,
          dexInfo.symbol,
          `New ${pool.source} token. Safety: ${safety.score}/100. Liq: $${dexInfo.liquidity.toFixed(0)}. 5m: +${dexInfo.priceChange5m.toFixed(1)}%`,
          confidence,
          config.sniperMaxSizePct,
        ));

        logger.info({
          symbol: dexInfo.symbol,
          source: pool.source,
          safety: safety.score,
          liquidity: dexInfo.liquidity,
          confidence,
        }, 'Sniper BUY signal');

      } catch (err) {
        logger.debug({ mint, error: (err as Error).message }, 'Sniper: evaluation failed');
      }
    }

    return signals;
  }
}
