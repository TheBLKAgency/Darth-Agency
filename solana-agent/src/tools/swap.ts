import fetch from 'cross-fetch';
import { VersionedTransaction } from '@solana/web3.js';
import { JUPITER_SWAP_URL } from '../utils/constants';
import { config } from '../config';
import { wallet } from '../core/wallet';
import { getConnection } from '../core/rpc';
import { retry } from '../utils/retry';
import { logger } from '../monitoring/logger';
import { toolRegistry } from '../harness/tool-registry';
import { QuoteResponse, getQuote } from './quote';

export interface SwapResult {
  success: boolean;
  txSignature: string | null;
  inputAmount: string;
  outputAmount: string;
  priceImpactPct: string;
  dryRun: boolean;
  error?: string;
}

async function getSwapTransaction(quoteResponse: QuoteResponse): Promise<Buffer> {
  return retry(async () => {
    const res = await fetch(JUPITER_SWAP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey: wallet.publicKey.toBase58(),
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: 'auto',
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Jupiter swap API error ${res.status}: ${text}`);
    }

    const data = await res.json();
    return Buffer.from(data.swapTransaction, 'base64');
  }, 'getSwapTransaction');
}

async function sendTransaction(txBuffer: Buffer): Promise<string> {
  const connection = getConnection();
  const transaction = VersionedTransaction.deserialize(txBuffer);
  transaction.sign([wallet.keypair]);

  const signature = await retry(async () => {
    const rawTx = transaction.serialize();
    const sig = await connection.sendRawTransaction(rawTx, {
      skipPreflight: false,
      maxRetries: 2,
    });
    logger.info({ signature: sig }, 'Transaction sent');

    // Confirm
    const latestBlockhash = await connection.getLatestBlockhash();
    const confirmation = await connection.confirmTransaction({
      signature: sig,
      blockhash: latestBlockhash.blockhash,
      lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
    }, 'confirmed');

    if (confirmation.value.err) {
      throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
    }

    logger.info({ signature: sig }, 'Transaction confirmed');
    return sig;
  }, 'sendTransaction');

  return signature;
}

export async function executeSwap(
  inputMint: string,
  outputMint: string,
  amountRaw: number,
  slippageBps?: number,
): Promise<SwapResult> {
  // Get quote
  const quote = await getQuote({
    inputMint,
    outputMint,
    amount: amountRaw,
    slippageBps,
  });

  // Check price impact
  const priceImpact = parseFloat(quote.priceImpactPct);
  if (priceImpact > config.slippageBps / 100) {
    logger.warn({ priceImpact, maxSlippage: config.slippageBps / 100 }, 'Price impact too high, rejecting swap');
    return {
      success: false,
      txSignature: null,
      inputAmount: quote.inAmount,
      outputAmount: quote.outAmount,
      priceImpactPct: quote.priceImpactPct,
      dryRun: config.dryRun,
      error: `Price impact ${priceImpact}% exceeds limit`,
    };
  }

  // Dry run mode - simulate without sending
  if (config.dryRun) {
    logger.info({
      mode: 'DRY_RUN',
      inputMint: inputMint.slice(0, 8),
      outputMint: outputMint.slice(0, 8),
      inAmount: quote.inAmount,
      outAmount: quote.outAmount,
      priceImpact: quote.priceImpactPct,
    }, 'Simulated swap (dry run)');

    return {
      success: true,
      txSignature: `dry_run_${Date.now()}`,
      inputAmount: quote.inAmount,
      outputAmount: quote.outAmount,
      priceImpactPct: quote.priceImpactPct,
      dryRun: true,
    };
  }

  // Live execution
  try {
    const txBuffer = await getSwapTransaction(quote);
    const txSignature = await sendTransaction(txBuffer);

    return {
      success: true,
      txSignature,
      inputAmount: quote.inAmount,
      outputAmount: quote.outAmount,
      priceImpactPct: quote.priceImpactPct,
      dryRun: false,
    };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    logger.error({ error }, 'Swap execution failed');
    return {
      success: false,
      txSignature: null,
      inputAmount: quote.inAmount,
      outputAmount: quote.outAmount,
      priceImpactPct: quote.priceImpactPct,
      dryRun: false,
      error,
    };
  }
}

export function registerSwapTools(): void {
  toolRegistry.register({
    name: 'execute_swap',
    description: 'Execute a token swap via Jupiter aggregator',
    execute: async (input: {
      inputMint: string;
      outputMint: string;
      amountRaw: number;
      slippageBps?: number;
    }) => executeSwap(input.inputMint, input.outputMint, input.amountRaw, input.slippageBps),
  });
}
