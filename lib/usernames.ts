// Minecraft-username → Supabase Auth identity helpers. Plain module —
// no "use client" — so both client code (lib/auth.tsx) and server route
// handlers (app/api/...) can import it.
//
// Login uses a Minecraft username + password (not email). Supabase Auth
// still needs an email, so a username is mapped to a synthetic address:
//
//   usernameToEmail("RockyXreal") === "rockyxreal@chyrx.local"
//
// The synthetic address can never receive mail, so email confirmation
// must stay OFF in Supabase (Auth → Providers → Email).
//
// AUTH MODEL (2026-12-11): there is NO public signup. Only the Owner
// creates admin accounts (POST /api/admin/create-admin, service-role
// key). A normal player cannot log in at all — they only see the public
// landing page. A `profiles.role` of 'player' means "login blocked".

/** Synthetic email domain for Minecraft-username logins. Never a real mailbox. */
export const CHYRX_EMAIL_DOMAIN = "chyrx.local";

/** Minecraft usernames: 3–16 chars, letters/digits/underscore. */
export const MINECRAFT_USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${CHYRX_EMAIL_DOMAIN}`;
}

/** Display name for a synthetic email (the part before '@'). */
export function displayNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  return local || "User";
}

/** Client-side validation for a Minecraft username. Returns an error or null. */
export function validateMinecraftUsername(username: string): string | null {
  const name = username.trim();
  if (!name) return "Enter your Minecraft username.";
  if (!MINECRAFT_USERNAME_RE.test(name)) {
    return "Minecraft usernames are 3–16 characters: letters, numbers and underscore only.";
  }
  return null;
}

/** Password rule for admin accounts the Owner creates (and for login). */
export function validateAdminPassword(password: string): string | null {
  if (!password) return "Enter a password.";
  if (password.length < 6) return "Password must be at least 6 characters.";
  return null;
}
