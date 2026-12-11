// POST /api/admin/create-admin — Owner-only. Creates a new admin panel
// account (Supabase Auth user + `profiles` row with role='admin').
//
// WHY A SERVER ROUTE: creating a user with client-side `signUp` would sign
// the Owner out and sign in as the new user. The Supabase Admin API needs
// the service-role key, which must never reach the browser — so it runs
// here, server-side, via getSupabaseServer().
//
// SECURITY — three gates, all server-side:
//  1. The caller must send their Supabase access token (Authorization:
//     Bearer <token>). The token is verified with the anon client;
//     a forged or expired token is rejected.
//  2. The caller's `profiles.role` must be 'owner' (checked with the
//     service-role client, which bypasses RLS — the RLS + role-guard
//     trigger are a second layer, not the only one).
//  3. The new account is ALWAYS role='admin' — the route never accepts a
//     role from the request body, so nobody can create an owner.
// The password is set by the Owner and must be shared with the new admin
// securely, outside the panel. The synthetic @chyrx.local address can
// never receive mail, so no email is sent. email_confirm: true because
// email confirmation is OFF in Supabase for this project.
//
// REQUIRES: SUPABASE_SERVICE_ROLE_KEY in the Vercel env vars (server-only).
// If it is missing, the route returns a clear 500 — check Vercel Project
// Settings → Environment Variables.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase-server";
import {
  usernameToEmail,
  validateAdminPassword,
  validateMinecraftUsername,
} from "@/lib/usernames";

export async function POST(req: NextRequest) {
  const service = getSupabaseServer();
  if (!service) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY is not configured on the server — add it in Vercel Project Settings → Environment Variables, then redeploy.",
      },
      { status: 500 },
    );
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Supabase is not configured on the server." }, { status: 500 });
  }

  // Gate 1 — verify the caller's access token.
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const anon = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: callerData, error: callerError } = await anon.auth.getUser(token);
  const caller = callerData?.user;
  if (callerError || !caller) {
    return NextResponse.json({ error: "Invalid or expired session — sign in again." }, { status: 401 });
  }

  // Gate 2 — the caller must be the Owner.
  const { data: callerProfile } = await service
    .from("profiles")
    .select("role")
    .eq("id", caller.id)
    .maybeSingle();
  if (!callerProfile || callerProfile.role !== "owner") {
    return NextResponse.json({ error: "Only the Owner can create admin accounts." }, { status: 403 });
  }

  // Validate the new admin's details.
  let body: { username?: unknown; password?: unknown };
  try {
    body = (await req.json()) as { username?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const usernameError = validateMinecraftUsername(username);
  if (usernameError) return NextResponse.json({ error: usernameError }, { status: 400 });
  const passwordError = validateAdminPassword(password);
  if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

  const email = usernameToEmail(username);

  // Create the Auth user (email_confirm: true — confirmation is OFF).
  const { data: created, error: createError } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError || !created.user) {
    const message = /already registered|already exists|duplicate/i.test(createError?.message ?? "")
      ? `An account with the Minecraft username "${username}" already exists.`
      : (createError?.message ?? "Could not create the Auth user.");
    return NextResponse.json({ error: message }, { status: 400 });
  }
  const newUserId = created.user.id;

  // Link the Minecraft UUID when this username is a known in-game player,
  // so the Admins page / player detail can show their panel role.
  let minecraftUuid: string | null = null;
  const { data: playerRow } = await service
    .from("players")
    .select("uuid")
    .ilike("name", username)
    .maybeSingle();
  if (playerRow?.uuid) minecraftUuid = String(playerRow.uuid);

  // Insert the profiles row — ALWAYS role='admin' (never from the body).
  const { error: profileError } = await service.from("profiles").insert({
    id: newUserId,
    minecraft_uuid: minecraftUuid,
    minecraft_name: username,
    role: "admin",
  });
  if (profileError) {
    // Roll back the Auth user so a half-created account never lingers.
    await service.auth.admin.deleteUser(newUserId);
    return NextResponse.json(
      { error: `Account created but the profiles row failed: ${profileError.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, username, minecraftUuid }, { status: 201 });
}
