import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

const keypair = Keypair.generate();
console.log('=== New Solana Wallet ===');
console.log('Public Key:', keypair.publicKey.toBase58());
console.log('Private Key (base58):', bs58.encode(keypair.secretKey));
console.log('\nAdd this to your .env file:');
console.log(`WALLET_PRIVATE_KEY=${bs58.encode(keypair.secretKey)}`);
console.log('\nFund this address with SOL before running the agent.');
