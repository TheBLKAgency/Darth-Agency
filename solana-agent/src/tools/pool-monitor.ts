import { PublicKey } from '@solana/web3.js';
import fetch from 'cross-fetch';
import { getConnection } from '../core/rpc';
import { RAYDIUM_AMM_PROGRAM } from '../utils/constants';
import { logger } from '../monitoring/logger';
import { toolRegistry } from '../harness/tool-registry';

export interface NewPool {
  poolAddress: string;
  baseMint: string;
  quoteMint: string;
  liquidity: number;
  timestamp: number;
  source: string;
}

let poolSubscriptionId: number | null = null;
const recentPools: NewPool[] = [];
const poolCallbacks: Array<(pool: NewPool) => void> = [];

export function onNewPool(callback: (pool: NewPool) => void): void {
  poolCallbacks.push(callback);
}

export async function startPoolMonitor(): Promise<void> {
  const connection = getConnection();

  try {
    const ammProgram = new PublicKey(RAYDIUM_AMM_PROGRAM);

    poolSubscriptionId = connection.onLogs(ammProgram, (logInfo) => {
      // Look for pool initialization logs
      const logs = logInfo.logs.join(' ');
      if (logs.includes('InitializeInstruction2') || logs.includes('initialize2')) {
        const pool: NewPool = {
          poolAddress: logInfo.signature,
          baseMint: '', // Will be populated by detailed parsing
          quoteMint: '',
          liquidity: 0,
          timestamp: Date.now(),
          source: 'raydium',
        };

        // Parse account keys from the transaction for mint addresses
        // This is a simplified detection - the full parsing would need tx details
        recentPools.push(pool);
        if (recentPools.length > 100) recentPools.shift();

        logger.info({ signature: logInfo.signature }, 'New Raydium pool detected');
        poolCallbacks.forEach(cb => cb(pool));
      }
    }, 'confirmed');

    logger.info('Raydium pool monitor started');
  } catch (err) {
    logger.error({ error: (err as Error).message }, 'Failed to start pool monitor');
  }
}

export async function fetchNewPoolDetails(signature: string): Promise<NewPool | null> {
  try {
    const connection = getConnection();
    const tx = await connection.getParsedTransaction(signature, {
      maxSupportedTransactionVersion: 0,
    });

    if (!tx?.meta || !tx.transaction) return null;

    const accounts = tx.transaction.message.accountKeys.map(k =>
      typeof k === 'string' ? k : k.pubkey.toBase58()
    );

    // Raydium AMM initialize2 instruction has known account layout
    // Account indices: 4 = AMM pool, 8 = base mint, 9 = quote mint
    if (accounts.length >= 10) {
      const preBalances = tx.meta.preTokenBalances ?? [];
      const postBalances = tx.meta.postTokenBalances ?? [];

      return {
        poolAddress: accounts[4] ?? signature,
        baseMint: accounts[8] ?? '',
        quoteMint: accounts[9] ?? '',
        liquidity: 0, // Would need price data to calculate
        timestamp: (tx.blockTime ?? Date.now() / 1000) * 1000,
        source: 'raydium',
      };
    }

    return null;
  } catch (err) {
    logger.debug({ signature, error: (err as Error).message }, 'Failed to fetch pool details');
    return null;
  }
}

export async function getPumpFunGraduated(): Promise<NewPool[]> {
  try {
    // Pump.fun tokens that have "graduated" to Raydium
    const res = await fetch('https://frontend-api.pump.fun/coins/latest-graduated?limit=20');
    if (!res.ok) return [];
    const data = await res.json();

    return (data ?? []).map((coin: any) => ({
      poolAddress: coin.raydium_pool ?? '',
      baseMint: coin.mint ?? '',
      quoteMint: 'So11111111111111111111111111111111111111112',
      liquidity: Number(coin.usd_market_cap ?? 0),
      timestamp: Date.now(),
      source: 'pumpfun',
    }));
  } catch (err) {
    logger.debug({ error: (err as Error).message }, 'Pump.fun API failed');
    return [];
  }
}

export function stopPoolMonitor(): void {
  if (poolSubscriptionId !== null) {
    const connection = getConnection();
    connection.removeOnLogsListener(poolSubscriptionId);
    poolSubscriptionId = null;
    logger.info('Pool monitor stopped');
  }
}

export function getRecentPools(): NewPool[] {
  return [...recentPools];
}

export function registerPoolMonitorTools(): void {
  toolRegistry.register({
    name: 'get_recent_pools',
    description: 'Get recently detected new liquidity pools on Raydium',
    execute: async () => getRecentPools(),
  });

  toolRegistry.register({
    name: 'get_pumpfun_graduated',
    description: 'Get tokens that recently graduated from Pump.fun to Raydium',
    execute: async () => getPumpFunGraduated(),
  });
}
