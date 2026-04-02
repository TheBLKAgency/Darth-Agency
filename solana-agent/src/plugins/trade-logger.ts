import { logTrade, TradeRecord } from '../data/trade-journal';
import { agentState } from '../harness/state';
import { config } from '../config';
import { SwapResult } from '../tools/swap';
import { ApprovedTrade } from './risk-manager';

export function logExecutedTrade(
  trade: ApprovedTrade,
  swapResult: SwapResult,
  priceUsd: number,
): void {
  const amountTokens = Number(swapResult.outputAmount) / 1e9; // Simplified - actual decimals depend on token
  const amountSol = trade.sizing.amountSol;

  const record: TradeRecord = {
    action: trade.action,
    tokenMint: trade.tokenMint,
    tokenSymbol: trade.tokenSymbol,
    amountTokens,
    amountSol,
    priceUsd,
    txSignature: swapResult.txSignature,
    strategy: trade.strategy,
    reason: trade.reason,
    dryRun: swapResult.dryRun,
  };

  // Calculate P&L for sell trades
  if (trade.action === 'SELL') {
    const position = agentState.getPosition(trade.tokenMint);
    if (position) {
      const entryValue = position.amount * position.entryPrice;
      const exitValue = position.amount * priceUsd;
      record.pnlUsd = exitValue - entryValue;
      record.pnlPct = position.entryPrice > 0
        ? ((priceUsd - position.entryPrice) / position.entryPrice) * 100
        : 0;

      agentState.recordTrade(record.pnlUsd);
    }
  }

  logTrade(record);
  agentState.lastTradeTime = Date.now();
}
