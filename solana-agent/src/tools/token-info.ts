import { PublicKey } from '@solana/web3.js';
import { getMint } from '@solana/spl-token';
import fetch from 'cross-fetch';
import { getConnection } from '../core/rpc';
import { DEXSCREENER_API } from '../utils/constants';
import { retry } from '../utils/retry';
import { logger } from '../monitoring/logger';
import { toolRegistry } from '../harness/tool-registry';

export interface TokenMetadata {
  mint: string;
  decimals: number;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  hasMintAuthority: boolean;
  hasFreezeAuthority: boolean;
}

export interface DexScreenerTokenInfo {
  mint: string;
  symbol: string;
  name: string;
  priceUsd: number;
  volume24h: number;
  liquidity: number;
  fdv: number;
  pairAddress: string;
  dexId: string;
  priceChange5m: number;
  priceChange1h: number;
  priceChange6h: number;
  priceChange24h: number;
  txns24h: { buys: number; sells: number };
}

export async function getTokenMetadata(mintAddress: string): Promise<TokenMetadata> {
  return retry(async () => {
    const connection = getConnection();
    const mintPubkey = new PublicKey(mintAddress);
    const mintInfo = await getMint(connection, mintPubkey);

    return {
      mint: mintAddress,
      decimals: mintInfo.decimals,
      supply: Number(mintInfo.supply) / 10 ** mintInfo.decimals,
      mintAuthority: mintInfo.mintAuthority?.toBase58() ?? null,
      freezeAuthority: mintInfo.freezeAuthority?.toBase58() ?? null,
      hasMintAuthority: mintInfo.mintAuthority !== null,
      hasFreezeAuthority: mintInfo.freezeAuthority !== null,
    };
  }, 'getTokenMetadata');
}

export async function getDexScreenerTokenInfo(mintAddress: string): Promise<DexScreenerTokenInfo | null> {
  try {
    return await retry(async () => {
      const res = await fetch(`${DEXSCREENER_API}/tokens/${mintAddress}`);
      if (!res.ok) throw new Error(`DexScreener error: ${res.status}`);
      const data = await res.json();
      const pair = data.pairs?.[0];
      if (!pair) return null;

      return {
        mint: mintAddress,
        symbol: pair.baseToken?.symbol ?? 'UNKNOWN',
        name: pair.baseToken?.name ?? 'Unknown',
        priceUsd: Number(pair.priceUsd ?? 0),
        volume24h: Number(pair.volume?.h24 ?? 0),
        liquidity: Number(pair.liquidity?.usd ?? 0),
        fdv: Number(pair.fdv ?? 0),
        pairAddress: pair.pairAddress,
        dexId: pair.dexId,
        priceChange5m: Number(pair.priceChange?.m5 ?? 0),
        priceChange1h: Number(pair.priceChange?.h1 ?? 0),
        priceChange6h: Number(pair.priceChange?.h6 ?? 0),
        priceChange24h: Number(pair.priceChange?.h24 ?? 0),
        txns24h: {
          buys: Number(pair.txns?.h24?.buys ?? 0),
          sells: Number(pair.txns?.h24?.sells ?? 0),
        },
      };
    }, 'getDexScreenerTokenInfo');
  } catch (err) {
    logger.debug({ mint: mintAddress, error: (err as Error).message }, 'DexScreener token info failed');
    return null;
  }
}

export async function getTopTokensByVolume(limit: number = 50): Promise<DexScreenerTokenInfo[]> {
  try {
    const res = await fetch(`${DEXSCREENER_API}/search?q=solana`);
    if (!res.ok) return [];
    const data = await res.json();
    const pairs = data.pairs ?? [];

    return pairs
      .filter((p: any) => p.chainId === 'solana')
      .slice(0, limit)
      .map((pair: any) => ({
        mint: pair.baseToken?.address ?? '',
        symbol: pair.baseToken?.symbol ?? 'UNKNOWN',
        name: pair.baseToken?.name ?? 'Unknown',
        priceUsd: Number(pair.priceUsd ?? 0),
        volume24h: Number(pair.volume?.h24 ?? 0),
        liquidity: Number(pair.liquidity?.usd ?? 0),
        fdv: Number(pair.fdv ?? 0),
        pairAddress: pair.pairAddress ?? '',
        dexId: pair.dexId ?? '',
        priceChange5m: Number(pair.priceChange?.m5 ?? 0),
        priceChange1h: Number(pair.priceChange?.h1 ?? 0),
        priceChange6h: Number(pair.priceChange?.h6 ?? 0),
        priceChange24h: Number(pair.priceChange?.h24 ?? 0),
        txns24h: {
          buys: Number(pair.txns?.h24?.buys ?? 0),
          sells: Number(pair.txns?.h24?.sells ?? 0),
        },
      }));
  } catch (err) {
    logger.warn({ error: (err as Error).message }, 'Failed to fetch top tokens');
    return [];
  }
}

export function registerTokenInfoTools(): void {
  toolRegistry.register({
    name: 'get_token_metadata',
    description: 'Get on-chain metadata for a token (mint/freeze authority, supply, decimals)',
    execute: async (input: { mint: string }) => getTokenMetadata(input.mint),
  });

  toolRegistry.register({
    name: 'get_dexscreener_info',
    description: 'Get DexScreener market data for a token (price, volume, liquidity, price changes)',
    execute: async (input: { mint: string }) => getDexScreenerTokenInfo(input.mint),
  });

  toolRegistry.register({
    name: 'get_top_tokens',
    description: 'Get top Solana tokens by volume from DexScreener',
    execute: async (input: { limit?: number }) => getTopTokensByVolume(input.limit),
  });
}
