// The limit of new games and seats on the spare. On Cloudflare the binding LIMIT of wrangler.jsonc does this, with the
// same numbers. An address is kept until its minute is over, in memory only.
export const REQUESTS_A_MINUTE = 30;
const MINUTE = 60_000;

export function limiter(now: () => number) {
  let minute = 0;
  const seen = new Map<string, number>();
  return (address: string) => {
    const current = Math.floor(now() / MINUTE);
    if (current !== minute) seen.clear();
    minute = current;
    const requests = (seen.get(address) ?? 0) + 1;
    seen.set(address, requests);
    return requests <= REQUESTS_A_MINUTE;
  };
}
