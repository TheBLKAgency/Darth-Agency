import 'dotenv/config';
import { wallet } from '../src/core/wallet';
import { TOKENS } from '../src/utils/constants';

async function main() {
  console.log('=== Wallet Balance Check ===');
  console.log('Public Key:', wallet.publicKey.toBase58());

  const { sol, tokens } = await wallet.getAllBalances();
  console.log(`\nSOL Balance: ${sol.toFixed(6)} SOL`);

  if (tokens.length > 0) {
    console.log('\nToken Balances:');
    const knownTokens = new Map(Object.entries(TOKENS).map(([k, v]) => [v, k]));
    for (const token of tokens) {
      const name = knownTokens.get(token.mint) ?? token.mint.slice(0, 8) + '...';
      console.log(`  ${name}: ${token.uiAmount}`);
    }
  } else {
    console.log('\nNo token balances found.');
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
