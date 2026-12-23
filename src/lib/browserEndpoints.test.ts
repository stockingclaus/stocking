import { test } from "node:test";
import assert from "node:assert/strict";
import { attemptsFor, browserEndpoints } from "./browserEndpoints";

test("the browser reads only through the site relay on a public RPC", () => {
  assert.deepEqual(browserEndpoints("https://rpc.mainnet.chain.robinhood.com"), ["/api/rpc"]);
  assert.deepEqual(browserEndpoints("https://robinhood-rpc.publicnode.com"), ["/api/rpc"]);
  assert.equal(attemptsFor(["/api/rpc"]), 2);
});

test("a local test chain keeps its direct endpoint", () => {
  assert.deepEqual(browserEndpoints("http://127.0.0.1:7421"), ["/api/rpc", "http://127.0.0.1:7421"]);
});
