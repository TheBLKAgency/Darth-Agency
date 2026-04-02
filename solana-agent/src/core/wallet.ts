import { Keypair, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import bs58 from 'bs58';
import { config } from '../config';
import { getConnection } from './rpc';
import { logger } from '../monitoring/logger';
import { retry } from '../utils/retry';

export interface TokenBalance {
  mint: string;
  amount: number;       // raw token amount (UI amount, already divided by decimals)
  decimals: number;
  uiAmount: number;
}

class WalletManager {
  private _keypair: Keypair | null = null;

  get keypair(): Keypair {
    if (!this._keypair) {
      this._keypair = Keypair.fromSecretKey(bs58.decode(config.walletPrivateKey));
      logger.info({ publicKey: this.publicKey.toBase58() }, 'Wallet loaded');
    }
    return this._keypair;
  }

  get publicKey(): PublicKey {
    return this.keypair.publicKey;
  }

  async getSOLBalance(): Promise<number> {
    return retry(async () => {
      const conn = getConnection();
      const balance = await conn.getBalance(this.publicKey);
      return balance / LAMPORTS_PER_SOL;
    }, 'getSOLBalance');
  }

  async getTokenBalances(): Promise<TokenBalance[]> {
    return retry(async () => {
      const conn = getConnection();
      const response = await conn.getParsedTokenAccountsByOwner(this.publicKey, {
        programId: TOKEN_PROGRAM_ID,
      });

      return response.value
        .map(account => {
          const info = account.account.data.parsed.info;
          const tokenAmount = info.tokenAmount;
          return {
            mint: info.mint as string,
            amount: Number(tokenAmount.amount),
            decimals: tokenAmount.decimals as number,
            uiAmount: tokenAmount.uiAmount as number,
          };
        })
        .filter(t => t.uiAmount > 0);
    }, 'getTokenBalances');
  }

  async getAllBalances(): Promise<{ sol: number; tokens: TokenBalance[] }> {
    const [sol, tokens] = await Promise.all([
      this.getSOLBalance(),
      this.getTokenBalances(),
    ]);
    return { sol, tokens };
  }
}

export const wallet = new WalletManager();
