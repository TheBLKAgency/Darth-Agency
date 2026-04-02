import { PublicKey } from '@solana/web3.js';
import { getConnection } from '../core/rpc';
import { retry } from '../utils/retry';
import { logger } from '../monitoring/logger';

export interface HolderDistribution {
  totalHolders: number;
  top10HoldersPct: number;
  top10Holders: Array<{ address: string; pct: number }>;
}

export async function getTokenHolderDistribution(mint: string): Promise<HolderDistribution> {
  return retry(async () => {
    const connection = getConnection();
    const mintPubkey = new PublicKey(mint);

    const accounts = await connection.getTokenLargestAccounts(mintPubkey);
    const supply = await connection.getTokenSupply(mintPubkey);

    const totalSupply = Number(supply.value.amount);
    if (totalSupply === 0) {
      return { totalHolders: 0, top10HoldersPct: 0, top10Holders: [] };
    }

    const top10 = accounts.value.slice(0, 10).map(acc => ({
      address: acc.address.toBase58(),
      pct: (Number(acc.amount) / totalSupply) * 100,
    }));

    const top10Pct = top10.reduce((sum, h) => sum + h.pct, 0);

    return {
      totalHolders: accounts.value.length,
      top10HoldersPct: top10Pct,
      top10Holders: top10,
    };
  }, 'getTokenHolderDistribution');
}

export async function getLiquidityDepth(pairMint: string): Promise<number> {
  try {
    const connection = getConnection();
    const pairPubkey = new PublicKey(pairMint);
    const balance = await connection.getBalance(pairPubkey);
    return balance / 1e9; // Convert lamports to SOL
  } catch (err) {
    logger.debug({ mint: pairMint, error: (err as Error).message }, 'Failed to get liquidity depth');
    return 0;
  }
}
