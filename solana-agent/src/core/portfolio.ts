import { wallet } from './wallet';
import { getMultiplePrices, getSOLPrice } from '../tools/price';
import { agentState } from '../harness/state';
import { TOKENS } from '../utils/constants';
import { logger } from '../monitoring/logger';
import { savePortfolioSnapshot } from '../data/trade-journal';

export async function refreshPortfolio(): Promise<void> {
  const { sol, tokens } = await wallet.getAllBalances();
  const solPrice = await getSOLPrice();

  agentState.solBalance = sol;
  agentState.tokenPrices.set(TOKENS.SOL, solPrice);

  let totalValue = sol * solPrice;

  if (tokens.length > 0) {
    const mints = tokens.map(t => t.mint);
    const prices = await getMultiplePrices(mints);

    for (const token of tokens) {
      const price = prices.get(token.mint);
      if (price) {
        agentState.tokenPrices.set(token.mint, price);
        totalValue += token.uiAmount * price;
      }
    }
  }

  agentState.totalValueUsd = totalValue;

  // Track peak for drawdown
  if (totalValue > agentState.peakValueUsd) {
    agentState.peakValueUsd = totalValue;
  }

  // Set starting value on first refresh
  if (agentState.startingValueUsd === 0) {
    agentState.startingValueUsd = totalValue;
  }

  logger.info({
    totalUsd: totalValue.toFixed(2),
    sol: sol.toFixed(4),
    solPrice: solPrice.toFixed(2),
    tokens: tokens.length,
    positions: agentState.positions.length,
  }, 'Portfolio refreshed');
}

export async function takePortfolioSnapshot(): Promise<void> {
  savePortfolioSnapshot(
    agentState.totalValueUsd,
    agentState.solBalance,
    JSON.stringify(agentState.positions),
  );
  logger.debug('Portfolio snapshot saved');
}
