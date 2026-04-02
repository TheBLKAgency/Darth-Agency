import { BaseStrategy } from './base-strategy';
import { TradeSignal } from '../plugins/risk-manager';
import { agentState } from '../harness/state';
import { getDexScreenerTokenInfo } from '../tools/token-info';
import { MEAN_REVERSION_WATCHLIST, TOKENS } from '../utils/constants';
import { analyzeCandles, OHLCV } from '../analysis/technical';
import { logger } from '../monitoring/logger';
import fetch from 'cross-fetch';

// In-memory candle cache per token
const candleCache: Map<string, OHLCV[]> = new Map();

async function fetchCandles(mint: string, interval: string = '1h', limit: number = 50): Promise<OHLCV[]> {
  try {
    // Use DexScreener for historical price data
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`);
    if (!res.ok) return candleCache.get(mint) ?? [];
    const data = await res.json();
    const pair = data.pairs?.[0];
    if (!pair) return candleCache.get(mint) ?? [];

    // DexScreener doesn't provide candles directly, so we build from price snapshots
    // For a real system, you'd use Birdeye or a dedicated candle API
    // Here we generate synthetic candles from current price + price changes
    const price = Number(pair.priceUsd ?? 0);
    const change1h = Number(pair.priceChange?.h1 ?? 0) / 100;
    const change6h = Number(pair.priceChange?.h6 ?? 0) / 100;
    const change24h = Number(pair.priceChange?.h24 ?? 0) / 100;
    const volume = Number(pair.volume?.h24 ?? 0);

    const now = Date.now();
    const cached = candleCache.get(mint) ?? [];

    // Add new candle if enough time has passed
    const lastCandle = cached[cached.length - 1];
    if (!lastCandle || now - lastCandle.timestamp > 60_000) {
      const spread = price * 0.005; // 0.5% spread for high/low estimation
      cached.push({
        open: price / (1 + change1h / 24),
        high: price + spread,
        low: price - spread,
        close: price,
        volume: volume / 24,
        timestamp: now,
      });

      // Keep last 100 candles
      while (cached.length > 100) cached.shift();
      candleCache.set(mint, cached);
    }

    return cached;
  } catch (err) {
    return candleCache.get(mint) ?? [];
  }
}

export class MeanReversionStrategy extends BaseStrategy {
  readonly name = 'mean-reversion';
  readonly description = 'Buy dips on established tokens using Bollinger Bands + RSI';

  async scan(): Promise<TradeSignal[]> {
    const signals: TradeSignal[] = [];

    // Check for exit signals on existing positions
    for (const position of agentState.positions) {
      if (position.strategy !== this.name) continue;

      const currentPrice = agentState.tokenPrices.get(position.tokenMint);
      if (!currentPrice) continue;

      const candles = await fetchCandles(position.tokenMint);
      if (candles.length < 20) continue;

      const ta = analyzeCandles(candles);

      // Sell at middle band (mean)
      if (ta.bollingerBands && currentPrice >= ta.bollingerBands.middle) {
        signals.push(this.createSignal(
          'SELL',
          position.tokenMint,
          position.tokenSymbol,
          `Price reached middle Bollinger Band ($${ta.bollingerBands.middle.toFixed(6)})`,
          0.7,
          1.0,
        ));
      }

      // Sell if RSI overbought
      if (ta.rsi && ta.rsi > 75) {
        signals.push(this.createSignal(
          'SELL',
          position.tokenMint,
          position.tokenSymbol,
          `RSI overbought at ${ta.rsi.toFixed(1)}`,
          0.65,
          1.0,
        ));
      }
    }

    // Scan watchlist for buy opportunities
    for (const mint of MEAN_REVERSION_WATCHLIST) {
      // Skip if already holding
      if (agentState.getPosition(mint)) continue;

      const candles = await fetchCandles(mint);
      if (candles.length < 20) continue;

      const ta = analyzeCandles(candles);
      const currentPrice = candles[candles.length - 1]?.close ?? 0;
      if (currentPrice === 0) continue;

      // BUY when price touches lower Bollinger Band AND RSI oversold
      const atLowerBand = ta.bollingerBands && currentPrice <= ta.bollingerBands.lower;
      const oversold = ta.rsi !== null && ta.rsi < 30;

      if (atLowerBand && oversold) {
        const dexInfo = await getDexScreenerTokenInfo(mint);
        const symbol = dexInfo?.symbol ?? mint.slice(0, 6);

        let confidence = 0.5;
        if (ta.rsi! < 25) confidence += 0.1;
        if (ta.volumeTrend > 1.5) confidence += 0.1;

        signals.push(this.createSignal(
          'BUY',
          mint,
          symbol,
          `Lower Bollinger Band + RSI ${ta.rsi?.toFixed(1)} (oversold). Volume trend: ${ta.volumeTrend.toFixed(1)}x`,
          confidence,
          0.08, // 8% of portfolio
        ));

        logger.info({ symbol, rsi: ta.rsi, price: currentPrice, lowerBand: ta.bollingerBands?.lower }, 'Mean reversion BUY signal');
      }
    }

    return signals;
  }
}
