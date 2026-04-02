import { logger } from '../monitoring/logger';

export interface Position {
  id: string;
  tokenMint: string;
  tokenSymbol: string;
  entryPrice: number;
  amount: number;
  entryTime: number;
  stopLoss: number;
  takeProfit: number;
  strategy: string;
}

export interface PortfolioSnapshot {
  totalValueUsd: number;
  solBalance: number;
  positions: Position[];
  timestamp: number;
}

export interface DailyPnL {
  date: string; // YYYY-MM-DD
  realizedPnl: number;
  trades: number;
  wins: number;
  losses: number;
}

class AgentState {
  // Portfolio
  totalValueUsd = 0;
  solBalance = 0;
  positions: Position[] = [];
  tokenPrices: Map<string, number> = new Map();

  // Trading state
  lastTradeTime = 0;
  consecutiveLosses = 0;
  cooldownUntil = 0;
  permanentHalt = false;

  // Daily tracking
  dailyPnL: DailyPnL = {
    date: new Date().toISOString().split('T')[0],
    realizedPnl: 0,
    trades: 0,
    wins: 0,
    losses: 0,
  };

  // Metrics
  totalTrades = 0;
  totalWins = 0;
  totalPnl = 0;
  startingValueUsd = 0;
  peakValueUsd = 0;

  // Strategy weights (can be adjusted by LLM advisor)
  strategyWeights: Record<string, number> = {};

  resetDailyPnL(): void {
    const today = new Date().toISOString().split('T')[0];
    if (this.dailyPnL.date !== today) {
      logger.info({ previousDay: this.dailyPnL }, 'Resetting daily P&L');
      this.dailyPnL = {
        date: today,
        realizedPnl: 0,
        trades: 0,
        wins: 0,
        losses: 0,
      };
    }
  }

  recordTrade(pnlUsd: number): void {
    this.dailyPnL.trades++;
    this.totalTrades++;
    this.dailyPnL.realizedPnl += pnlUsd;
    this.totalPnl += pnlUsd;

    if (pnlUsd > 0) {
      this.dailyPnL.wins++;
      this.totalWins++;
      this.consecutiveLosses = 0;
    } else {
      this.dailyPnL.losses++;
      this.consecutiveLosses++;
    }
  }

  addPosition(position: Position): void {
    this.positions.push(position);
    logger.info({ symbol: position.tokenSymbol, entry: position.entryPrice }, 'Position opened');
  }

  removePosition(id: string): Position | undefined {
    const idx = this.positions.findIndex(p => p.id === id);
    if (idx === -1) return undefined;
    const [removed] = this.positions.splice(idx, 1);
    logger.info({ symbol: removed.tokenSymbol }, 'Position closed');
    return removed;
  }

  getPosition(tokenMint: string): Position | undefined {
    return this.positions.find(p => p.tokenMint === tokenMint);
  }

  get snapshot(): PortfolioSnapshot {
    return {
      totalValueUsd: this.totalValueUsd,
      solBalance: this.solBalance,
      positions: [...this.positions],
      timestamp: Date.now(),
    };
  }

  get winRate(): number {
    return this.totalTrades > 0 ? this.totalWins / this.totalTrades : 0;
  }

  get maxDrawdownPct(): number {
    if (this.peakValueUsd === 0) return 0;
    return (this.peakValueUsd - this.totalValueUsd) / this.peakValueUsd;
  }
}

export const agentState = new AgentState();
