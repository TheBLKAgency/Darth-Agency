import { config } from '../config';
import { agentState } from '../harness/state';
import { logger } from '../monitoring/logger';

export interface CircuitBreakerStatus {
  tripped: boolean;
  reason: string | null;
  cooldownRemainingMs: number;
}

export function checkCircuitBreaker(): CircuitBreakerStatus {
  // Reset daily P&L at midnight
  agentState.resetDailyPnL();

  // Permanent halt check
  if (agentState.permanentHalt) {
    return { tripped: true, reason: 'Permanent halt active', cooldownRemainingMs: Infinity };
  }

  // Portfolio below minimum threshold
  if (agentState.totalValueUsd > 0 && agentState.totalValueUsd < config.permanentHaltUsd) {
    agentState.permanentHalt = true;
    logger.error({
      portfolioValue: agentState.totalValueUsd,
      threshold: config.permanentHaltUsd,
    }, 'PERMANENT HALT: Portfolio below minimum threshold');
    return { tripped: true, reason: `Portfolio $${agentState.totalValueUsd.toFixed(2)} below $${config.permanentHaltUsd} threshold`, cooldownRemainingMs: Infinity };
  }

  // Daily loss limit
  if (agentState.startingValueUsd > 0) {
    const dailyLossLimit = agentState.totalValueUsd * config.dailyLossLimitPct;
    if (agentState.dailyPnL.realizedPnl < -dailyLossLimit) {
      logger.warn({
        dailyPnl: agentState.dailyPnL.realizedPnl,
        limit: -dailyLossLimit,
      }, 'Daily loss limit hit');
      return {
        tripped: true,
        reason: `Daily loss limit: $${agentState.dailyPnL.realizedPnl.toFixed(2)} exceeds -$${dailyLossLimit.toFixed(2)}`,
        cooldownRemainingMs: getMillisUntilMidnightUTC(),
      };
    }
  }

  // Consecutive loss cooldown
  if (agentState.consecutiveLosses >= config.maxConsecutiveLosses) {
    const cooldownEnd = agentState.cooldownUntil;
    const now = Date.now();

    if (cooldownEnd === 0) {
      // Start cooldown
      agentState.cooldownUntil = now + config.consecutiveLossCooldownMs;
      logger.warn({
        consecutiveLosses: agentState.consecutiveLosses,
        cooldownMinutes: config.consecutiveLossCooldownMs / 60_000,
      }, 'Consecutive loss cooldown started');
      return {
        tripped: true,
        reason: `${agentState.consecutiveLosses} consecutive losses - cooling down`,
        cooldownRemainingMs: config.consecutiveLossCooldownMs,
      };
    }

    if (now < cooldownEnd) {
      return {
        tripped: true,
        reason: 'Consecutive loss cooldown active',
        cooldownRemainingMs: cooldownEnd - now,
      };
    }

    // Cooldown expired, reset
    agentState.consecutiveLosses = 0;
    agentState.cooldownUntil = 0;
  }

  return { tripped: false, reason: null, cooldownRemainingMs: 0 };
}

function getMillisUntilMidnightUTC(): number {
  const now = new Date();
  const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return midnight.getTime() - now.getTime();
}
