import { allowPublic, tooMany } from "@/lib/guard";
import { readChain } from "@/lib/server/vaults";
import { publicError } from "@/lib/server/public-error";
import { fail, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/* GET /api/chain: the listed vaults, the USDG/USD feed and StockingKeeper as read at one block (cached 60 s). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "chain", 60, 3000))) return tooMany();
  try {
    return ok(await readChain(), 30);
  } catch (e) {
    publicError("chain", e);
    return fail("The chain could not be read right now.");
  }
}
