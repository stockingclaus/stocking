import { explorerAddress, shortAddress } from "@/config/brand";
import { VAULTS } from "@/config/contracts";
import { READ_NOT_PROMISE } from "@/lib/copy";
import { fmtUsdg } from "@/lib/rule";
import type { ChainRead } from "@/lib/server/vaults";

const u = (x: string | null) => (x === null ? "unread" : fmtUsdg(BigInt(x), 0));
export const delay = (s: number | null) => (s === null ? "unread" : s === 0 ? "no wait" : s % 86_400 === 0 ? `${s / 86_400} days` : `${(s / 3600).toFixed(1)} hours`);
export const utcTime = (t: number) => new Date(t * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";

/* The vault list (frozen at deploy) as one plain table, every figure read at one block. On phones each row becomes labelled lines. */
export function VaultTable({ c }: { c: ChainRead | null }) {
  return (
    <div>
      <table className="sk-table stack" data-testid="vault-table">
        <thead>
          <tr>
            <th>Vault</th>
            <th>Address</th>
            <th className="num">Size, USDG</th>
            <th className="num">Could leave now, USDG</th>
            <th>Curator</th>
            <th>Wait to raise its fee</th>
            <th className="num">Read at block</th>
          </tr>
        </thead>
        <tbody>
          {VAULTS.map((v, i) => {
            const r = c?.vaults[i] ?? null;
            const liquid = r && r.idle !== null ? (BigInt(r.idle) + BigInt(r.marketFree ?? "0")).toString() : null;
            return (
              <tr key={v.address}>
                <td className="lead" data-label="Vault">
                  <span className="text-[16px] font-bold">{v.name}</span>
                  <span className="ml-2 text-[13.5px] text-[var(--color-muted)]">{v.symbol}</span>
                </td>
                <td data-label="Address">
                  <a className="sk-u font-mono text-[13.5px]" href={explorerAddress(v.address)} target="_blank" rel="noreferrer">
                    {shortAddress(v.address)}
                  </a>
                </td>
                <td className="num" data-label="Size, USDG">
                  {r ? u(r.totalAssets) : "unread"}
                </td>
                <td className="num" data-label="Could leave now, USDG">
                  {u(liquid)}
                </td>
                <td data-label="Curator">
                  <div>
                  {r?.curator ? (
                    <a className="sk-u font-mono text-[13.5px]" href={explorerAddress(r.curator)} target="_blank" rel="noreferrer">
                      {shortAddress(r.curator)}
                    </a>
                  ) : (
                    "unread"
                  )}
                  <span className="block text-[13px] text-[var(--color-muted)]">picks the markets and caps</span>
                  </div>
                </td>
                <td data-label="Wait to raise its fee">{r ? delay(r.timelocks.setPerformanceFee) : "unread"}</td>
                <td className="num" data-label="Read at block">
                  {c ? c.block.toLocaleString("en-US") : "unread"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-4 max-w-[760px] text-[14px] text-[var(--color-muted)]" data-testid="vault-table-read">
        {c ? `Read at block ${c.block.toLocaleString("en-US")}, ${utcTime(c.time)}. Size is the vault's total assets. ` : "The chain could not be read right now; reload for live figures. "}
        &ldquo;Could leave now&rdquo; is the vault&apos;s idle USDG plus what its liquidity market has free, shared with every other depositor. The curator decides where the USDG is lent, within the vault&apos;s caps and delays. {READ_NOT_PROMISE}
      </p>
    </div>
  );
}
