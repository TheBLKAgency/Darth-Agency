import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config';
import { agentState } from './state';
import { toolRegistry } from './tool-registry';
import { logger } from '../monitoring/logger';

let client: Anthropic | null = null;
let callsThisHour = 0;
let hourResetTime = Date.now() + 3_600_000;

function getClient(): Anthropic {
  if (!client) {
    if (!config.anthropicApiKey) {
      throw new Error('ANTHROPIC_API_KEY not configured');
    }
    client = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return client;
}

function checkRateLimit(): boolean {
  const now = Date.now();
  if (now >= hourResetTime) {
    callsThisHour = 0;
    hourResetTime = now + 3_600_000;
  }
  return callsThisHour < config.llmMaxCallsPerHour;
}

async function ask(systemPrompt: string, userPrompt: string): Promise<string> {
  if (!checkRateLimit()) {
    logger.warn({ callsThisHour, limit: config.llmMaxCallsPerHour }, 'LLM rate limit reached');
    return '[Rate limited - using default behavior]';
  }

  if (!config.anthropicApiKey) {
    logger.debug('No Anthropic API key configured, skipping LLM advisor');
    return '[No API key - using default behavior]';
  }

  try {
    const anthropic = getClient();
    callsThisHour++;

    const response = await anthropic.messages.create({
      model: config.llmModel,
      max_tokens: 1024,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map(block => block.text)
      .join('\n');

    logger.debug({ tokens: response.usage }, 'LLM advisor responded');
    return text;
  } catch (err) {
    logger.error({ error: (err as Error).message }, 'LLM advisor error');
    return '[Error - using default behavior]';
  }
}

const SYSTEM_PROMPT = `You are the risk advisor for an autonomous Solana trading agent.
Your role is to provide concise, actionable trading advice.
The agent has a starting capital of $200 and needs to grow to $100,000.
Be conservative with risk assessment. Protect capital first, seek alpha second.
Always respond with valid JSON when asked for structured data.`;

export async function evaluateNewToken(tokenData: {
  mint: string;
  symbol: string;
  liquidity: number;
  safetyScore: number;
  priceChange5m: number;
  priceChange1h: number;
  volume24h: number;
  holderConcentration: number;
}): Promise<{ shouldBuy: boolean; confidence: number; reason: string }> {
  const prompt = `Evaluate this new Solana token for a potential snipe trade:

Token: ${tokenData.symbol} (${tokenData.mint.slice(0, 12)}...)
Liquidity: $${tokenData.liquidity.toFixed(0)}
Safety Score: ${tokenData.safetyScore}/100
5m Price Change: ${tokenData.priceChange5m.toFixed(1)}%
1h Price Change: ${tokenData.priceChange1h.toFixed(1)}%
24h Volume: $${tokenData.volume24h.toFixed(0)}
Top 10 Holder Concentration: ${tokenData.holderConcentration.toFixed(1)}%

Current portfolio: $${agentState.totalValueUsd.toFixed(2)} | ${agentState.positions.length} open positions
Max position size: 5% ($${(agentState.totalValueUsd * 0.05).toFixed(2)})

Respond with JSON: {"shouldBuy": boolean, "confidence": 0-1, "reason": "brief reason"}`;

  const response = await ask(SYSTEM_PROMPT, prompt);

  try {
    // Try to parse JSON from response
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch {
    // Fall back to default
  }

  return { shouldBuy: false, confidence: 0, reason: 'Could not parse LLM response' };
}

export async function reviewStrategyWeights(
  currentRegime: string,
  recentPerformance: { winRate: number; avgPnl: number; totalPnl: number },
): Promise<Record<string, number> | null> {
  const prompt = `Review and potentially adjust strategy weights.

Current market regime: ${currentRegime}
Current weights: ${JSON.stringify(agentState.strategyWeights)}
Recent performance:
- Win rate: ${(recentPerformance.winRate * 100).toFixed(1)}%
- Avg P&L per trade: $${recentPerformance.avgPnl.toFixed(2)}
- Total P&L: $${recentPerformance.totalPnl.toFixed(2)}

Portfolio value: $${agentState.totalValueUsd.toFixed(2)}
Total trades: ${agentState.totalTrades}

Available strategies: momentum, sniper, mean-reversion
Weights must sum to 1.0.

If the current weights are fine, respond: {"adjust": false}
If adjustments needed, respond: {"adjust": true, "weights": {"momentum": 0.X, "sniper": 0.X, "mean-reversion": 0.X}, "reason": "brief reason"}`;

  const response = await ask(SYSTEM_PROMPT, prompt);

  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.adjust && parsed.weights) {
        logger.info({ weights: parsed.weights, reason: parsed.reason }, 'LLM advisor adjusted strategy weights');
        return parsed.weights;
      }
    }
  } catch {
    // Fall back to no adjustment
  }

  return null;
}

export async function reviewDrawdown(): Promise<{ action: string; reason: string }> {
  const drawdownPct = agentState.maxDrawdownPct * 100;

  const prompt = `ALERT: Portfolio experiencing significant drawdown.

Current value: $${agentState.totalValueUsd.toFixed(2)}
Peak value: $${agentState.peakValueUsd.toFixed(2)}
Drawdown: ${drawdownPct.toFixed(1)}%
Daily P&L: $${agentState.dailyPnL.realizedPnl.toFixed(2)}
Consecutive losses: ${agentState.consecutiveLosses}
Open positions: ${agentState.positions.length}

What should the agent do?
Respond with JSON: {"action": "continue|reduce|pause|close_all", "reason": "brief reason"}`;

  const response = await ask(SYSTEM_PROMPT, prompt);

  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch {
    // Fall back
  }

  return { action: 'continue', reason: 'Default behavior' };
}

export function isLLMAvailable(): boolean {
  return !!config.anthropicApiKey && checkRateLimit();
}
