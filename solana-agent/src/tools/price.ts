import fetch from 'cross-fetch';
import { JUPITER_PRICE_URL, DEXSCREENER_API, TOKENS } from '../utils/constants';
import { retry } from '../utils/retry';
import { logger } from '../monitoring/logger';
import { toolRegistry } from '../harness/tool-registry';

export interface PriceData {
  mint: string;
  priceUsd: number;
  source: string;
}

export async function getJupiterPrice(mint: string): Promise<number> {
  return retry(async () => {
    const url = `${JUPITER_PRICE_URL}?ids=${mint}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Jupiter price API error: ${res.status}`);
    const data = await res.json();
    const price = data.data?.[mint]?.price;
    if (!price) throw new Error(`No price data for ${mint}`);
    return Number(price);
  }, 'getJupiterPrice');
}

export async function getDexScreenerPrice(mint: string): Promise<number> {
  return retry(async () => {
    const url = `${DEXSCREENER_API}/tokens/${mint}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`DexScreener API error: ${res.status}`);
    const data = await res.json();
    const pair = data.pairs?.[0];
    if (!pair?.priceUsd) throw new Error(`No DexScreener price for ${mint}`);
    return Number(pair.priceUsd);
  }, 'getDexScreenerPrice');
}

export async function getPrice(mint: string): Promise<PriceData> {
  // Try Jupiter first, fall back to DexScreener
  try {
    const priceUsd = await getJupiterPrice(mint);
    return { mint, priceUsd, source: 'jupiter' };
  } catch {
    logger.debug({ mint }, 'Jupiter price failed, trying DexScreener');
  }

  try {
    const priceUsd = await getDexScreenerPrice(mint);
    return { mint, priceUsd, source: 'dexscreener' };
  } catch {
    logger.warn({ mint }, 'All price sources failed');
    throw new Error(`Cannot get price for ${mint}`);
  }
}

export async function getMultiplePrices(mints: string[]): Promise<Map<string, number>> {
  const prices = new Map<string, number>();

  // Jupiter batch price API
  try {
    const url = `${JUPITER_PRICE_URL}?ids=${mints.join(',')}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      for (const mint of mints) {
        const price = data.data?.[mint]?.price;
        if (price) prices.set(mint, Number(price));
      }
    }
  } catch (err) {
    logger.debug('Jupiter batch price failed, falling back to individual queries');
  }

  // Fill in any missing with DexScreener
  for (const mint of mints) {
    if (!prices.has(mint)) {
      try {
        const priceUsd = await getDexScreenerPrice(mint);
        prices.set(mint, priceUsd);
      } catch {
        // skip if we can't get the price
      }
    }
  }

  return prices;
}

export async function getSOLPrice(): Promise<number> {
  const data = await getPrice(TOKENS.SOL);
  return data.priceUsd;
}

// Register tools
export function registerPriceTools(): void {
  toolRegistry.register({
    name: 'get_price',
    description: 'Get the current USD price of a token by mint address',
    execute: async (input: { mint: string }) => getPrice(input.mint),
  });

  toolRegistry.register({
    name: 'get_multiple_prices',
    description: 'Get USD prices for multiple tokens at once',
    execute: async (input: { mints: string[] }) => {
      const prices = await getMultiplePrices(input.mints);
      return Object.fromEntries(prices);
    },
  });

  toolRegistry.register({
    name: 'get_sol_price',
    description: 'Get the current USD price of SOL',
    execute: async () => ({ priceUsd: await getSOLPrice() }),
  });
}
