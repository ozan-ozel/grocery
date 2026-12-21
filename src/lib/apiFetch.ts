// fetch() for this app's own /api/* data endpoints, with one recovery step for
// a 401. The server refreshes an expired access token on its own (see
// lib/auth.ts), so a 401 here normally means the session is really gone. The
// exception is a refresh race: parallel requests carrying the same refresh
// token, where a straggler outside Supabase's reuse interval is rejected even
// though a sibling request already stored fresh cookies. So on a 401, ask
// /api/auth-session once (shared by every request that hits a 401 at the same
// moment) and, if that confirms a live session, retry the original request
// once. Otherwise the original 401 is returned unchanged and the caller treats
// it as it always has.
//
// Bodies passed here must be re-sendable (strings), since a retry sends init
// again as-is.

let sessionCheck: Promise<boolean> | null = null;

function recheckSession(): Promise<boolean> {
  if (!sessionCheck) {
    const baseUrl = import.meta.env.VITE_API_BASE ?? "";
    sessionCheck = fetch(`${baseUrl}/api/auth-session`, { cache: "no-store" })
      .then(
        (res) => res.ok,
        () => false
      )
      .finally(() => {
        sessionCheck = null;
      });
  }
  return sessionCheck;
}

// While the app runs offline from a remembered identity (see useAuth), no
// user-scoped request may leave: the cookie could belong to a different account
// than the lists on screen. Reads wait for the identity check and then run, so
// everything that loads at boot loads late instead of failing. Writes fail like
// a dropped connection; the list sync retries, and a write computed before the
// wait must not be replayed after it.
let held: Promise<boolean> | null = null;
let settleHeld: ((confirmed: boolean) => void) | null = null;

export function holdRequests() {
  if (held) return;
  held = new Promise((resolve) => (settleHeld = resolve));
}

export function releaseRequests(sameUser: boolean) {
  settleHeld?.(sameUser);
  held = null;
  settleHeld = null;
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (held) {
    const isRead = (init?.method ?? "GET") === "GET" || (init?.method === "POST" && input.endsWith("/api/nutrition"));
    if (!isRead || !(await held)) throw new TypeError("offline: identity not confirmed");
  }
  const res = await fetch(input, init);
  if (res.status !== 401) return res;
  if (!(await recheckSession())) return res;
  return fetch(input, init);
}
