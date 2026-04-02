import { Connection, Commitment } from '@solana/web3.js';
import { config } from '../config';
import { logger } from '../monitoring/logger';

class RpcPool {
  private endpoints: string[];
  private currentIndex = 0;
  private connections: Map<string, Connection> = new Map();

  constructor(endpoints: string[]) {
    if (endpoints.length === 0) throw new Error('No RPC endpoints configured');
    this.endpoints = endpoints;
    logger.info({ endpoints: endpoints.map(e => e.replace(/api-key=[^&]+/, 'api-key=***')) }, 'RPC pool initialized');
  }

  getConnection(commitment: Commitment = 'confirmed'): Connection {
    const endpoint = this.endpoints[this.currentIndex];
    const key = `${endpoint}:${commitment}`;

    if (!this.connections.has(key)) {
      this.connections.set(key, new Connection(endpoint, {
        commitment,
        confirmTransactionInitialTimeout: 60_000,
      }));
    }
    return this.connections.get(key)!;
  }

  rotate(): Connection {
    this.currentIndex = (this.currentIndex + 1) % this.endpoints.length;
    logger.warn({ endpoint: this.currentIndex }, 'Rotating to next RPC endpoint');
    return this.getConnection();
  }

  async healthCheck(): Promise<boolean> {
    try {
      const conn = this.getConnection();
      const slot = await conn.getSlot();
      logger.debug({ slot }, 'RPC health check passed');
      return true;
    } catch (err) {
      logger.error({ error: (err as Error).message }, 'RPC health check failed');
      return false;
    }
  }

  get currentEndpoint(): string {
    return this.endpoints[this.currentIndex].replace(/api-key=[^&]+/, 'api-key=***');
  }
}

export const rpcPool = new RpcPool(config.rpcEndpoints);

export function getConnection(commitment?: Commitment): Connection {
  return rpcPool.getConnection(commitment);
}
