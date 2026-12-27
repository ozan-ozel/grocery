// api/agent-login.ts
//
// Signs a QA/test agent in without real Google:
//
//   GET /api/agent-login?_action=login[&email=x@local.dev][&returnTo=/path]
//     -> a real Supabase session cookie (Admin API generateLink + verifyOtp).
//   GET /api/agent-login?_debug=1 -> { "ready": boolean }, nothing else.
//
// There is no secret, so the limits below are the whole protection. Each one is
// enforced here, not by a script:
//   1. Only *@local.dev accounts. No request can name a real one.
//   2. Never on a Vercel deployment. There is no flag to turn it on there.
//   3. Only from this computer: every host and client address the request
//      carries must be loopback. That refuses the ngrok tunnel used for phone
//      testing, which publishes the same local server.
//   4. Not from another website's page (Sec-Fetch-Site).
// Every refusal is a plain 404.

import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { createHash } from "node:crypto";

const DEFAULT_AGENT_EMAIL = "agent@local.dev";
const AGENT_EMAIL_RE = /^[a-z0-9._+-]{1,64}@local\.dev$/;

// `vercel dev` runs functions with VERCEL_ENV "development" (or unset).
function isDeployed(): boolean {
  const env = process.env.VERCEL_ENV;
  return Boolean(env && env !== "development") || Boolean(process.env.VERCEL_DEPLOYMENT_ID);
}

function isLoopbackHost(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host.trim());
}

function isLoopbackAddress(address: string): boolean {
  return /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/i.test(address.trim());
}

// A header may list several hops; all of them must pass.
function headerPasses(request: Request, name: string, test: (part: string) => boolean): boolean {
  const value = request.headers.get(name);
  return value === null || value.split(",").every(test);
}

function isFromThisComputer(request: Request): boolean {
  return (
    isLoopbackHost(new URL(request.url).host) &&
    ["host", "x-forwarded-host", "x-original-host"].every((h) =>
      headerPasses(request, h, isLoopbackHost),
    ) &&
    ["x-forwarded-for", "x-real-ip", "x-vercel-forwarded-for"].every((h) =>
      headerPasses(request, h, isLoopbackAddress),
    ) &&
    !["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? "")
  );
}

function notFound(): Response {
  return new Response("not found", { status: 404 });
}

function errorResponse(message: string, status = 500): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sameOriginReturnTo(raw: string | null, requestUrl: URL): string {
  if (!raw) return "/";
  try {
    const target = new URL(raw, requestUrl);
    return target.origin === requestUrl.origin
      ? target.pathname + target.search + target.hash
      : "/";
  } catch {
    return "/";
  }
}

function testAppUserId(email: string): string {
  return `agent-${createHash("sha256").update(email).digest("hex").slice(0, 32)}`;
}

// A single boolean on purpose: `_debug=1` must not say which var is missing.
function isReady(): boolean {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SECRET_KEY,
  );
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (isDeployed() || !isFromThisComputer(request)) return notFound();
    if (request.method !== "GET") return notFound();

    const url = new URL(request.url);
    if (url.searchParams.get("_debug") === "1") {
      return new Response(JSON.stringify({ ready: isReady() }), {
        headers: { "content-type": "application/json" },
      });
    }
    if (url.searchParams.get("_action") === "login") return handleLogin(url);
    return notFound();
  },
};

async function handleLogin(url: URL): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !anonKey || !serviceKey) return notFound();

  const email = (url.searchParams.get("email") ?? DEFAULT_AGENT_EMAIL).trim().toLowerCase();
  if (!AGENT_EMAIL_RE.test(email)) return notFound();
  const returnTo = sameOriginReturnTo(url.searchParams.get("returnTo"), url);

  const base = `${supabaseUrl.replace(/\/$/, "")}/rest/v1`;
  const serviceHeaders = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    accept: "application/json",
    "content-type": "application/json",
  };

  const admin = createClient(supabaseUrl, serviceKey);

  let supabaseUid: string;
  const { data: existing, error: listError } = await admin.auth.admin.listUsers();
  if (listError) return errorResponse(`failed to list users: ${listError.message}`);
  const found = existing.users.find((u) => u.email?.toLowerCase() === email);
  if (found) {
    supabaseUid = found.id;
  } else {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (createError || !created.user) {
      return errorResponse(`failed to create agent user: ${createError?.message}`);
    }
    supabaseUid = created.user.id;
  }

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (linkError || !linkData.properties?.hashed_token) {
    return errorResponse(`failed to generate link: ${linkError?.message}`);
  }

  const responseHeaders = new Headers({ location: returnTo });
  const supabase = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return [];
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          const parts = [`${name}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax"];
          if (options?.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
          responseHeaders.append("set-cookie", parts.join("; "));
        }
      },
    },
  });
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: linkData.properties.hashed_token,
  });
  if (verifyError) {
    return errorResponse(`failed to verify link: ${verifyError.message}`);
  }

  const appUserId = testAppUserId(email);
  const upsertUserRes = await fetch(`${base}/app_users`, {
    method: "POST",
    headers: { ...serviceHeaders, prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ id: appUserId, email }),
  });
  if (!upsertUserRes.ok) {
    return errorResponse(`failed to upsert app_users: ${await upsertUserRes.text()}`);
  }
  const upsertMapRes = await fetch(`${base}/auth_user_map`, {
    method: "POST",
    headers: { ...serviceHeaders, prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ supabase_uid: supabaseUid, app_user_id: appUserId }),
  });
  if (!upsertMapRes.ok) {
    return errorResponse(`failed to upsert auth_user_map: ${await upsertMapRes.text()}`);
  }

  return new Response(null, { status: 302, headers: responseHeaders });
}
