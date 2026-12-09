"use server";

import { revalidatePath } from "next/cache";
import { PLAN_TENURE_MONTHS } from "@/lib/constants";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string };

export type ActionResultWithPassword =
  | { ok: true; password: string; userId?: string; warning?: string }
  | { ok: false; error: string };

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "You must be logged in", supabase, user: null };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return { ok: false as const, error: "Admin access required", supabase, user: null };
  }

  return { ok: true as const, supabase, user };
}

async function writeAudit(
  supabase: Awaited<ReturnType<typeof createClient>>,
  action: string,
  detail: string,
  actorId?: string
) {
  await supabase.rpc("write_audit_log", {
    p_action: action,
    p_detail: detail,
    p_actor_id: actorId ?? undefined,
  });
}

function revalidateAdminUserPaths() {
  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/billing");
}

/** Create an investor account (skip referral). Optionally fund active investment. */
export async function adminCreateUser(input: {
  email: string;
  fullName: string;
  password: string;
  initialInvestmentCad?: number;
}): Promise<ActionResultWithPassword> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const password = input.password;

  if (!email || !email.includes("@")) {
    return { ok: false, error: "Enter a valid email" };
  }
  if (fullName.length < 2) {
    return { ok: false, error: "Enter the full name" };
  }
  if (password.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters" };
  }

  const initial = input.initialInvestmentCad;
  if (
    initial !== undefined &&
    initial !== null &&
    (!Number.isInteger(initial) || initial < 1)
  ) {
    return { ok: false, error: "Initial investment must be a whole number ≥ 1" };
  }

  const adminAuth = createServiceRoleClient();
  const { data: created, error: createError } =
    await adminAuth.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        skip_referral: "true",
      },
    });

  if (createError || !created.user) {
    return {
      ok: false,
      error: createError?.message ?? "Could not create user",
    };
  }

  const userId = created.user.id;

  // Wait briefly for handle_new_user trigger to create the profile
  let profileReady = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data: profile } = await gate.supabase
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();
    if (profile?.id) {
      profileReady = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  if (!profileReady) {
    return {
      ok: false,
      error:
        "User was created in Auth but profile is missing. Run migrations and retry funding separately.",
    };
  }

  await gate.supabase.from("user_credentials").upsert(
    {
      user_id: userId,
      password_text: password,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (initial && initial >= 1) {
    const fund = await creditActiveInvestment(
      gate.supabase,
      gate.user.id,
      userId,
      initial
    );
    if (!fund.ok) {
      await writeAudit(
        gate.supabase,
        "User created",
        `Created ${email} but funding failed: ${fund.error}`,
        gate.user.id
      );
      revalidateAdminUserPaths();
      // Account exists — still return password so admin can share login
      return {
        ok: true,
        password,
        userId,
        warning: `User created, but funding failed: ${fund.error}`,
      };
    }
  }

  await writeAudit(
    gate.supabase,
    "User created",
    initial && initial >= 1
      ? `Created ${email} with $${initial} active investment`
      : `Created ${email}`,
    gate.user.id
  );

  revalidateAdminUserPaths();
  return { ok: true, password, userId };
}

/** Set a new password for a user. Returned once for admin to copy — not stored. */
export async function adminSetUserPassword(input: {
  userId: string;
  password: string;
}): Promise<ActionResultWithPassword> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const password = input.password;
  if (password.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters" };
  }

  const { data: target } = await gate.supabase
    .from("profiles")
    .select("id, email, role")
    .eq("id", input.userId)
    .maybeSingle();

  if (!target) {
    return { ok: false, error: "User not found" };
  }

  const adminAuth = createServiceRoleClient();
  const { error } = await adminAuth.auth.admin.updateUserById(input.userId, {
    password,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  await gate.supabase.from("user_credentials").upsert(
    {
      user_id: input.userId,
      password_text: password,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  await writeAudit(
    gate.supabase,
    "Password reset",
    `Set new password for ${target.email}`,
    gate.user.id
  );

  revalidatePath("/admin/users");
  revalidatePath("/admin/audit-logs");
  return { ok: true, password };
}

/** Add to a user's active investment (manual credit, no referral commissions). */
export async function adminAddInvestment(input: {
  userId: string;
  amountCad: number;
}): Promise<ActionResult> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const amount = Number(input.amountCad);
  if (!Number.isInteger(amount) || amount < 1) {
    return { ok: false, error: "Amount must be a whole number ≥ 1" };
  }

  const { data: target } = await gate.supabase
    .from("profiles")
    .select("id, email, role")
    .eq("id", input.userId)
    .maybeSingle();

  if (!target || target.role === "admin") {
    return { ok: false, error: "Investor not found" };
  }

  const result = await creditActiveInvestment(
    gate.supabase,
    gate.user.id,
    input.userId,
    amount
  );
  if (!result.ok) return result;

  await writeAudit(
    gate.supabase,
    "Investment credited",
    `Added $${amount} to ${target.email}`,
    gate.user.id
  );

  revalidateAdminUserPaths();
  return { ok: true };
}

/** Deduct from a user's active investment (reduces/ends active plans). */
export async function adminDeductInvestment(input: {
  userId: string;
  amountCad: number;
}): Promise<ActionResult> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const amount = Number(input.amountCad);
  if (!Number.isInteger(amount) || amount < 1) {
    return { ok: false, error: "Amount must be a whole number ≥ 1" };
  }

  const { data: target } = await gate.supabase
    .from("profiles")
    .select("id, email, role")
    .eq("id", input.userId)
    .maybeSingle();

  if (!target || target.role === "admin") {
    return { ok: false, error: "Investor not found" };
  }

  const { data: plans, error: plansError } = await gate.supabase
    .from("payment_submissions")
    .select("id, amount_cad")
    .eq("user_id", input.userId)
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (plansError) {
    return { ok: false, error: plansError.message };
  }

  const active = plans ?? [];
  const total = active.reduce((sum, p) => sum + Number(p.amount_cad), 0);
  if (amount > total) {
    return {
      ok: false,
      error: `Cannot deduct $${amount}; active investment is only $${total}`,
    };
  }

  let remaining = amount;
  for (const plan of active) {
    if (remaining <= 0) break;
    const current = Number(plan.amount_cad);
    if (current <= remaining) {
      const { error } = await gate.supabase
        .from("payment_submissions")
        .update({
          status: "declined" as const,
          decline_reason: "Admin balance deduction",
          reviewed_at: new Date().toISOString(),
          reviewed_by: gate.user.id,
          starts_at: null,
          ends_at: null,
        })
        .eq("id", plan.id);
      if (error) return { ok: false, error: error.message };
      remaining -= current;
    } else {
      const { error } = await gate.supabase
        .from("payment_submissions")
        .update({ amount_cad: current - remaining })
        .eq("id", plan.id);
      if (error) return { ok: false, error: error.message };
      remaining = 0;
    }
  }

  await writeAudit(
    gate.supabase,
    "Investment deducted",
    `Deducted $${amount} from ${target.email}`,
    gate.user.id
  );

  revalidateAdminUserPaths();
  return { ok: true };
}

async function creditActiveInvestment(
  supabase: Awaited<ReturnType<typeof createClient>>,
  adminId: string,
  userId: string,
  amount: number
): Promise<ActionResult> {
  const now = new Date();
  const endsAt = new Date(now);
  endsAt.setMonth(endsAt.getMonth() + PLAN_TENURE_MONTHS);

  const { error } = await supabase.from("payment_submissions").insert({
    user_id: userId,
    amount_cad: amount,
    receipt_path: "admin://manual-credit",
    status: "active",
    source: "admin_adjustment",
    plan_id: "1y",
    plan_multiplier: 2,
    plan_months: 12,
    reviewed_at: now.toISOString(),
    reviewed_by: adminId,
    starts_at: now.toISOString(),
    ends_at: endsAt.toISOString(),
  });

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** Update and publish/unpublish the investor portal headline. */
export async function adminUpdatePortalHeadline(input: {
  message: string;
  isPublished: boolean;
}): Promise<ActionResult> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const message = input.message.trim();
  if (input.isPublished && message.length < 3) {
    return { ok: false, error: "Enter a headline before publishing" };
  }

  const { data: existing } = await gate.supabase
    .from("portal_announcements")
    .select("id")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const payload = {
    message,
    is_published: input.isPublished,
    updated_by: gate.user.id,
    updated_at: new Date().toISOString(),
  };

  if (existing?.id) {
    const { error } = await gate.supabase
      .from("portal_announcements")
      .update(payload)
      .eq("id", existing.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await gate.supabase
      .from("portal_announcements")
      .insert(payload);
    if (error) return { ok: false, error: error.message };
  }

  await writeAudit(
    gate.supabase,
    input.isPublished ? "Headline published" : "Headline updated",
    input.isPublished
      ? `Published portal headline: ${message.slice(0, 120)}`
      : "Unpublished / saved portal headline draft",
    gate.user.id
  );

  revalidatePath("/admin/users");
  revalidatePath("/admin/headline");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/team");
  revalidatePath("/dashboard/billing");
  return { ok: true };
}
