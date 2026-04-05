import http from 'http';
import { agentState } from '../harness/state';
import { calculateMetrics } from './metrics';
import { config } from '../config';
import { logger } from './logger';

let server: http.Server | null = null;
const startTime = Date.now();

function handleHealth(_req: http.IncomingMessage, res: http.ServerResponse): void {
  try {
    const metrics = calculateMetrics();
    const isHealthy = !agentState.permanentHalt;

    const body = JSON.stringify({
      status: agentState.permanentHalt ? 'halted' : 'ok',
      uptime: Math.floor((Date.now() - startTime) / 1000),
      portfolioValueUsd: agentState.totalValueUsd,
      solBalance: agentState.solBalance,
      openPositions: agentState.positions.length,
      lastTradeTime: agentState.lastTradeTime
        ? new Date(agentState.lastTradeTime).toISOString()
        : null,
      totalTrades: metrics.totalTrades,
      winRate: metrics.winRate,
      totalPnl: metrics.totalPnl,
      dailyPnl: metrics.dailyPnl,
      maxDrawdownPct: metrics.maxDrawdownPct,
      dryRun: config.dryRun,
      timestamp: new Date().toISOString(),
    });

    res.writeHead(isHealthy ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(body);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'error', error: (err as Error).message }));
  }
}

export function startHealthServer(): void {
  const port = config.healthPort;

  server = http.createServer((req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      handleHealth(req, res);
    } else {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  server.listen(port, () => {
    logger.info({ port }, 'Health check server started');
  });

  server.on('error', (err) => {
    logger.error({ error: (err as Error).message }, 'Health server error');
  });
}

export function stopHealthServer(): void {
  if (server) {
    server.close();
    server = null;
    logger.info('Health check server stopped');
  }
}
