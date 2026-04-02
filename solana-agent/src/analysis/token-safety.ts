import { getTokenMetadata, getDexScreenerTokenInfo } from '../tools/token-info';
import { getTokenHolderDistribution } from './on-chain';
import { config } from '../config';
import { logger } from '../monitoring/logger';
import { updateTokenWatchlist } from '../data/trade-journal';

export interface SafetyReport {
  mint: string;
  symbol: string;
  score: number;         // 0-100
  safe: boolean;         // score >= threshold
  checks: {
    mintAuthorityRenounced: boolean;     // +25
    freezeAuthorityDisabled: boolean;    // +25
    liquidityAdequate: boolean;          // +25
    holderDistributionOk: boolean;       // +25
  };
  details: {
    liquidity: number;
    top10HoldersPct: number;
    hasMintAuthority: boolean;
    hasFreezeAuthority: boolean;
  };
  warnings: string[];
}

export async function assessTokenSafety(mint: string): Promise<SafetyReport> {
  const warnings: string[] = [];
  let score = 0;

  // Fetch token metadata
  const metadata = await getTokenMetadata(mint);
  const dexInfo = await getDexScreenerTokenInfo(mint);
  let holderDist = { top10HoldersPct: 100, totalHolders: 0, top10Holders: [] as any[] };

  try {
    holderDist = await getTokenHolderDistribution(mint);
  } catch {
    warnings.push('Could not fetch holder distribution');
  }

  // Check 1: Mint authority renounced (+25)
  const mintAuthorityRenounced = !metadata.hasMintAuthority;
  if (mintAuthorityRenounced) {
    score += 25;
  } else {
    warnings.push('Mint authority NOT renounced - token supply can be inflated');
  }

  // Check 2: Freeze authority disabled (+25)
  const freezeAuthorityDisabled = !metadata.hasFreezeAuthority;
  if (freezeAuthorityDisabled) {
    score += 25;
  } else {
    warnings.push('Freeze authority active - your tokens could be frozen');
  }

  // Check 3: Adequate liquidity (+25)
  const liquidity = dexInfo?.liquidity ?? 0;
  const liquidityAdequate = liquidity >= config.minLiquidityUsd;
  if (liquidityAdequate) {
    score += 25;
  } else {
    warnings.push(`Low liquidity: $${liquidity.toFixed(0)} (min: $${config.minLiquidityUsd})`);
  }

  // Check 4: Holder distribution not too concentrated (+25)
  const holderDistributionOk = holderDist.top10HoldersPct < 50;
  if (holderDistributionOk) {
    score += 25;
  } else {
    warnings.push(`Top 10 holders own ${holderDist.top10HoldersPct.toFixed(1)}% of supply`);
  }

  const symbol = dexInfo?.symbol ?? 'UNKNOWN';
  const safe = score >= config.sniperSafetyThreshold;

  const report: SafetyReport = {
    mint,
    symbol,
    score,
    safe,
    checks: {
      mintAuthorityRenounced,
      freezeAuthorityDisabled,
      liquidityAdequate,
      holderDistributionOk,
    },
    details: {
      liquidity,
      top10HoldersPct: holderDist.top10HoldersPct,
      hasMintAuthority: metadata.hasMintAuthority,
      hasFreezeAuthority: metadata.hasFreezeAuthority,
    },
    warnings,
  };

  // Cache in watchlist
  updateTokenWatchlist(mint, symbol, score, warnings.join('; '));

  logger.info({
    symbol,
    score,
    safe,
    warnings: warnings.length,
  }, 'Token safety assessed');

  return report;
}
