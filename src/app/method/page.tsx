import { BRAND, CHAIN, explorerAddress } from "@/config/brand";
import { CHAIN_FACTS, DEPLOYED, PARAMS, POWERS, VAULTS, keeperLive, listFrozen, listerText } from "@/config/contracts";
import { LIMITS, NOT_SAVINGS } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";
import { Block } from "@/components/site/PageHero";
import { PanelPage } from "@/components/site/Panel";

export const metadata = pageMeta({
  path: "/method",
  title: `Method | ${BRAND.name}`,
  description: "How a STOCKING rule is signed, checked and run on Robinhood Chain: the two directions, the daily cap, the vault list frozen at deploy, every power and every limit.",
});

const code = "font-mono text-[0.9em] text-[var(--color-ink)] [overflow-wrap:anywhere]";

export default function MethodPage() {
  return (
    <PanelPage chip="Method" width="mid" title="What does the rule do, and what can it not do?" lede="One contract, one signed rule per wallet, two directions. Everything below is enforced in StockingKeeper's code; nothing depends on our server.">
      <Block id="rule" title="The rule you sign">
        <div className="sk-body grid max-w-[860px] gap-4">
          <p>
            An EIP-712 message with domain <span className={code}>StockingKeeper</span>, version <span className={code}>1</span>, chain {CHAIN.id}: owner, asset (USDG <span className={code}>{CHAIN_FACTS.usdg}</span>), vault, keep line, low line, daily cap, expiry and nonce. Signing costs no gas. Your wallet shows every field before you sign.
          </p>
          <p>
            The contract refuses a rule whose low line is above the keep line, whose gap between them is under {PARAMS.minMoveUsdg} USDG, whose daily cap is under {PARAMS.minMoveUsdg} USDG, whose vault is not on the list, or whose expiry has passed. Smart-contract wallets sign through ERC-1271; wallets with EIP-7702 code fall back to a plain signature check.
          </p>
          <p>
            Then you publish it on chain (<span className={code}>publish(rule, signature)</span>, about 70,000 to 90,000 gas). Publishing makes it your one active rule and puts it in an event so keepers can find it. It needs your current nonce and moves the nonce on, so the rule you published before (and anything else you signed with that nonce) can never run or be published again. To change your lines, sign a new rule and publish it. A rule you signed but never published cannot run.
          </p>
        </div>
      </Block>
      <Block id="directions" title="Two directions, one cap">
        <div className="sk-body grid max-w-[860px] gap-4">
          <p>
            <strong className="text-[var(--color-ink)]">Deposit.</strong> When your wallet holds more than the keep line, the excess (capped by today&apos;s remaining room and by your USDG approval) is pulled, the 0.10 USDG tip is taken out, and the rest is deposited into the vault with the shares minted to you.
          </p>
          <p>
            <strong className="text-[var(--color-ink)]">Refill.</strong> When your wallet drops below the low line, USDG up to the keep line is withdrawn from the vault (capped by today&apos;s room and by what your share approval lets the contract redeem), and sent to you minus the tip.
          </p>
          <p>
            <strong className="text-[var(--color-ink)]">Hold.</strong> If the vault cannot pay a refill (for example when nearly all of its USDG is lent out), the call does not fail silently: it emits <span className={code}>RefillHeld</span> and moves nothing. The daily cap is not used up by a hold. A vault that reverts without any reason makes the call revert instead, so a hold is never recorded for a broken call.
          </p>
          <p>
            The daily cap counts both directions together per UTC day. Moves under {PARAMS.minMoveUsdg} USDG do not happen, so the 0.10 USDG tip is never more than 0.2% of a move.
          </p>
        </div>
      </Block>
      <Block id="vaults" title={keeperLive() ? (listFrozen() ? "A vault list frozen at deploy" : "The vault list set at deploy") : "A vault list to be frozen at deploy"}>
        <div className="sk-body grid max-w-[860px] gap-4">
          <p>
            The constructor fixes the first list: {VAULTS.map((v, i) => (
              <span key={v.address}>
                {i ? " and " : ""}
                <a className="sk-u" href={explorerAddress(v.address)} target="_blank" rel="noreferrer">
                  {v.name}
                </a>
              </span>
            ))}
            . Each one is checked at deploy: the Vault V2 factory <span className={code}>{CHAIN_FACTS.vaultFactory}</span> must answer that it created it, and its asset must be USDG.
          </p>
          <p>
            {listerText(keeperLive(), DEPLOYED.lister)} The code has a lister role (propose a vault, which anyone could add after a public {PARAMS.listDelayHours}-hour wait; retire a vault); with the zero address as lister nobody can ever call it, and the list above is the whole list.
          </p>
          <p>
            If a vault turns bad, STOCKING cannot move anyone out of it. Each user decides for themselves: call revoke(), or publish a new rule that names the other vault, set the share approval to zero, and redeem the shares from the vault directly.
          </p>
          <p>
            The vaults are lending vaults built on Morpho&apos;s open-source Vault V2 contracts and run by their own curators. STOCKING is not affiliated with Morpho or with any curator.
          </p>
        </div>
      </Block>
      <Block id="powers" title="Who can do what">
        <ul className="sk-body grid max-w-[860px] list-disc gap-3 pl-6">
          {POWERS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Block>
      <Block id="limits" title="Limits">
        <p className="sk-note max-w-[860px]">{NOT_SAVINGS}</p>
        <ul className="sk-body mt-6 grid max-w-[860px] list-disc gap-3 pl-6">
          {LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Block>
    </PanelPage>
  );
}
