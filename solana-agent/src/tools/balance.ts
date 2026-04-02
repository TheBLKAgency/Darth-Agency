import { wallet, TokenBalance } from '../core/wallet';
import { toolRegistry } from '../harness/tool-registry';

export function registerBalanceTools(): void {
  toolRegistry.register({
    name: 'get_sol_balance',
    description: 'Get the SOL balance of the agent wallet',
    execute: async () => {
      const balance = await wallet.getSOLBalance();
      return { balance, publicKey: wallet.publicKey.toBase58() };
    },
  });

  toolRegistry.register({
    name: 'get_token_balances',
    description: 'Get all SPL token balances in the agent wallet',
    execute: async () => {
      const tokens = await wallet.getTokenBalances();
      return { tokens };
    },
  });

  toolRegistry.register({
    name: 'get_all_balances',
    description: 'Get SOL and all token balances',
    execute: async () => wallet.getAllBalances(),
  });
}
