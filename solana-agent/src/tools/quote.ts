import fetch from 'cross-fetch';
import { JUPITER_QUOTE_URL } from '../utils/constants';
import { config } from '../config';
import { retry } from '../utils/retry';
import { logger } from '../monitoring/logger';
import { toolRegistry } from '../harness/tool-registry';

export interface QuoteResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: Array<{
    swapInfo: {
      ammKey: string;
      label: string;
      inputMint: string;
      outputMint: string;
      inAmount: string;
      outAmount: string;
      feeAmount: string;
      feeMint: string;
    };
    percent: number;
  }>;
  contextSlot: number;
  timeTaken: number;
}

export interface QuoteInput {
  inputMint: string;
  outputMint: string;
  amount: number; // in smallest unit (lamports for SOL)
  slippageBps?: number;
}

export async function getQuote(input: QuoteInput): Promise<QuoteResponse> {
  const slippage = input.slippageBps ?? config.slippageBps;

  return retry(async () => {
    const params = new URLSearchParams({
      inputMint: input.inputMint,
      outputMint: input.outputMint,
      amount: Math.floor(input.amount).toString(),
      slippageBps: slippage.toString(),
      onlyDirectRoutes: 'false',
      asLegacyTransaction: 'false',
    });

    const url = `${JUPITER_QUOTE_URL}?${params}`;
    const res = await fetch(url);

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Jupiter quote error ${res.status}: ${text}`);
    }

    const quote: QuoteResponse = await res.json();

    logger.debug({
      in: input.inputMint.slice(0, 8),
      out: input.outputMint.slice(0, 8),
      inAmount: quote.inAmount,
      outAmount: quote.outAmount,
      priceImpact: quote.priceImpactPct,
      routes: quote.routePlan.length,
    }, 'Quote received');

    return quote;
  }, 'getQuote');
}

export function registerQuoteTools(): void {
  toolRegistry.register({
    name: 'get_quote',
    description: 'Get a Jupiter swap quote for a token pair with amount and slippage',
    execute: async (input: QuoteInput) => getQuote(input),
  });
}
