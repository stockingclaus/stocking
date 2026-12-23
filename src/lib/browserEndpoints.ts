/*
 * Where the browser reads the chain. Always through the site's own relay (/api/rpc): the public Robinhood Chain RPC answers
 * browsers with a broken CORS header ("*,*") and the second public RPC refuses browser origins, so calling them directly only
 * produced console errors. A local test chain (127.0.0.1) is the one exception, so end-to-end runs on anvil keep working.
 */
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/;

export function browserEndpoints(configured: string): string[] {
  return LOCAL.test(configured) ? ["/api/rpc", configured] : ["/api/rpc"];
}

/** Attempts per read: the relay gets a second try after a short wait when it is the only endpoint. */
export const attemptsFor = (endpoints: string[]) => (endpoints.length === 1 ? 2 : endpoints.length);
export const RETRY_MS = 700;
