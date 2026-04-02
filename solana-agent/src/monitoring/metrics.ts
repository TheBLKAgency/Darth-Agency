import { agentState } from '../harness/state';
import { getTradeSummary } from '../data/trade-journal';

export interface PerformanceMetrics {
  totalTrades: number;
  winRate: number;
  avgPnlPerTrade: number;
  totalPnl: number;
  maxDrawdownPct: number;
  currentValueUsd: number;
  startingValueUsd: number;
  returnPct: number;
  dailyPnl: number;
  openPositions: number;
  consecutiveLosses: number;
}

export function calculateMetrics(): PerformanceMetrics {
  const summary = getTradeSummary();

  const returnPct = agentState.startingValueUsd > 0
    ? ((agentState.totalValueUsd - agentState.startingValueUsd) / agentState.startingValueUsd) * 100
    : 0;

  return {
    totalTrades: summary.totalTrades,
    winRate: summary.winRate,
    avgPnlPerTrade: summary.avgPnl,
    totalPnl: summary.totalPnl,
    maxDrawdownPct: agentState.maxDrawdownPct * 100,
    currentValueUsd: agentState.totalValueUsd,
    startingValueUsd: agentState.startingValueUsd,
    returnPct,
    dailyPnl: agentState.dailyPnL.realizedPnl,
    openPositions: agentState.positions.length,
    consecutiveLosses: agentState.consecutiveLosses,
  };
}
