/** 企业账户开通 — Arbitrum One USDC 收款地址 */
export const CONFIG = {
  recipientAddress: "0x3b79184FC65Acf393B419f8935380615dC4640DC",
  arbitrumOneChainId: 42161,
  chainIdHex: "0xa4b1",
  usdcAddress: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  usdcDecimals: 6,
  defaultPayAmount: "150",
  rpcUrls: ["https://arb1.arbitrum.io/rpc"],
  chainName: "Arbitrum One",
  explorer: "https://arbiscan.io",
};

/** 钱包当前链 ID → 展示名称（未列出则显示「链 ID xxx」） */
export const CHAIN_NAMES = {
  1: "Ethereum",
  5: "Goerli",
  10: "Optimism",
  56: "BNB Chain",
  97: "BSC Testnet",
  137: "Polygon",
  250: "Fantom",
  324: "zkSync Era",
  8453: "Base",
  42161: "Arbitrum One",
  42170: "Arbitrum Nova",
  43114: "Avalanche",
  59144: "Linea",
  81457: "Blast",
};
