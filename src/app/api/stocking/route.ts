import { isAddress } from "@/config/brand";
import { keeperLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { readIndex } from "@/lib/server/indexer";
import { publicError } from "@/lib/server/public-error";
import { bad, fail, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/stocking?a=0x…: every StockingKeeper event of one owner (rules published, revokes, moves, holds), from the
 * site's event index, plus how far the index has read. The browser re-reads balances, nonce and approvals itself.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "stocking", 60, 3000))) return tooMany();
  const a = (new URL(request.url).searchParams.get("a") ?? "").toLowerCase();
  if (!isAddress(a)) return bad("Give an address: ?a=0x… (40 hex characters).");
  if (!keeperLive()) return ok({ deployed: false, owner: a, events: [], index: null }, 30);
  try {
    const idx = await readIndex();
    const events = idx.events.filter((e) => "owner" in e && e.owner === a);
    return ok({ deployed: true, owner: a, events, index: { from: idx.from, cursor: idx.cursor, head: idx.head, complete: idx.complete, readAt: idx.readAt } }, 10);
  } catch (e) {
    publicError("stocking", e);
    return fail("The event index could not be read right now.");
  }
}
