// Well-known Solana token mint addresses
export const TOKENS = {
  SOL: 'So11111111111111111111111111111111111111112', // Wrapped SOL
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  JTO: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  PYTH: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  RAY: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  ORCA: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
} as const;

// Watchlist for mean-reversion strategy (established tokens)
export const MEAN_REVERSION_WATCHLIST = [
  TOKENS.BONK,
  TOKENS.JUP,
  TOKENS.WIF,
  TOKENS.JTO,
  TOKENS.PYTH,
  TOKENS.RAY,
] as const;

// Raydium AMM Program ID (for pool creation monitoring)
export const RAYDIUM_AMM_PROGRAM = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8';

// Raydium CLMM Program ID
export const RAYDIUM_CLMM_PROGRAM = 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK';

// Jupiter API endpoints
export const JUPITER_QUOTE_URL = 'https://quote-api.jup.ag/v6/quote';
export const JUPITER_SWAP_URL = 'https://quote-api.jup.ag/v6/swap';
export const JUPITER_PRICE_URL = 'https://api.jup.ag/price/v2';

// DexScreener API
export const DEXSCREENER_API = 'https://api.dexscreener.com/latest/dex';

// SOL decimals
export const SOL_DECIMALS = 9;
export const LAMPORTS_PER_SOL = 1_000_000_000;
