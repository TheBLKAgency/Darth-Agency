import { BaseStrategy } from './base-strategy';
import { MeanReversionStrategy } from './mean-reversion';
import { MomentumStrategy } from './momentum';
import { SniperStrategy } from './sniper';
import { agentState } from '../harness/state';
import { config } from '../config';
import { analyzeCandles, OHLCV } from '../analysis/technical';
import { logger } from '../monitoring/logger';

export type MarketRegime = 'trending' | 'ranging' | 'volatile';

const solCandles: OHLCV[] = [];

export function updateSolCandle(price: number, volume: number): void {
  const now = Date.now();
  const last = solCandles[solCandles.length - 1];
  if (!last || now - last.timestamp > 60_000) {
    const spread = price * 0.003;
    solCandles.push({
      open: last?.close ?? price,
      high: price + spread,
      low: price - spread,
      close: price,
      volume,
      timestamp: now,
    });
    while (solCandles.length > 200) solCandles.shift();
  }
}

export function detectMarketRegime(): MarketRegime {
  if (solCandles.length < 30) return 'ranging'; // Default when insufficient data

  const ta = analyzeCandles(solCandles);

  // ADX > 25 = trending market
  if (ta.adx !== null && ta.adx > 25) return 'trending';

  // High volume with big moves = volatile
  if (ta.volumeTrend > 2.0) return 'volatile';

  // Low ADX, normal volume = ranging
  return 'ranging';
}

export class StrategySelector {
  private strategies: Map<string, BaseStrategy> = new Map();

  constructor() {
    this.strategies.set('mean-reversion', new MeanReversionStrategy());
    this.strategies.set('momentum', new MomentumStrategy());
    this.strategies.set('sniper', new SniperStrategy());
  }

  getActiveStrategies(): BaseStrategy[] {
    const regime = detectMarketRegime();
    const weights = agentState.strategyWeights;

    // Use state weights if LLM advisor has set them, otherwise use config + regime
    const effectiveWeights: Record<string, number> = Object.keys(weights).length > 0
      ? weights
      : this.getRegimeWeights(regime);

    // Sort strategies by weight (highest first)
    const sorted = Array.from(this.strategies.entries())
      .map(([name, strategy]) => ({
        strategy,
        weight: effectiveWeights[name] ?? 0,
      }))
      .filter(s => s.weight > 0)
      .sort((a, b) => b.weight - a.weight);

    logger.debug({
      regime,
      strategies: sorted.map(s => `${s.strategy.name}:${(s.weight * 100).toFixed(0)}%`),
    }, 'Strategy selection');

    return sorted.map(s => s.strategy);
  }

  private getRegimeWeights(regime: MarketRegime): Record<string, number> {
    switch (regime) {
      case 'trending':
        return {
          momentum: 0.50,
          sniper: 0.30,
          'mean-reversion': 0.20,
        };
      case 'ranging':
        return {
          'mean-reversion': 0.45,
          momentum: 0.25,
          sniper: 0.30,
        };
      case 'volatile':
        return {
          sniper: 0.45,
          momentum: 0.35,
          'mean-reversion': 0.20,
        };
    }
  }

  getStrategy(name: string): BaseStrategy | undefined {
    return this.strategies.get(name);
  }

  getAllStrategies(): BaseStrategy[] {
    return Array.from(this.strategies.values());
  }
}
