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

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status !== 401) return res;
  if (!(await recheckSession())) return res;
  return fetch(input, init);
}
