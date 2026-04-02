import { getDb } from './db';
import { logger } from '../monitoring/logger';

export interface TradeRecord {
  action: 'BUY' | 'SELL';
  tokenMint: string;
  tokenSymbol: string;
  amountTokens: number;
  amountSol: number;
  priceUsd: number;
  txSignature: string | null;
  strategy: string;
  reason: string;
  pnlUsd?: number;
  pnlPct?: number;
  dryRun: boolean;
}

export interface TradeRow {
  id: number;
  timestamp: string;
  action: string;
  token_mint: string;
  token_symbol: string;
  amount_tokens: number;
  amount_sol: number;
  price_usd: number;
  tx_signature: string | null;
  strategy: string;
  reason: string;
  pnl_usd: number | null;
  pnl_pct: number | null;
  dry_run: number;
}

export function logTrade(record: TradeRecord): number {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO trades (action, token_mint, token_symbol, amount_tokens, amount_sol, price_usd, tx_signature, strategy, reason, pnl_usd, pnl_pct, dry_run)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    record.action,
    record.tokenMint,
    record.tokenSymbol,
    record.amountTokens,
    record.amountSol,
    record.priceUsd,
    record.txSignature,
    record.strategy,
    record.reason,
    record.pnlUsd ?? null,
    record.pnlPct ?? null,
    record.dryRun ? 1 : 0,
  );

  logger.info({
    action: record.action,
    symbol: record.tokenSymbol,
    price: record.priceUsd,
    pnl: record.pnlUsd,
    strategy: record.strategy,
  }, 'Trade logged');

  return result.lastInsertRowid as number;
}

export function getRecentTrades(limit: number = 20): TradeRow[] {
  const db = getDb();
  return db.prepare('SELECT * FROM trades ORDER BY id DESC LIMIT ?').all(limit) as TradeRow[];
}

export function getTradeSummary(): {
  totalTrades: number;
  wins: number;
  losses: number;
  totalPnl: number;
  avgPnl: number;
  winRate: number;
} {
  const db = getDb();
  const row = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN pnl_usd > 0 THEN 1 ELSE 0 END) as wins,
      SUM(CASE WHEN pnl_usd < 0 THEN 1 ELSE 0 END) as losses,
      COALESCE(SUM(pnl_usd), 0) as total_pnl,
      COALESCE(AVG(pnl_usd), 0) as avg_pnl
    FROM trades WHERE action = 'SELL'
  `).get() as any;

  return {
    totalTrades: row.total,
    wins: row.wins ?? 0,
    losses: row.losses ?? 0,
    totalPnl: row.total_pnl,
    avgPnl: row.avg_pnl,
    winRate: row.total > 0 ? (row.wins ?? 0) / row.total : 0,
  };
}

export function savePortfolioSnapshot(totalValueUsd: number, solBalance: number, positionsJson: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO portfolio_snapshots (total_value_usd, sol_balance, positions_json)
    VALUES (?, ?, ?)
  `).run(totalValueUsd, solBalance, positionsJson);
}

export function updateTokenWatchlist(mint: string, symbol: string, safetyScore: number, notes: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO token_watchlist (mint, symbol, safety_score, last_checked, notes)
    VALUES (?, ?, ?, datetime('now'), ?)
    ON CONFLICT(mint) DO UPDATE SET
      safety_score = excluded.safety_score,
      last_checked = excluded.last_checked,
      notes = excluded.notes
  `).run(mint, symbol, safetyScore, notes);
}
