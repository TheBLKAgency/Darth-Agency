import { calculateMetrics } from './metrics';
import { agentState } from '../harness/state';
import { logger } from './logger';

export function printDashboard(): void {
  const m = calculateMetrics();

  const line = '═'.repeat(52);
  const output = `
╔${line}╗
║  DARTH SOLANA AGENT - PORTFOLIO DASHBOARD          ║
╠${line}╣
║  Portfolio Value:  $${pad(m.currentValueUsd.toFixed(2), 12)} ${arrow(m.returnPct)}${pad(m.returnPct.toFixed(1) + '%', 8)}  ║
║  Starting Value:   $${pad(m.startingValueUsd.toFixed(2), 12)}                    ║
║  Target:           $100,000.00                      ║
║  Progress:         ${pad(((m.currentValueUsd / 100_000) * 100).toFixed(2) + '%', 12)}                    ║
╠${line}╣
║  SOL Balance:      ${pad(agentState.solBalance.toFixed(4), 12)} SOL                 ║
║  Open Positions:   ${pad(String(m.openPositions), 12)}                    ║
║  Daily P&L:        ${pad(formatPnl(m.dailyPnl), 12)}                    ║
║  Total P&L:        ${pad(formatPnl(m.totalPnl), 12)}                    ║
╠${line}╣
║  Total Trades:     ${pad(String(m.totalTrades), 12)}                    ║
║  Win Rate:         ${pad((m.winRate * 100).toFixed(1) + '%', 12)}                    ║
║  Avg P&L/Trade:    ${pad(formatPnl(m.avgPnlPerTrade), 12)}                    ║
║  Max Drawdown:     ${pad(m.maxDrawdownPct.toFixed(1) + '%', 12)}                    ║
║  Consec. Losses:   ${pad(String(m.consecutiveLosses), 12)}                    ║
╠${line}╣
║  Mode:             ${pad(agentState.permanentHalt ? 'HALTED' : 'ACTIVE', 12)}                    ║
╚${line}╝`;

  // Print positions
  if (agentState.positions.length > 0) {
    let posOutput = '\n  Open Positions:\n';
    for (const pos of agentState.positions) {
      const currentPrice = agentState.tokenPrices.get(pos.tokenMint) ?? 0;
      const pnlPct = pos.entryPrice > 0
        ? ((currentPrice - pos.entryPrice) / pos.entryPrice * 100)
        : 0;
      posOutput += `    ${pos.tokenSymbol.padEnd(8)} Entry: $${pos.entryPrice.toFixed(6)}  Now: $${currentPrice.toFixed(6)}  ${arrow(pnlPct)}${pnlPct.toFixed(1)}%  [${pos.strategy}]\n`;
    }
    logger.info(output + posOutput);
  } else {
    logger.info(output);
  }
}

function pad(str: string, len: number): string {
  return str.padEnd(len);
}

function arrow(pct: number): string {
  return pct >= 0 ? '+' : '';
}

function formatPnl(value: number): string {
  const sign = value >= 0 ? '+' : '';
  return `${sign}$${value.toFixed(2)}`;
}
