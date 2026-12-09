"use server";

import { createServiceRoleClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Upsert the signed-in user's password mirror for admin visibility.
 * Call after successful signup, login, or password reset.
 */
export async function recordOwnPassword(
  password: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const trimmed = password.trim();
  if (trimmed.length < 8) {
    return { ok: false, error: "Password too short" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Not signed in" };
  }

  const { error } = await supabase.from("user_credentials").upsert(
    {
      user_id: user.id,
      password_text: trimmed,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

/**
 * After signup when email confirmation is required (no session yet),
 * store the password mirror via service role for the new user id.
 */
export async function recordSignupPassword(input: {
  userId: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const trimmed = input.password.trim();
  if (trimmed.length < 8) {
    return { ok: false, error: "Password too short" };
  }
  if (!input.userId) {
    return { ok: false, error: "Missing user id" };
  }

  const admin = createServiceRoleClient();
  const { error } = await admin.from("user_credentials").upsert(
    {
      user_id: input.userId,
      password_text: trimmed,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}
