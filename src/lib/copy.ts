/* Shared honest wording. One place, so pages, /api/proof, llms.txt and the README say the same thing. */

export const NOT_SAVINGS =
  "STOCKING is not a savings product. Lending vaults can hold withdrawals when utilisation is high, can take losses from bad debt, and a share can be worth less after fees. Nothing here is a promise of anything.";

export const READ_NOT_PROMISE = "Read from the chain at the block shown. Not a promise of anything.";

export const LIMITS: string[] = [
  "Not a savings product: a vault lends your USDG to borrowers. When most of it is lent out (high utilisation), a refill can wait until borrowers repay or the curator frees liquidity. STOCKING records such a hold on chain (RefillHeld) instead of hiding it.",
  "What a vault pays can be zero or less after fees, and bad debt in an underlying market can reduce what your shares are worth. STOCKING shows vault figures as read data with the block and time, never as a promise.",
  "Every move costs a fixed 0.10 USDG tip to whoever runs it, taken from the moved amount, plus nothing else from STOCKING. Moves under 50 USDG do not happen.",
  "The rule moves at most your daily cap per UTC day, in both directions together. A large spend can take more than a day to refill.",
  "Your USDG approval and your share approval are the hard limits. Revoke either one, or call revoke() on the contract, and that direction stops at once.",
  "USDG's issuer can pause the token or freeze an address. Vault owners and curators keep the powers listed on /vaults. STOCKING cannot override any of them.",
  "Anyone can run a rebalance, including bots. They can choose when, never how much or where.",
];
