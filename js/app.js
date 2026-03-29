import { ethers } from "https://esm.sh/ethers@6.13.5";
import { CONFIG, CHAIN_NAMES } from "./config.js";
import COUNTRIES from "./countries-data.js";

const ERC20_TRANSFER = [
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
  "function decimals() view returns (uint8)",
];

const USDC_BALANCE_OF = [
  "function balanceOf(address account) view returns (uint256)",
];

function formatUsdcBalance(str) {
  const n = parseFloat(str);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function shortenAddress(addr) {
  if (!addr || addr.length < 12) return addr || "";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** @type {import('ethers').BrowserProvider | null} */
let browserProvider = null;
/** @type {import('ethers').Signer | null} */
let signer = null;
/** @type {import('ethers').Eip1193Provider | null} */
let eip1193Provider = null;

let providerEventsBound = false;

function getInjectedProvider() {
  if (typeof window.ethereum?.request === "function") return window.ethereum;
  if (typeof window.okxwallet?.ethereum?.request === "function") {
    return window.okxwallet.ethereum;
  }
  if (typeof window.bitkeep?.ethereum?.request === "function") {
    return window.bitkeep.ethereum;
  }
  if (typeof window.BinanceChain?.request === "function") {
    return window.BinanceChain;
  }
  return null;
}

function attachProviderListeners(provider) {
  if (providerEventsBound) return;
  providerEventsBound = true;

  provider.on?.("chainChanged", () => {
    if (!eip1193Provider) return;
    browserProvider = new ethers.BrowserProvider(eip1193Provider);
    syncArbitrumAndUpdateUI().catch(() => {});
  });

  provider.on?.("accountsChanged", async (accounts) => {
    if (!accounts?.length) {
      signer = null;
      browserProvider = null;
      await refreshWalletHud();
      return;
    }
    if (!eip1193Provider) return;
    browserProvider = new ethers.BrowserProvider(eip1193Provider);
    try {
      signer = await browserProvider.getSigner();
      await refreshWalletHud();
      await syncArbitrumAndUpdateUI();
    } catch {
      /* ignore */
    }
  });
}

function escapeHtml(s) {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

async function connectWallet() {
  const provider = getInjectedProvider();
  if (!provider) {
    alert(
      "未检测到 EVM 钱包。请使用 MetaMask、OKX、Bitget、Binance Web3、TokenPocket 等浏览器扩展，或在对应 App 内置浏览器中打开本页。",
    );
    throw new Error("no provider");
  }

  await provider.request({ method: "eth_requestAccounts" });

  eip1193Provider = provider;
  attachProviderListeners(provider);
  browserProvider = new ethers.BrowserProvider(provider);
  signer = await browserProvider.getSigner();
  await refreshWalletHud();
  await syncArbitrumAndUpdateUI();
}

async function refreshWalletHud() {
  const hud = document.getElementById("walletHud");
  const btn = document.getElementById("btnWallet");
  const hudAddr = document.getElementById("hudAddr");
  const hudChain = document.getElementById("hudChain");
  const hudUsdc = document.getElementById("hudUsdc");

  if (!signer || !eip1193Provider) {
    hud.classList.add("is-hidden");
    btn.textContent = "连接钱包";
    btn.classList.remove("connected");
    hudAddr.textContent = "";
    hudAddr.removeAttribute("title");
    hudChain.textContent = "";
    hudUsdc.textContent = "";
    return;
  }

  hud.classList.remove("is-hidden");
  btn.textContent = "更换钱包";
  btn.classList.add("connected");

  const addr = await signer.getAddress();
  hudAddr.textContent = shortenAddress(addr);
  hudAddr.title = addr;

  const id = await readChainId();
  hudChain.textContent =
    id == null ? "—" : (CHAIN_NAMES[id] ?? `链 ID ${id}`);

  try {
    const arbRead = new ethers.JsonRpcProvider(CONFIG.rpcUrls[0]);
    const usdc = new ethers.Contract(
      CONFIG.usdcAddress,
      USDC_BALANCE_OF,
      arbRead,
    );
    const raw = await usdc.balanceOf(addr);
    const s = ethers.formatUnits(raw, CONFIG.usdcDecimals);
    hudUsdc.textContent = formatUsdcBalance(s);
  } catch {
    hudUsdc.textContent = "—";
  }
}

function getRecipient() {
  const c = CONFIG.recipientAddress;
  if (c && ethers.isAddress(c)) return ethers.getAddress(c);
  return null;
}

function sortedCountries() {
  return [...COUNTRIES].sort((a, b) =>
    a.pinyin.localeCompare(b.pinyin, "zh-CN"),
  );
}

let filter = "";

function renderCountries() {
  const list = document.getElementById("countryList");
  list.innerHTML = "";
  const q = filter.trim().toLowerCase();
  const rows = sortedCountries().filter((c) => {
    if (!q) return true;
    return (
      c.zh.includes(q) ||
      c.pinyin.includes(q) ||
      c.code.toLowerCase().includes(q)
    );
  });

  for (const c of rows) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "country-item";
    btn.innerHTML = `<span>${escapeHtml(c.zh)}</span><span class="code">${c.code}</span>`;
    btn.addEventListener("click", () => selectCountry(c));
    list.appendChild(btn);
  }

  if (rows.length === 0) {
    list.innerHTML =
      "<p style='padding:24px;text-align:center;color:#6b7280'>无匹配国家/地区</p>";
  }
}

function selectCountry(c) {
  document.getElementById("countryModal").classList.remove("open");
  const panel = document.getElementById("payPanel");
  panel.classList.add("visible");
  document.getElementById("selectedCountryLabel").textContent = `${c.zh}（${c.code}）`;
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function readChainId() {
  if (!eip1193Provider) return null;
  const bp = new ethers.BrowserProvider(eip1193Provider);
  const net = await bp.getNetwork();
  return Number(net.chainId);
}

/** 若不在 Arbitrum One，请求钱包切换或添加网络（已在此链则直接返回） */
async function ensureArbitrum() {
  if (!eip1193Provider) throw new Error("请先连接钱包");
  const id = await readChainId();
  if (id === CONFIG.arbitrumOneChainId) return;

  const chainIdHex = CONFIG.chainIdHex;
  try {
    await eip1193Provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainIdHex }],
    });
  } catch (e) {
    const code = e?.code ?? e?.data?.originalError?.code;
    if (code === 4902 || code === -32603) {
      await eip1193Provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: CONFIG.chainName,
            nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
            rpcUrls: CONFIG.rpcUrls,
            blockExplorerUrls: [CONFIG.explorer],
          },
        ],
      });
    } else {
      throw e;
    }
  }

  const after = await readChainId();
  if (after !== CONFIG.arbitrumOneChainId) {
    throw new Error("需要切换到 Arbitrum One 才能支付");
  }
}

/**
 * 连接后 / 链变更后：自动尝试切到 Arbitrum，并用 HUD 展示网络与余额。
 */
async function syncArbitrumAndUpdateUI() {
  if (!eip1193Provider || !signer) {
    await refreshWalletHud();
    return;
  }

  browserProvider = new ethers.BrowserProvider(eip1193Provider);

  try {
    let id = await readChainId();
    if (id === CONFIG.arbitrumOneChainId) {
      await refreshWalletHud();
      return;
    }

    const chainEl = document.getElementById("hudChain");
    if (chainEl) chainEl.textContent = "正在切换到 Arbitrum One…";
    try {
      await ensureArbitrum();
    } catch {
      await refreshWalletHud();
      return;
    }

    browserProvider = new ethers.BrowserProvider(eip1193Provider);
    await refreshWalletHud();
  } catch {
    await refreshWalletHud();
  }
}

async function payUsdcDirect() {
  const recipient = getRecipient();
  if (!recipient) {
    alert("收款地址无效。");
    return;
  }

  const status = document.getElementById("txStatus");

  if (!signer) {
    status.textContent = "正在连接钱包…";
    try {
      await connectWallet();
    } catch (e) {
      status.textContent = e?.message === "no provider" ? "" : (e?.message || "连接已取消");
      return;
    }
  }

  const amountStr = String(CONFIG.defaultPayAmount).trim();
  const amount = parseFloat(amountStr);
  if (!Number.isFinite(amount) || amount <= 0) {
    alert("开通费用配置无效，请联系管理员。");
    return;
  }

  status.textContent = "正在检查网络…";

  try {
    await ensureArbitrum();
    browserProvider = new ethers.BrowserProvider(eip1193Provider);
    signer = await browserProvider.getSigner();
    await syncArbitrumAndUpdateUI();

    const usdc = new ethers.Contract(
      CONFIG.usdcAddress,
      ERC20_TRANSFER,
      signer,
    );
    const dec =
      CONFIG.usdcDecimals ??
      Number(await usdc.decimals().catch(() => CONFIG.usdcDecimals));
    const value = ethers.parseUnits(amountStr, dec);

    status.textContent =
      "正在发起 USDC 转账，请在钱包里确认（本页代你提交交易，无需手动复制地址）…";
    const tx = await usdc.transfer(recipient, value);
    status.innerHTML = `已提交：${tx.hash.slice(0, 10)}… <a href="${CONFIG.explorer}/tx/${tx.hash}" target="_blank" rel="noopener">Arbiscan</a>`;
    await tx.wait();
    status.innerHTML += "<br><strong>链上确认完成。</strong>";
    await refreshWalletHud();
  } catch (e) {
    console.error(e);
    status.textContent =
      e?.shortMessage || e?.message || String(e) || "交易失败";
  }
}

function init() {
  document.getElementById("btnWallet").addEventListener("click", async () => {
    try {
      await connectWallet();
    } catch {
      /* user cancelled or no wallet — already handled */
    }
  });

  document.getElementById("btnOpenCorp").addEventListener("click", () => {
    filter = "";
    document.getElementById("countrySearch").value = "";
    renderCountries();
    document.getElementById("countryModal").classList.add("open");
  });

  document.getElementById("countrySearch").addEventListener("input", (e) => {
    filter = e.target.value;
    renderCountries();
  });

  document.getElementById("countryModal").addEventListener("click", (e) => {
    if (e.target.id === "countryModal") {
      document.getElementById("countryModal").classList.remove("open");
    }
  });

  document.getElementById("payAmountDisplay").textContent =
    CONFIG.defaultPayAmount;
  document.getElementById("btnPay").addEventListener("click", payUsdcDirect);
}

init();
