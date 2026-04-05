import { config } from './config';
import { AgentLoop } from './harness/agent-loop';
import { registerPriceTools } from './tools/price';
import { registerQuoteTools } from './tools/quote';
import { registerSwapTools } from './tools/swap';
import { registerBalanceTools } from './tools/balance';
import { registerTokenInfoTools } from './tools/token-info';
import { registerPoolMonitorTools } from './tools/pool-monitor';
import { toolRegistry } from './harness/tool-registry';
import { closeDb } from './data/db';
import { startHealthServer, stopHealthServer } from './monitoring/health';
import { rpcPool } from './core/rpc';
import { wallet } from './core/wallet';
import { logger } from './monitoring/logger';

async function main() {
  logger.info({
    mode: config.dryRun ? 'DRY RUN (Paper Trading)' : 'LIVE TRADING',
    rpc: config.rpcEndpoints[0]?.replace(/api-key=[^&]+/, 'api-key=***'),
    llm: config.anthropicApiKey ? 'enabled' : 'disabled',
  }, '=== DARTH SOLANA AGENT ===');

  if (!config.dryRun) {
    logger.warn('LIVE TRADING MODE - Real funds will be used!');
  }

  // Startup readiness checks
  logger.info('Running startup checks...');

  // 1. Verify RPC connectivity
  let rpcOk = await rpcPool.healthCheck();
  if (!rpcOk) {
    for (let i = 1; i < config.rpcEndpoints.length; i++) {
      rpcPool.rotate();
      rpcOk = await rpcPool.healthCheck();
      if (rpcOk) break;
    }
    if (!rpcOk) {
      throw new Error('All RPC endpoints unreachable. Cannot start.');
    }
  }
  logger.info({ endpoint: rpcPool.currentEndpoint }, 'RPC connection verified');

  // 2. Verify wallet loads
  logger.info({ publicKey: wallet.publicKey.toBase58() }, 'Wallet loaded');

  // Register all trading tools in the harness
  registerPriceTools();
  registerQuoteTools();
  registerSwapTools();
  registerBalanceTools();
  registerTokenInfoTools();
  registerPoolMonitorTools();

  logger.info({ tools: toolRegistry.list() }, 'Tools registered');

  // Start health check server
  startHealthServer();

  // Start agent loop
  const agent = new AgentLoop();

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutdown signal received');
    stopHealthServer();
    await agent.stop();
    closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('uncaughtException', (err) => {
    logger.fatal({ error: err.message, stack: err.stack }, 'Uncaught exception');
    shutdown('uncaughtException');
  });
  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled rejection');
  });

  await agent.start();
}

main().catch(err => {
  logger.fatal({ error: err.message }, 'Fatal error');
  process.exit(1);
});
