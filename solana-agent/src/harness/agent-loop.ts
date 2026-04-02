import { config } from '../config';
import { agentState } from './state';
import { refreshPortfolio, takePortfolioSnapshot } from '../core/portfolio';
import { StrategySelector, updateSolCandle, detectMarketRegime } from '../strategies/strategy-selector';
import { evaluateTradeSignal, isApproved, TradeSignal, ApprovedTrade } from '../plugins/risk-manager';
import { checkCircuitBreaker } from '../plugins/circuit-breaker';
import { logExecutedTrade } from '../plugins/trade-logger';
import { executeSwap } from '../tools/swap';
import { getSOLPrice } from '../tools/price';
import { startPoolMonitor, stopPoolMonitor } from '../tools/pool-monitor';
import { reviewStrategyWeights, reviewDrawdown, isLLMAvailable } from './llm-advisor';
import { printDashboard } from '../monitoring/dashboard';
import { calculateMetrics } from '../monitoring/metrics';
import { TOKENS, LAMPORTS_PER_SOL } from '../utils/constants';
import { sleep } from '../utils/sleep';
import { logger } from '../monitoring/logger';
import { getDb } from '../data/db';

export class AgentLoop {
  private running = false;
  private strategySelector: StrategySelector;
  private cycleCount = 0;
  private lastSnapshotTime = 0;
  private lastLLMReviewTime = 0;
  private readonly LLM_REVIEW_INTERVAL = 30 * 60_000; // Every 30 minutes

  constructor() {
    this.strategySelector = new StrategySelector();
    agentState.strategyWeights = { ...config.strategyWeights };
  }

  async start(): Promise<void> {
    this.running = true;
    logger.info({ dryRun: config.dryRun }, '=== DARTH SOLANA AGENT STARTING ===');

    // Initialize database
    getDb();

    // Start pool monitor for sniper strategy
    await startPoolMonitor();

    // Initial portfolio refresh
    await refreshPortfolio();
    logger.info({ portfolioValue: agentState.totalValueUsd.toFixed(2) }, 'Initial portfolio loaded');

    // Print initial dashboard
    printDashboard();

    // Main loop
    while (this.running) {
      try {
        await this.cycle();
      } catch (err) {
        logger.error({ error: (err as Error).message, stack: (err as Error).stack }, 'Agent loop error');
        await sleep(5000);
      }

      await sleep(config.scanIntervalMs);
    }

    logger.info('Agent loop stopped');
  }

  private async cycle(): Promise<void> {
    this.cycleCount++;

    // Step 1: Refresh portfolio state
    await refreshPortfolio();

    // Update SOL candle for regime detection
    const solPrice = agentState.tokenPrices.get(TOKENS.SOL) ?? 0;
    if (solPrice > 0) updateSolCandle(solPrice, 0);

    // Step 2: Check circuit breaker
    const circuitBreaker = checkCircuitBreaker();
    if (circuitBreaker.tripped) {
      logger.warn({ reason: circuitBreaker.reason }, 'Circuit breaker active');

      // Consult LLM on significant drawdown
      if (agentState.maxDrawdownPct > 0.1 && isLLMAvailable() && this.shouldDoLLMReview()) {
        const advice = await reviewDrawdown();
        logger.info({ action: advice.action, reason: advice.reason }, 'LLM drawdown advice');
        if (advice.action === 'close_all') {
          await this.closeAllPositions();
        }
      }

      return;
    }

    // Step 3: Monitor open positions for stop-loss / take-profit exits
    await this.checkPositionExits();

    // Step 4: Cooldown check
    if (Date.now() - agentState.lastTradeTime < config.cooldownAfterTradeMs) {
      logger.debug('Trade cooldown active, skipping signal scan');
      return;
    }

    // Step 5: Run strategies and collect signals
    const strategies = this.strategySelector.getActiveStrategies();
    const allSignals: TradeSignal[] = [];

    for (const strategy of strategies) {
      try {
        const signals = await strategy.scan();
        allSignals.push(...signals);
      } catch (err) {
        logger.error({ strategy: strategy.name, error: (err as Error).message }, 'Strategy scan error');
      }
    }

    // Step 6: Rank by confidence, deduplicate by token
    const seen = new Set<string>();
    const rankedSignals = allSignals
      .sort((a, b) => b.confidence - a.confidence)
      .filter(s => {
        const key = `${s.action}:${s.tokenMint}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

    // Step 7: Evaluate and execute top signal
    for (const signal of rankedSignals) {
      const result = await evaluateTradeSignal(signal);

      if (isApproved(result)) {
        await this.executeTrade(result);
        break; // One trade per cycle
      } else {
        logger.debug({ symbol: signal.tokenSymbol, reason: result.reason }, 'Signal rejected');
      }
    }

    // Step 8: Periodic tasks
    await this.periodicTasks();
  }

  private async checkPositionExits(): Promise<void> {
    for (const position of [...agentState.positions]) {
      const currentPrice = agentState.tokenPrices.get(position.tokenMint);
      if (!currentPrice || currentPrice === 0) continue;

      const pnlPct = (currentPrice - position.entryPrice) / position.entryPrice;

      // Stop loss
      if (pnlPct <= -config.stopLossPct) {
        logger.warn({
          symbol: position.tokenSymbol,
          pnlPct: (pnlPct * 100).toFixed(1),
        }, 'Stop-loss triggered');

        const signal: ApprovedTrade = {
          action: 'SELL',
          tokenMint: position.tokenMint,
          tokenSymbol: position.tokenSymbol,
          reason: `Stop-loss: ${(pnlPct * 100).toFixed(1)}%`,
          confidence: 1.0,
          suggestedSizePct: 1.0,
          strategy: position.strategy,
          sizing: {
            amountUsd: position.amount * currentPrice,
            amountSol: position.amount * currentPrice / (agentState.tokenPrices.get(TOKENS.SOL) ?? 1),
            sizePct: 1.0,
            approved: true,
          },
        };
        await this.executeTrade(signal);
      }

      // Take profit
      if (pnlPct >= config.takeProfitPct) {
        logger.info({
          symbol: position.tokenSymbol,
          pnlPct: (pnlPct * 100).toFixed(1),
        }, 'Take-profit triggered');

        const signal: ApprovedTrade = {
          action: 'SELL',
          tokenMint: position.tokenMint,
          tokenSymbol: position.tokenSymbol,
          reason: `Take-profit: +${(pnlPct * 100).toFixed(1)}%`,
          confidence: 1.0,
          suggestedSizePct: 1.0,
          strategy: position.strategy,
          sizing: {
            amountUsd: position.amount * currentPrice,
            amountSol: position.amount * currentPrice / (agentState.tokenPrices.get(TOKENS.SOL) ?? 1),
            sizePct: 1.0,
            approved: true,
          },
        };
        await this.executeTrade(signal);
      }
    }
  }

  private async executeTrade(trade: ApprovedTrade): Promise<void> {
    const solPrice = agentState.tokenPrices.get(TOKENS.SOL) ?? 0;

    if (trade.action === 'BUY') {
      // Buy: SOL → Token
      const amountLamports = Math.floor(trade.sizing.amountSol * LAMPORTS_PER_SOL);
      const result = await executeSwap(TOKENS.SOL, trade.tokenMint, amountLamports);

      if (result.success) {
        const tokenPrice = agentState.tokenPrices.get(trade.tokenMint) ?? 0;
        const tokenAmount = trade.sizing.amountUsd / (tokenPrice || 1);

        agentState.addPosition({
          id: `${trade.tokenMint}-${Date.now()}`,
          tokenMint: trade.tokenMint,
          tokenSymbol: trade.tokenSymbol,
          entryPrice: tokenPrice,
          amount: tokenAmount,
          entryTime: Date.now(),
          stopLoss: tokenPrice * (1 - config.stopLossPct),
          takeProfit: tokenPrice * (1 + config.takeProfitPct),
          strategy: trade.strategy,
        });

        logExecutedTrade(trade, result, tokenPrice);
      }
    } else {
      // Sell: Token → SOL
      const position = agentState.getPosition(trade.tokenMint);
      if (!position) return;

      const tokenPrice = agentState.tokenPrices.get(trade.tokenMint) ?? 0;
      // For selling, we need the token amount in its smallest unit
      // This is simplified - in production you'd look up the token's decimals
      const amountRaw = Math.floor(position.amount * 1e9);

      const result = await executeSwap(trade.tokenMint, TOKENS.SOL, amountRaw);

      if (result.success) {
        logExecutedTrade(trade, result, tokenPrice);
        agentState.removePosition(position.id);
      }
    }
  }

  private async closeAllPositions(): Promise<void> {
    logger.warn('Closing all positions');
    for (const position of [...agentState.positions]) {
      const currentPrice = agentState.tokenPrices.get(position.tokenMint) ?? 0;
      const signal: ApprovedTrade = {
        action: 'SELL',
        tokenMint: position.tokenMint,
        tokenSymbol: position.tokenSymbol,
        reason: 'Emergency close all',
        confidence: 1.0,
        suggestedSizePct: 1.0,
        strategy: position.strategy,
        sizing: {
          amountUsd: position.amount * currentPrice,
          amountSol: 0,
          sizePct: 1.0,
          approved: true,
        },
      };
      await this.executeTrade(signal);
    }
  }

  private async periodicTasks(): Promise<void> {
    const now = Date.now();

    // Portfolio snapshot (hourly)
    if (now - this.lastSnapshotTime >= config.snapshotIntervalMs) {
      await takePortfolioSnapshot();
      this.lastSnapshotTime = now;
    }

    // Dashboard (every 10 cycles)
    if (this.cycleCount % 10 === 0) {
      printDashboard();
    }

    // LLM strategy review (every 30 minutes)
    if (this.shouldDoLLMReview() && isLLMAvailable()) {
      const regime = detectMarketRegime();
      const metrics = calculateMetrics();
      const newWeights = await reviewStrategyWeights(regime, {
        winRate: metrics.winRate,
        avgPnl: metrics.avgPnlPerTrade,
        totalPnl: metrics.totalPnl,
      });

      if (newWeights) {
        agentState.strategyWeights = newWeights;
      }
      this.lastLLMReviewTime = now;
    }
  }

  private shouldDoLLMReview(): boolean {
    return Date.now() - this.lastLLMReviewTime >= this.LLM_REVIEW_INTERVAL;
  }

  async stop(): Promise<void> {
    logger.info('Agent shutting down...');
    this.running = false;
    stopPoolMonitor();
    printDashboard();
    logger.info('=== DARTH SOLANA AGENT STOPPED ===');
  }
}
