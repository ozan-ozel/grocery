import { useEffect, useRef, useState } from "react";
import {
  clearBootCaches,
  clearWorkoutQueue,
  loadCachedState,
  loadLastTenant,
  loadSessionHint,
  saveSessionHint,
} from "@/lib/bootCache";

import { holdRequests, releaseRequests } from "@/lib/apiFetch";
import { readTenantFromUrl, writeSectionToUrl } from "@/lib/store";

// `offline`: the identity is the remembered one, not yet confirmed by the
// server. The shell shows only the cached list, and apiFetch holds every
// request until the check below succeeds.
type Session = { email: string | null; userId: string | null; offline?: boolean };

// With a list to fall back on, a connection too weak to answer counts as none.
const CHECK_TIMEOUT_MS = 6_000;
const RECHECK_MS = 15_000;

// null = still checking; undefined = signed out; Session = signed in.
//
// The previous identity is remembered to invalidate boot caches when
// /api/auth-session confirms a different user, and to open the cached list when
// the server can't be reached at all. App otherwise waits for that response
// before mounting user-scoped hooks, which may write cached profiles back.
export function useAuth() {
  const [session, setSession] = useState<Session | null | undefined>(null);
  const [checked, setChecked] = useState(false);
  const [initialSessionHint] = useState(loadSessionHint);
  const cachedRef = useRef(initialSessionHint);

  const offline = !!session?.offline;
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    fetchAppSession();
  }, []);

  // Keep asking until the server confirms who this is.
  useEffect(() => {
    if (!offline) return;
    const check = () => void fetchAppSession();
    const onVisible = () => document.visibilityState === "visible" && check();
    const first = window.setTimeout(check, 1_000);
    const timer = window.setInterval(check, RECHECK_MS);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [offline]);

  // Reads the canonical { email, userId } pair from our own backend.
  // userId here is always app_users.id (the Google sub), never a raw
  // Supabase uuid — TenantSwitcher etc. compare it directly against
  // households.owner_id.
  const checkingRef = useRef(false);
  async function fetchAppSession(): Promise<void> {
    if (checkingRef.current) return;
    checkingRef.current = true;
    const canOpenOffline =
      !!cachedRef.current && !!loadCachedState(readTenantFromUrl() ?? loadLastTenant());
    const abort = new AbortController();
    const timer = canOpenOffline
      ? window.setTimeout(() => abort.abort(), CHECK_TIMEOUT_MS)
      : undefined;
    try {
      const res = await fetch("/api/auth-session", {
        credentials: "include",
        cache: "no-store",
        signal: abort.signal,
      });
      // Only a 401 or 409 is an answer about this session; a server error says
      // nothing about it and must not wipe lists that may hold unsent edits.
      if (res.status >= 500) throw new Error(`auth-session ${res.status}`);
      setUnreachable(false);
      if (res.ok) {
        const data = (await res.json()) as { email: string | null; userId: string | null };
        // A different user on this browser than the hint claimed (someone
        // signed in after someone else's cookie expired without a sign-out):
        // drop every boot cache before recording the new one, so the previous
        // account's cached lists can't be painted on the next visit.
        const previous = cachedRef.current;
        if (previous && previous.userId !== data.userId) clearBootCaches();
        releaseRequests(previous?.userId === data.userId);
        if (data.userId) {
          saveSessionHint({ email: data.email, userId: data.userId });
          cachedRef.current = { email: data.email, userId: data.userId };
        } else {
          clearBootCaches();
          cachedRef.current = null;
        }
        setSession({ email: data.email, userId: data.userId });
      } else {
        // Confirmed no session. Wipe the caches now rather than leaving them
        // for whoever opens this browser next.
        clearBootCaches();
        releaseRequests(false);
        cachedRef.current = null;
        setSession(undefined);
      }
    } catch {
      // Network failure, not a rejection — the cookie may well still be good,
      // so leave the caches alone, open the cached list if there is one, and
      // re-check.
      if (canOpenOffline && cachedRef.current) {
        const { email, userId } = cachedRef.current;
        holdRequests();
        setSession((current) => {
          if (current) return current;
          // The list is the one section that works without the server.
          writeSectionToUrl("alisveris");
          return { email, userId, offline: true };
        });
      } else {
        setUnreachable(true);
        setSession(undefined);
      }
    } finally {
      window.clearTimeout(timer);
      checkingRef.current = false;
      setChecked(true);
    }
  }

  function signInWithGoogle() {
    // Full-page navigation, not fetch — OAuth needs a top-level browser
    // navigation to Google's consent screen. Handled entirely server-side
    // by api/auth-google-start.ts / api/auth-callback.ts — see
    // docs/superpowers/specs/2026-09-10-backend-only-oauth-design.md.
    // returnTo is a relative path, not the full URL: the backend's
    // isSafeReturnTo() rejects absolute URLs as an open-redirect guard.
    const returnTo = window.location.pathname + window.location.search;
    window.location.href = "/api/auth-google-start?returnTo=" + encodeURIComponent(returnTo);
  }

  async function signOut() {
    await fetch("/api/auth-logout", { method: "POST", credentials: "include" });
    clearBootCaches();
    cachedRef.current = null;
    setSession(undefined);
  }

  // Resolves only once the server confirms the account is gone. It used to
  // ignore the response — which hid that the endpoint didn't exist on Vercel,
  // so "Hesabı Sil" looked like a sign-out while deleting nothing. Throws on
  // any failure so the caller (DeleteAccountFlow) can say so.
  async function deleteAccount(feedback?: { reason: string; otherText?: string }) {
    const res = await fetch("/api/auth-delete-account", {
      method: "DELETE",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(feedback ?? {}),
    });
    if (!res.ok) throw new Error(`account deletion failed (${res.status})`);
    if (cachedRef.current?.userId) clearWorkoutQueue(cachedRef.current.userId);
    clearBootCaches();
    cachedRef.current = null;
    setSession(undefined);
  }

  return {
    session,
    checked,
    unreachable,
    signInWithGoogle,
    signOut,
    deleteAccount,
  };
}
