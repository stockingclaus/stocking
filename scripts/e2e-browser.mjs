// Browser end-to-end runs (needs playwright and a local Chrome; run from a folder that has playwright).
//   mainnet:  the site built and started normally on :7420 (public endpoints, StockingKeeper not deployed). One-click wallet read,
//             /vaults live reads, /new blocked state, wallet dialog with a fake EIP-6963 MetaMask + Phantom, add chain, navbar
//             chip/menu/disconnect, mobile menu, no overflow 360-1440 before and after connect, /deploy 404 (removed after deploy).
//             node e2e-browser.mjs --mainnet
//   anvil:    1. node scripts/rpc-relay.mjs <port>  2. anvil --port 7421 --chain-id 4663 --fork-url http://127.0.0.1:<port>
//             3. npx tsx scripts/e2e-setup.mts > e2e.json  4. build + start the site with NEXT_PUBLIC_ROBINHOOD_RPC_URL and
//             ROBINHOOD_RPC_URL = http://127.0.0.1:7421, NEXT_PUBLIC_STOCKING_LOCAL_KEEPER / NEXT_PUBLIC_STOCKING_LOCAL_BLOCK from
//             e2e.json (process environment only)
//             5. node e2e-browser.mjs --anvil e2e.json   (sign, approve, publish, deposit, spend, refill, history, edit, revoke)
// Playwright is loaded from PLAYWRIGHT_PATH when set (absolute path to the package), else from node resolution.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { encodeFunctionData, toFunctionSelector } from "viem";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const MAINNET = process.argv.includes("--mainnet");
const E = MAINNET ? { wallet: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" } : JSON.parse(readFileSync(process.argv.find((a) => a.endsWith(".json")) ?? "e2e.json", "utf8"));
const BASE = process.env.E2E_BASE ?? "http://localhost:7420";
const ANVIL = "http://127.0.0.1:7421";
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const results = [];
const ok = (name, cond, detail = "") => {
  results.push([cond ? "PASS" : "FAIL", name, detail]);
  console.log(cond ? "PASS" : "FAIL", name, detail);
};
const rpc = async (method, params = []) => {
  const j = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
  if (j.error) throw new Error(`anvil ${method}: ${j.error.message}`);
  return j.result;
};
const pad = (h) => h.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const usdgOf = async (a) => Number(BigInt(await rpc("eth_call", [{ to: USDG, data: "0x70a08231" + pad(a) }, "latest"]))) / 1e6;

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  let chain = sessionStorage.getItem("__chain") || "0x1"; if (sessionStorage.getItem("__added")) window.__added = JSON.parse(sessionStorage.getItem("__added")); const listeners = {};
  const emit = (ev, v) => (listeners[ev] || []).forEach((f) => f(v));
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  const mm = { isMetaMask: true, on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); }, removeListener() {}, async request({ method, params }) {
    window.__log = window.__log || []; window.__log.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (params[0].chainId !== "0x1237" || !window.__added) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); chain = "0x1237"; sessionStorage.setItem("__chain", chain); emit("chainChanged", chain); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; sessionStorage.setItem("__added", JSON.stringify(params[0])); chain = params[0].chainId; sessionStorage.setItem("__chain", chain); emit("chainChanged", chain); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon, rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon, rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const clippedText = (page, root) =>
  page.evaluate((sel) => {
    const out = [];
    for (const rootEl of document.querySelectorAll(sel)) {
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent.trim();
        const el = n.parentElement;
        if (!text || !el || el.closest("[hidden],.sr-only,[aria-hidden=true]")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (!rects.length) continue;
        const box = { l: Math.min(...rects.map((r) => r.left)), r: Math.max(...rects.map((r) => r.right)), t: Math.min(...rects.map((r) => r.top)), b: Math.max(...rects.map((r) => r.bottom)) };
        for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (s.textOverflow === "ellipsis" && a.scrollWidth > a.clientWidth) out.push(`ellipsis "${text.slice(0, 40)}" ${a.scrollWidth}>${a.clientWidth}`);
          const clipX = s.overflowX !== "visible";
          const clipY = s.overflowY !== "visible";
          if (!clipX && !clipY) continue;
          const c = a.getBoundingClientRect();
          const bl = c.left + a.clientLeft;
          const bt = c.top + a.clientTop;
          if ((clipX && (box.l < bl - 1 || box.r > bl + a.clientWidth + 1)) || (clipY && (box.t < bt - 1 || box.b > bt + a.clientHeight + 1)))
            out.push(`clipped "${text.slice(0, 40)}" text ${Math.round(box.l)}-${Math.round(box.r)} box ${Math.round(bl)}-${Math.round(bl + a.clientWidth)} (${a.className || a.tagName})`);
        }
      }
    }
    return [...new Set(out)];
  }, root);



const browser = await chromium.launch({ channel: "chrome" });
async function actor(width = 1280, withWallet = true) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, bypassCSP: !MAINNET });
  if (withWallet) await ctx.addInitScript(wallet(E.wallet));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return { ctx, page };
}
const visibleConnect = (page) => page.locator("[data-testid=nav-connect]:visible").first();
async function connect(page) {
  await visibleConnect(page).click();
  await page.waitForSelector("[data-testid=wallet-dialog]");
  const phantom = page.locator('[data-testid="wallet-app.phantom"]');
  const phantomOff = (await phantom.count()) > 0 && (await phantom.first().isDisabled());
  await page.locator('[data-testid="wallet-io.metamask"]').click();
  await page.waitForSelector("[data-testid=account-chip]:visible", { timeout: 20000 });
  return phantomOff;
}
const PAGES = ["/", "/new", "/vaults", "/method", "/evidence", "/roadmap", "/token", `/stocking/${E.wallet.toLowerCase()}`];

if (MAINNET) {
  // 1. One-click read without a wallet: real balances of a wallet, the example rule's decision, nothing sent.
  {
    const { ctx, page } = await actor(1280, false);
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    ok("hero gauge reads a real wallet's USDG", await page.waitForFunction(() => !document.querySelector("[data-testid=check-usdg] .sk-skel") && /\d/.test(document.querySelector("[data-testid=check-usdg]")?.textContent ?? "") && !/Reading/.test(document.querySelector("[data-testid=gauge-move]")?.textContent ?? "Reading"), null, { timeout: 60000 }).then(() => true, () => false));
    ok("vault table read at a block", /Read at block/.test((await page.locator("[data-testid=vault-table-read]").textContent()) ?? ""));
    const before = await page.locator("[data-testid=line-keep]").getAttribute("aria-valuenow");
    const moveBefore = (await page.locator("[data-testid=gauge-move]").textContent()) ?? "";
    await page.locator("[data-testid=line-keep]").focus();
    for (let i = 0; i < 30; i++) await page.keyboard.press("PageUp");
    const after = await page.locator("[data-testid=line-keep]").getAttribute("aria-valuenow");
    const moveAfter = (await page.locator("[data-testid=gauge-move]").textContent()) ?? "";
    ok("keep line moves from the keyboard and the move is recomputed", Number(after) > Number(before) && !/Reading/.test(moveAfter), `${before} -> ${after}; ${moveBefore} -> ${(await page.locator("[data-testid=gauge-move]").textContent()) ?? ""}`);
    const box = await page.locator("[data-testid=line-low]").boundingBox();
    const lowBefore = await page.locator("[data-testid=line-low]").getAttribute("aria-valuenow");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60, { steps: 6 });
    await page.mouse.up();
    ok("low line drags with the pointer", Number(await page.locator("[data-testid=line-low]").getAttribute("aria-valuenow")) < Number(lowBefore));
    await page.fill("[data-testid=check-input]", "0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010");
    await page.click("[data-testid=check-run]");
    const res = await page.waitForSelector("[data-testid=check-example]", { timeout: 60000 }).then(() => true, () => false);
    ok("one-click check reads a real wallet without a wallet", res);
    ok("it says the contract is not deployed", /not deployed yet/.test((await page.locator("[data-testid=check-example]").textContent()) ?? ""));
    await page.goto(BASE + "/vaults", { waitUntil: "domcontentloaded" });
    ok("/vaults shows two vaults read at a block", (await page.locator("[data-testid=vault-card]").count()) === 2 && (await page.locator("[data-testid=read-at]").count()) === 1);
    await page.goto(BASE + "/evidence", { waitUntil: "domcontentloaded" });
    ok("/evidence says not deployed and shows no counts", /Not deployed yet/.test((await page.locator("[data-testid=keeper-status]").textContent()) ?? "") && (await page.locator("[data-testid=counts-empty]").count()) === 1);
    await ctx.close();
  }
  // 2. Wallet: Phantom disabled, add chain, chip, menu, disconnect; /new stays blocked while the contract is not deployed.
  {
    const { ctx, page } = await actor(1280, true);
    await page.goto(BASE + "/new", { waitUntil: "domcontentloaded" });
    const phantomOff = await connect(page);
    ok("Phantom listed and disabled", phantomOff);
    ok("chain added on connect (0x1237)", await page.evaluate(() => Boolean(window.__added && window.__added.chainId === "0x1237")));
    ok("/new says owner action needed and disables signing", /not deployed yet/.test((await page.locator("[data-testid=new-blocked]").textContent()) ?? "") && (await page.locator("[data-testid=btn-sign]").isDisabled()));
    await page.locator("[data-testid=account-chip]:visible").first().click();
    ok("account menu opens", await page.locator("[data-testid=account-menu]").waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false));
    await page.locator("[data-testid=account-disconnect]").click();
    ok("disconnect returns the Connect button", await visibleConnect(page).isVisible().catch(() => false));
    ok("no transaction sent", (await page.evaluate(() => window.__sent ?? 0)) === 0);
    await ctx.close();
  }
  // 3. Mobile menu.
  {
    const { ctx, page } = await actor(390, false);
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-testid=menu-open]").click();
    ok("mobile menu opens", await page.locator("[data-testid=mobile-menu]").isVisible());
    await page.keyboard.press("Escape");
    ok("Escape closes it", (await page.locator("[data-testid=mobile-menu]").count()) === 0);
    await ctx.close();
  }
  // 4. Fit at 360-1440 before and after connect; no clipped text on main pages.
  for (const w of [360, 390, 768, 1024, 1280, 1440]) {
    const { ctx, page } = await actor(w);
    for (const path of PAGES) {
      await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) ok(`no sideways scroll ${path} @${w}`, false, `${over}px`);
      const clip = await clippedText(page, "main");
      if (clip.length) ok(`no clipped text ${path} @${w}`, false, clip.slice(0, 3).join(" | "));
    }
    ok(`all pages fit @${w}`, true);
    await page.goto(BASE + "/vaults", { waitUntil: "domcontentloaded" });
    await connect(page);
    const after = await page.evaluate(() => {
      const hs = [...document.querySelectorAll("header")];
      return Math.max(0, ...hs.map((h) => h.scrollWidth - h.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    ok(`header fits after connect @${w}`, after <= 0, `${after}px`);
    await ctx.close();
  }
  // 5. There is no deploy page on any host.
  const local = (await fetch(BASE + "/deploy")).status;
  ok("/deploy is gone (404)", local === 404, String(local));
} else {
  const snapshot = await rpc("evm_snapshot");
  try {
    const { ctx, page } = await actor(1280, true);
    const start = await usdgOf(E.wallet);
    ok("test wallet funded with 1,300 USDG on the fork", start === 1300, String(start));
    await page.goto(BASE + "/new", { waitUntil: "domcontentloaded" });
    const phantomOff = await connect(page);
    ok("Phantom disabled, MetaMask connected, chain added", phantomOff && (await page.evaluate(() => window.__added?.chainId === "0x1237")));
    const read1300 = await page.waitForFunction(() => /1,300/.test(document.querySelector("[data-testid=new-usdg]")?.textContent ?? ""), null, { timeout: 150000 }).then(() => true, () => false);
    ok("/new reads the wallet's 1,300 USDG", read1300, read1300 ? "" : ((await page.locator("[data-testid=new-stocking]").textContent()) ?? "").slice(0, 400));
    ok("preview before any approval says the USDG approval is missing", /approval is below 50/.test((await page.locator("[data-testid=new-plan]").textContent()) ?? ""));
    // shape errors are shown before signing
    await page.fill("[data-testid=f-low]", "480");
    ok("a band under 50 USDG is refused before signing", (await page.locator("[data-testid=shape-problem]").count()) === 1 && (await page.locator("[data-testid=btn-sign]").isDisabled()));
    await page.fill("[data-testid=f-low]", "400");
    const step = async (id, testid) => {
      await page.click(`[data-testid=btn-${id}]`);
      return page.waitForSelector(`[data-testid=${testid}], [data-testid=new-error]`, { timeout: 120000 }).then(async (el) => ((await el.getAttribute("data-testid")) === testid ? "ok" : await el.textContent()));
    };
    ok("sign the rule (EIP-712, no gas)", (await step("sign", "signed")) === "ok");
    ok("approve exact USDG", (await step("usdg", "tx-usdg")) === "ok");
    await page.waitForFunction(() => !document.querySelector("[data-testid=btn-shares]")?.hasAttribute("disabled"), null, { timeout: 60000 });
    ok("approve shares", (await step("shares", "tx-shares")) === "ok");
    await page.waitForFunction(() => !document.querySelector("[data-testid=btn-publish]")?.hasAttribute("disabled"), null, { timeout: 60000 });
    ok("publish the rule", (await step("publish", "tx-publish")) === "ok");
    await page.waitForFunction(() => !document.querySelector("[data-testid=btn-run]")?.hasAttribute("disabled"), null, { timeout: 60000 });
    ok("after the approvals the preview says deposit 800", /800\.00 USDG/.test((await page.locator("[data-testid=new-plan]").textContent()) ?? ""));
    ok("run the first move from the wallet (deposit)", (await step("run", "tx-run")) === "ok");
    await page.waitForTimeout(1500);
    const afterDeposit = await usdgOf(E.wallet);
    // 800 pulled (799.90 deposited as shares), and the 0.10 tip comes back because this wallet ran the move itself
    ok("wallet holds the keep line plus its own tip after the deposit", afterDeposit === 500.1, String(afterDeposit));
    // spend: 150.10 USDG leaves the wallet
    await rpc("eth_sendTransaction", [{ from: E.wallet, to: USDG, data: "0xa9059cbb" + pad("0x000000000000000000000000000000000000bEEF") + (150_100_000).toString(16).padStart(64, "0") }]);
    ok("spent down to 350", (await usdgOf(E.wallet)) === 350);
    // one-click check from the home page, without a wallet
    const v = await actor(1280, false);
    await v.page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await v.page.fill("[data-testid=check-input]", E.wallet);
    await v.page.click("[data-testid=check-run]");
    await v.page.waitForSelector("[data-testid=check-onchain]", { timeout: 150000 });
    const said = (await v.page.locator("[data-testid=check-onchain]").textContent()) ?? "";
    ok("one-click check (eth_call of rebalance on the published rule) says refill 150", /refill from the vault, 150/.test(said), said.slice(0, 160));
    await v.ctx.close();
    // refill from the stocking page
    await page.goto(BASE + `/stocking/${E.wallet.toLowerCase()}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-testid=account-chip]:visible", { timeout: 20000 });
    await page.waitForSelector("[data-testid=view-run]", { timeout: 60000 });
    await page.click("[data-testid=view-run]");
    await page.waitForFunction(() => document.querySelectorAll("[data-testid=history] tbody tr").length >= 3, null, { timeout: 120000 }).catch(() => {});
    const refilled = await usdgOf(E.wallet);
    ok("refill brings the wallet back to the keep line", refilled === 500, String(refilled));
    const rows = await page.locator("[data-testid=history] tbody tr").allTextContents();
    ok("history lists publish, deposit and refill from the contract's events", rows.some((r) => /Rule published/.test(r)) && rows.some((r) => /Deposit into/.test(r)) && rows.some((r) => /Refill from/.test(r)), rows.join(" / ").slice(0, 200));
    // nothing to do now: the run button's eth_call is refused in plain words
    await page.click("[data-testid=view-run]");
    const refused = await page.waitForSelector("p.sk-note[role=alert]", { timeout: 60000 }).then((e) => e.textContent(), () => "");
    ok("a run with nothing to do is refused before the wallet opens", /Nothing to move right now/.test(refused ?? ""), refused ?? "");
    // edit: sign a rule with a lower keep line and publish it; the first rule must stop working
    await page.goto(BASE + "/new", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-testid=account-chip]:visible", { timeout: 20000 });
    await page.waitForFunction(() => /500/.test(document.querySelector("[data-testid=new-usdg]")?.textContent ?? ""), null, { timeout: 150000 }).catch(() => {});
    await page.fill("[data-testid=f-keep]", "440");
    await page.fill("[data-testid=f-low]", "350");
    ok("edit: sign the new rule", (await step("sign", "signed")) === "ok");
    ok("edit: the new signature is not marked stale", (await page.locator("[data-testid=sig-stale]").count()) === 0);
    await page.waitForFunction(() => !document.querySelector("[data-testid=btn-publish]")?.hasAttribute("disabled"), null, { timeout: 60000 });
    ok("edit: run stays off until the new rule is published", await page.locator("[data-testid=btn-run]").isDisabled());
    ok("edit: publish the new rule", (await step("publish", "tx-publish")) === "ok");
    const idx = await fetch(BASE + `/api/stocking?a=${E.wallet.toLowerCase()}`).then((r) => r.json());
    const pubs = (idx.events ?? []).filter((e) => e.kind === "published");
    const first = pubs[0];
    const tuple = (r) => ({ owner: r.owner, asset: r.asset, vault: r.vault, keepAmount: BigInt(r.keepAmount), lowWater: BigInt(r.lowWater), maxMovePerDay: BigInt(r.maxMovePerDay), expiry: BigInt(r.expiry), nonce: BigInt(r.nonce) });
    const ABI = JSON.parse(readFileSync(new URL("../src/lib/contracts/keeper-abi.json", import.meta.url), "utf8"));
    // the wallet now holds 500 with a 440 keep line, so the old rule (keep 500) and the new one (keep 440) differ
    const replay = await rpc("eth_call", [{ from: "0x000000000000000000000000000000000000dEaD", to: E.keeper, data: encodeFunctionData({ abi: ABI, functionName: "rebalance", args: [tuple(first.rule), first.signature] }) }, "latest"]).then(() => "ran", (e) => e.message);
    const notPublished = toFunctionSelector("NotPublished()");
    ok("edit: the replaced rule can no longer run (NotPublished)", pubs.length === 2 && first.rule.keepAmount === "500000000" && replay !== "ran" && (replay.includes(notPublished) || replay.includes("NotPublished")), `${pubs.length} published; ${String(replay).slice(0, 120)}`);
    const republish = await rpc("eth_call", [{ from: "0x000000000000000000000000000000000000dEaD", to: E.keeper, data: encodeFunctionData({ abi: ABI, functionName: "publish", args: [tuple(first.rule), first.signature] }) }, "latest"]).then(() => "ran", (e) => e.message);
    ok("edit: the replaced rule cannot be published again", republish !== "ran", String(republish).slice(0, 120));
    await page.goto(BASE + `/stocking/${E.wallet.toLowerCase()}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => /440\.00 USDG/.test(document.querySelector("[data-testid=view-rule]")?.textContent ?? ""), null, { timeout: 120000 }).catch(() => {});
    ok("edit: the stocking page shows the new keep line", /440\.00 USDG/.test((await page.locator("[data-testid=view-rule]").textContent()) ?? ""));
    // revoke
    await page.goto(BASE + "/new", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-testid=account-chip]:visible", { timeout: 20000 });
    ok("revoke every rule", (await step("revoke", "tx-revoke")) === "ok");
    await page.goto(BASE + `/stocking/${E.wallet.toLowerCase()}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => /No published rule/.test(document.querySelector("[data-testid=view-rule]")?.textContent ?? ""), null, { timeout: 60000 }).catch(() => {});
    ok("after revoke the rule is no longer current", /No published rule/.test((await page.locator("[data-testid=view-rule]").textContent()) ?? ""));
    await page.goto(BASE + "/evidence", { waitUntil: "domcontentloaded" });
    const counts = (await page.locator("[data-testid=counts]").textContent()) ?? "";
    ok("/evidence counts 2 rules, 1 deposit, 1 refill from events", /Rules published2/.test(counts) && /Deposits1/.test(counts) && /Refills1/.test(counts), counts);
    await ctx.close();
  } finally {
    const back = await rpc("evm_revert", [snapshot]).catch(() => false);
    if (!back) console.log("note: evm_revert did not apply; restart anvil before the next run");
  }
}

await browser.close();
const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
