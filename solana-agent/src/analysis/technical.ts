import { RSI, MACD, BollingerBands, ADX, SMA, EMA } from 'technicalindicators';

export interface OHLCV {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  timestamp: number;
}

export interface TechnicalSignals {
  rsi: number | null;
  macd: { macd: number; signal: number; histogram: number } | null;
  bollingerBands: { upper: number; middle: number; lower: number } | null;
  adx: number | null;
  sma20: number | null;
  ema9: number | null;
  volumeTrend: number; // ratio of recent volume to average
}

export function computeRSI(closes: number[], period: number = 14): number | null {
  if (closes.length < period + 1) return null;
  const results = RSI.calculate({ values: closes, period });
  return results.length > 0 ? results[results.length - 1] : null;
}

export function computeMACD(
  closes: number[],
  fastPeriod: number = 12,
  slowPeriod: number = 26,
  signalPeriod: number = 9,
): { macd: number; signal: number; histogram: number } | null {
  if (closes.length < slowPeriod + signalPeriod) return null;
  const results = MACD.calculate({
    values: closes,
    fastPeriod,
    slowPeriod,
    signalPeriod,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });
  const last = results[results.length - 1];
  if (!last || last.MACD === undefined || last.signal === undefined || last.histogram === undefined) return null;
  return { macd: last.MACD, signal: last.signal, histogram: last.histogram };
}

export function computeBollingerBands(
  closes: number[],
  period: number = 20,
  stdDev: number = 2,
): { upper: number; middle: number; lower: number } | null {
  if (closes.length < period) return null;
  const results = BollingerBands.calculate({ values: closes, period, stdDev });
  const last = results[results.length - 1];
  if (!last) return null;
  return { upper: last.upper, middle: last.middle, lower: last.lower };
}

export function computeADX(candles: OHLCV[], period: number = 14): number | null {
  if (candles.length < period * 2) return null;
  const results = ADX.calculate({
    high: candles.map(c => c.high),
    low: candles.map(c => c.low),
    close: candles.map(c => c.close),
    period,
  });
  return results.length > 0 ? results[results.length - 1].adx : null;
}

export function computeVolumeTrend(volumes: number[], recentPeriod: number = 5, avgPeriod: number = 20): number {
  if (volumes.length < avgPeriod) return 1;
  const recent = volumes.slice(-recentPeriod);
  const avgAll = volumes.slice(-avgPeriod);
  const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
  const totalAvg = avgAll.reduce((a, b) => a + b, 0) / avgAll.length;
  return totalAvg > 0 ? recentAvg / totalAvg : 1;
}

export function analyzeCandles(candles: OHLCV[]): TechnicalSignals {
  const closes = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);

  return {
    rsi: computeRSI(closes),
    macd: computeMACD(closes),
    bollingerBands: computeBollingerBands(closes),
    adx: computeADX(candles),
    sma20: closes.length >= 20 ? SMA.calculate({ values: closes, period: 20 }).pop() ?? null : null,
    ema9: closes.length >= 9 ? EMA.calculate({ values: closes, period: 9 }).pop() ?? null : null,
    volumeTrend: computeVolumeTrend(volumes),
  };
}

export function isBullishMACDCrossover(current: TechnicalSignals, previous: TechnicalSignals): boolean {
  if (!current.macd || !previous.macd) return false;
  return previous.macd.histogram < 0 && current.macd.histogram > 0;
}

export function isBearishMACDCrossover(current: TechnicalSignals, previous: TechnicalSignals): boolean {
  if (!current.macd || !previous.macd) return false;
  return previous.macd.histogram > 0 && current.macd.histogram < 0;
}
