import { BaseStrategy } from './base-strategy';
import { TradeSignal } from '../plugins/risk-manager';
import { agentState } from '../harness/state';
import { getTopTokensByVolume, DexScreenerTokenInfo } from '../tools/token-info';
import { analyzeCandles, isBullishMACDCrossover, OHLCV } from '../analysis/technical';
import { config } from '../config';
import { logger } from '../monitoring/logger';

// Candle cache for momentum tokens
const momentumCandles: Map<string, OHLCV[]> = new Map();

function updateCandleCache(token: DexScreenerTokenInfo): OHLCV[] {
  const cached = momentumCandles.get(token.mint) ?? [];
  const now = Date.now();
  const lastCandle = cached[cached.length - 1];

  if (!lastCandle || now - lastCandle.timestamp > 60_000) {
    const spread = token.priceUsd * 0.005;
    cached.push({
      open: token.priceUsd / (1 + token.priceChange1h / 100 / 24),
      high: token.priceUsd + spread,
      low: token.priceUsd - spread,
      close: token.priceUsd,
      volume: token.volume24h / 24,
      timestamp: now,
    });
    while (cached.length > 100) cached.shift();
    momentumCandles.set(token.mint, cached);
  }

  return cached;
}

export class MomentumStrategy extends BaseStrategy {
  readonly name = 'momentum';
  readonly description = 'Trend following on high-volume tokens using RSI + MACD + volume';

  async scan(): Promise<TradeSignal[]> {
    const signals: TradeSignal[] = [];

    // Check exits on existing momentum positions
    for (const position of agentState.positions) {
      if (position.strategy !== this.name) continue;

      const currentPrice = agentState.tokenPrices.get(position.tokenMint);
      if (!currentPrice) continue;

      const candles = momentumCandles.get(position.tokenMint) ?? [];
      if (candles.length < 20) continue;

      const ta = analyzeCandles(candles);

      // Sell if RSI overbought
      if (ta.rsi && ta.rsi > 80) {
        signals.push(this.createSignal(
          'SELL',
          position.tokenMint,
          position.tokenSymbol,
          `RSI overbought at ${ta.rsi.toFixed(1)}`,
          0.75,
          1.0,
        ));
      }

      // Sell on bearish MACD
      if (ta.macd && ta.macd.histogram < 0 && candles.length >= 2) {
        const prevCandles = candles.slice(0, -1);
        const prevTa = analyzeCandles(prevCandles);
        if (prevTa.macd && prevTa.macd.histogram > 0) {
          signals.push(this.createSignal(
            'SELL',
            position.tokenMint,
            position.tokenSymbol,
            'Bearish MACD crossover',
            0.7,
            1.0,
          ));
        }
      }
    }

    // Scan for new momentum opportunities
    const topTokens = await getTopTokensByVolume(50);

    for (const token of topTokens) {
      // Skip tokens we already hold
      if (agentState.getPosition(token.mint)) continue;

      // Skip low liquidity
      if (token.liquidity < config.minLiquidityUsd) continue;

      // Skip tokens with negative 24h trend (we want uptrend)
      if (token.priceChange24h < 0) continue;

      const candles = updateCandleCache(token);
      if (candles.length < 20) continue;

      const ta = analyzeCandles(candles);

      // BUY conditions:
      // 1. RSI between 40-70 (rising but not overbought)
      // 2. MACD bullish (histogram positive or crossing)
      // 3. Volume above average
      const rsiOk = ta.rsi !== null && ta.rsi > 40 && ta.rsi < 70;
      const macdBullish = ta.macd !== null && ta.macd.histogram > 0;
      const volumeStrong = ta.volumeTrend > 1.5;
      const priceAboveSma = ta.sma20 !== null && token.priceUsd > ta.sma20;

      if (rsiOk && macdBullish && volumeStrong) {
        let confidence = 0.4;
        if (priceAboveSma) confidence += 0.1;
        if (ta.rsi! > 50 && ta.rsi! < 65) confidence += 0.1; // Sweet spot
        if (ta.volumeTrend > 2.0) confidence += 0.1;
        if (token.priceChange1h > 3) confidence += 0.05;

        signals.push(this.createSignal(
          'BUY',
          token.mint,
          token.symbol,
          `Momentum: RSI ${ta.rsi?.toFixed(1)}, MACD histogram ${ta.macd?.histogram.toFixed(4)}, Vol ${ta.volumeTrend.toFixed(1)}x. 1h: +${token.priceChange1h.toFixed(1)}%`,
          confidence,
          0.10, // 10% of portfolio
        ));

        logger.info({
          symbol: token.symbol,
          rsi: ta.rsi,
          macdHist: ta.macd?.histogram,
          volumeTrend: ta.volumeTrend,
          price: token.priceUsd,
        }, 'Momentum BUY signal');
      }
    }

    return signals;
  }
}
