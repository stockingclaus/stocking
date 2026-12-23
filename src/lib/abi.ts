import { parseAbi, type Abi } from "viem";
import keeperAbi from "@/lib/contracts/keeper-abi.json";

/** StockingKeeper, from the forge build (scripts/contracts-artifacts.mjs). */
export const KEEPER_ABI = keeperAbi as Abi;

export const ERC20_ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function totalSupply() view returns (uint256)",
]);

/** The Vault V2 reads and writes the site uses. maxDeposit/maxWithdraw are not used: Vault V2 returns 0 for them by design. */
export const VAULT_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function asset() view returns (address)",
  "function totalAssets() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function convertToAssets(uint256 shares) view returns (uint256)",
  "function previewRedeem(uint256 shares) view returns (uint256)",
  "function previewWithdraw(uint256 assets) view returns (uint256)",
  "function owner() view returns (address)",
  "function curator() view returns (address)",
  "function performanceFee() view returns (uint96)",
  "function managementFee() view returns (uint96)",
  "function liquidityAdapter() view returns (address)",
  "function sendAssetsGate() view returns (address)",
  "function receiveAssetsGate() view returns (address)",
  "function timelock(bytes4 selector) view returns (uint256)",
  "function redeem(uint256 shares, address receiver, address onBehalf) returns (uint256)",
]);

export const FACTORY_ABI = parseAbi(["function isVaultV2(address) view returns (bool)"]);

export const BLUE_ABI = parseAbi([
  "function market(bytes32 id) view returns (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee)",
]);

export const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
  "function description() view returns (string)",
]);
