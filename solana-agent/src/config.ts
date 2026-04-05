import 'dotenv/config';

function env(key: string, fallback?: string): string {
  const val = process.env[key] ?? fallback;
  if (val === undefined) throw new Error(`Missing env var: ${key}`);
  return val;
}

function envNum(key: string, fallback: number): number {
  const raw = process.env[key];
  return raw ? Number(raw) : fallback;
}

function envBool(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (!raw) return fallback;
  return raw.toLowerCase() === 'true' || raw === '1';
}

export const config = {
  // RPC
  rpcEndpoints: env('RPC_ENDPOINTS', 'https://api.mainnet-beta.solana.com').split(',').map(s => s.trim()),
  heliusApiKey: process.env.HELIUS_API_KEY ?? '',

  // Wallet
  walletPrivateKey: env('WALLET_PRIVATE_KEY'),

  // LLM Advisor
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  llmMaxCallsPerHour: envNum('LLM_MAX_CALLS_PER_HOUR', 10),
  llmModel: env('LLM_MODEL', 'claude-sonnet-4-20250514'),

  // Mode
  dryRun: envBool('DRY_RUN', true),

  // Jupiter
  jupiterApiUrl: env('JUPITER_API_URL', 'https://quote-api.jup.ag/v6'),

  // Risk Parameters
  maxPositionSizePct: envNum('MAX_POSITION_SIZE_PCT', 0.10),
  maxPortfolioTokens: envNum('MAX_PORTFOLIO_TOKENS', 5),
  maxSingleTokenPct: envNum('MAX_SINGLE_TOKEN_PCT', 0.25),
  stopLossPct: envNum('STOP_LOSS_PCT', 0.15),
  takeProfitPct: envNum('TAKE_PROFIT_PCT', 0.50),
  dailyLossLimitPct: envNum('DAILY_LOSS_LIMIT_PCT', 0.20),
  slippageBps: envNum('SLIPPAGE_BPS', 300),
  minLiquidityUsd: envNum('MIN_LIQUIDITY_USD', 10000),
  minTradeUsd: envNum('MIN_TRADE_USD', 2),
  permanentHaltUsd: envNum('PERMANENT_HALT_USD', 50),

  // Timing
  scanIntervalMs: envNum('SCAN_INTERVAL_MS', 30_000),
  cooldownAfterTradeMs: envNum('COOLDOWN_AFTER_TRADE_MS', 60_000),
  consecutiveLossCooldownMs: envNum('CONSECUTIVE_LOSS_COOLDOWN_MS', 30 * 60_000),
  maxConsecutiveLosses: envNum('MAX_CONSECUTIVE_LOSSES', 3),

  // Strategy weights
  strategyWeights: {
    momentum: envNum('WEIGHT_MOMENTUM', 0.35),
    sniper: envNum('WEIGHT_SNIPER', 0.25),
    meanReversion: envNum('WEIGHT_MEAN_REVERSION', 0.25),
  },

  // Sniper-specific
  sniperMaxSizePct: envNum('SNIPER_MAX_SIZE_PCT', 0.05),
  sniperStopLossPct: envNum('SNIPER_STOP_LOSS_PCT', 0.30),
  sniperTakeProfitPct: envNum('SNIPER_TAKE_PROFIT_PCT', 1.00),
  sniperSafetyThreshold: envNum('SNIPER_SAFETY_THRESHOLD', 70),

  // Data
  dbPath: env('DB_PATH', './data/trading.db'),
  snapshotIntervalMs: envNum('SNAPSHOT_INTERVAL_MS', 60 * 60_000), // hourly

  // Server / Deployment
  healthPort: envNum('HEALTH_PORT', 8080),
  logFile: process.env.LOG_FILE ?? '',
} as const;

export type Config = typeof config;
