"use server";

import { revalidatePath } from "next/cache";
import {
  getInvestmentPlan,
  MIN_INVESTMENT_CAD,
  PAYMENT_STATUSES,
  PLAN_TENURE_MONTHS,
  type InvestmentPlanId,
} from "@/lib/constants";
import { toZonedYmd } from "@/lib/profit";
import { createClient } from "@/lib/supabase/server";
import type {
  PaymentStatus,
  ProfitRequestStatus,
  ProfitRequestType,
} from "@/types/database";

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string };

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

function revalidateProfitPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/withdrawals");
  revalidatePath("/admin/audit-logs");
}

export async function submitPaymentSubmission(input: {
  amountCad: number;
  receiptPath: string;
  planId: InvestmentPlanId;
}): Promise<ActionResult> {
  const amount = Number(input.amountCad);
  if (
    !Number.isFinite(amount) ||
    !Number.isInteger(amount) ||
    amount < MIN_INVESTMENT_CAD
  ) {
    return {
      ok: false,
      error: `Enter a whole number of at least $${MIN_INVESTMENT_CAD}`,
    };
  }
  if (!input.receiptPath?.trim()) {
    return { ok: false, error: "Receipt upload is required" };
  }

  const plan = getInvestmentPlan(input.planId);
  if (!plan) {
    return { ok: false, error: "Select an investment plan" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be logged in" };
  }

  const expectedPrefix = `${user.id}/`;
  if (!input.receiptPath.startsWith(expectedPrefix)) {
    return { ok: false, error: "Invalid receipt path" };
  }

  const { error } = await supabase.from("payment_submissions").insert({
    user_id: user.id,
    amount_cad: amount,
    receipt_path: input.receiptPath,
    status: PAYMENT_STATUSES.PENDING,
    plan_id: plan.id,
    plan_multiplier: plan.multiplier,
    plan_months: plan.months,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  await writeAudit(
    supabase,
    "Payment submitted",
    `Submitted receipt for $${amount} (${plan.label})`,
    user.id
  );

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/billing");
  revalidatePath("/admin/approvals");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/admin");
  return { ok: true };
}

export async function submitSupportTicket(message: string): Promise<ActionResult> {
  const trimmed = message.trim();
  if (trimmed.length < 5) {
    return { ok: false, error: "Please write a short message" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be logged in" };
  }

  const { error } = await supabase.from("support_tickets").insert({
    user_id: user.id,
    message: trimmed,
    status: "open",
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  await writeAudit(
    supabase,
    "Support ticket",
    trimmed.slice(0, 120),
    user.id
  );

  revalidatePath("/dashboard/billing");
  revalidatePath("/admin/support");
  revalidatePath("/admin/audit-logs");
  return { ok: true };
}

export async function reviewPaymentSubmission(input: {
  id: string;
  status: Extract<PaymentStatus, "active" | "declined">;
  declineReason?: string;
}): Promise<ActionResult> {
  if (input.status !== "active" && input.status !== "declined") {
    return { ok: false, error: "Invalid status" };
  }

  if (input.status === "declined" && !input.declineReason?.trim()) {
    return { ok: false, error: "Please enter a decline reason" };
  }

  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const { data: payment } = await gate.supabase
    .from("payment_submissions")
    .select("amount_cad, user_id, plan_months, plan_id")
    .eq("id", input.id)
    .maybeSingle();

  const now = new Date();
  const startsAt = now.toISOString();
  const months =
    payment?.plan_months && payment.plan_months > 0
      ? payment.plan_months
      : PLAN_TENURE_MONTHS;
  const endsAt = new Date(now);
  endsAt.setMonth(endsAt.getMonth() + months);

  const { error } = await gate.supabase
    .from("payment_submissions")
    .update(
      input.status === "active"
        ? {
            status: "active" as const,
            decline_reason: null,
            reviewed_at: startsAt,
            reviewed_by: gate.user.id,
            starts_at: startsAt,
            ends_at: endsAt.toISOString(),
          }
        : {
            status: "declined" as const,
            decline_reason: input.declineReason!.trim(),
            reviewed_at: startsAt,
            reviewed_by: gate.user.id,
            starts_at: null,
            ends_at: null,
          }
    )
    .eq("id", input.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  const amount = payment ? Number(payment.amount_cad) : 0;
  await writeAudit(
    gate.supabase,
    input.status === "active" ? "Payment approved" : "Payment declined",
    input.status === "active"
      ? `Activated investment of $${amount} (${payment?.plan_id ?? "plan"})`
      : `Declined $${amount}: ${input.declineReason!.trim()}`,
    gate.user.id
  );

  revalidatePath("/admin/approvals");
  revalidatePath("/admin/audit-logs");
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/team");
  return { ok: true };
}

export async function closeSupportTicket(id: string): Promise<ActionResult> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const { error } = await gate.supabase
    .from("support_tickets")
    .update({
      status: "closed",
      closed_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    return { ok: false, error: error.message };
  }

  await writeAudit(
    gate.supabase,
    "Support closed",
    `Closed ticket ${id}`,
    gate.user.id
  );

  revalidatePath("/admin/support");
  revalidatePath("/admin/audit-logs");
  return { ok: true };
}

/** Admin: set or update today's profit for a partner (Toronto calendar date). */
export async function setDailyProfit(input: {
  userId: string;
  amountCad: number;
  profitDate?: string;
}): Promise<ActionResult> {
  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const amount = Number(input.amountCad);
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 0) {
    return { ok: false, error: "Enter a whole number of at least $0" };
  }

  const profitDate = input.profitDate?.trim() || toZonedYmd(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(profitDate)) {
    return { ok: false, error: "Invalid profit date" };
  }

  const { data: target } = await gate.supabase
    .from("profiles")
    .select("id, email, role")
    .eq("id", input.userId)
    .maybeSingle();

  if (!target || target.role === "admin") {
    return { ok: false, error: "Partner not found" };
  }

  const { data: existing } = await gate.supabase
    .from("daily_profits")
    .select("id")
    .eq("user_id", input.userId)
    .eq("profit_date", profitDate)
    .maybeSingle();

  if (existing) {
    const { data: claim } = await gate.supabase
      .from("profit_requests")
      .select("id, status")
      .eq("daily_profit_id", existing.id)
      .maybeSingle();

    if (claim && claim.status !== "declined") {
      return {
        ok: false,
        error: "Cannot change today's profit after a withdraw/reinvest request",
      };
    }

    const { error } = await gate.supabase
      .from("daily_profits")
      .update({
        amount_cad: amount,
        created_by: gate.user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);

    if (error) {
      return { ok: false, error: error.message };
    }
  } else {
    const { error } = await gate.supabase.from("daily_profits").insert({
      user_id: input.userId,
      profit_date: profitDate,
      amount_cad: amount,
      created_by: gate.user.id,
    });

    if (error) {
      return { ok: false, error: error.message };
    }
  }

  await writeAudit(
    gate.supabase,
    "Daily profit set",
    `Set $${amount} for ${target.email} on ${profitDate}`,
    gate.user.id
  );

  revalidateProfitPaths();
  return { ok: true };
}

/** Partner: request withdraw or reinvest of today's profit (once). */
export async function submitProfitRequest(input: {
  requestType: ProfitRequestType;
}): Promise<ActionResult> {
  if (input.requestType !== "withdraw" && input.requestType !== "reinvest") {
    return { ok: false, error: "Invalid request type" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be logged in" };
  }

  const today = toZonedYmd(new Date());
  const { data: daily } = await supabase
    .from("daily_profits")
    .select("id, amount_cad")
    .eq("user_id", user.id)
    .eq("profit_date", today)
    .maybeSingle();

  if (!daily || Number(daily.amount_cad) <= 0) {
    return { ok: false, error: "No today's profit available to claim" };
  }

  const amount = Number(daily.amount_cad);
  if (!Number.isInteger(amount) || amount <= 0) {
    return { ok: false, error: "No today's profit available to claim" };
  }

  const { data: existing } = await supabase
    .from("profit_requests")
    .select("id, status")
    .eq("daily_profit_id", daily.id)
    .maybeSingle();

  if (existing && existing.status !== "declined") {
    return {
      ok: false,
      error: "You already submitted a request for today's profit",
    };
  }

  if (existing?.status === "declined") {
    const { error } = await supabase
      .from("profit_requests")
      .update({
        request_type: input.requestType,
        amount_cad: amount,
        status: "pending",
        decline_reason: null,
        reviewed_at: null,
        reviewed_by: null,
        created_at: new Date().toISOString(),
      })
      .eq("id", existing.id);

    if (error) {
      return { ok: false, error: error.message };
    }
  } else {
    const { error } = await supabase.from("profit_requests").insert({
      user_id: user.id,
      daily_profit_id: daily.id,
      request_type: input.requestType,
      amount_cad: amount,
      status: "pending",
    });

    if (error) {
      return { ok: false, error: error.message };
    }
  }

  await writeAudit(
    supabase,
    input.requestType === "withdraw"
      ? "Withdraw requested"
      : "Reinvest requested",
    `$${amount} of today's profit`,
    user.id
  );

  revalidateProfitPaths();
  return { ok: true };
}

export async function reviewProfitRequest(input: {
  id: string;
  status: Extract<ProfitRequestStatus, "approved" | "declined">;
  declineReason?: string;
}): Promise<ActionResult> {
  if (input.status !== "approved" && input.status !== "declined") {
    return { ok: false, error: "Invalid status" };
  }

  if (input.status === "declined" && !input.declineReason?.trim()) {
    return { ok: false, error: "Please enter a decline reason" };
  }

  const gate = await requireAdmin();
  if (!gate.ok || !gate.user) {
    return { ok: false, error: gate.error };
  }

  const { data: request } = await gate.supabase
    .from("profit_requests")
    .select("id, user_id, amount_cad, request_type, status")
    .eq("id", input.id)
    .maybeSingle();

  if (!request) {
    return { ok: false, error: "Request not found" };
  }
  if (request.status !== "pending") {
    return { ok: false, error: "Request already reviewed" };
  }

  const now = new Date().toISOString();
  const amount = Number(request.amount_cad);

  if (input.status === "approved" && request.request_type === "reinvest") {
    const endsAt = new Date();
    endsAt.setMonth(endsAt.getMonth() + PLAN_TENURE_MONTHS);

    const { error: creditError } = await gate.supabase
      .from("payment_submissions")
      .insert({
        user_id: request.user_id,
        amount_cad: amount,
        receipt_path: "admin://reinvest",
        status: "active",
        source: "admin_adjustment",
        plan_id: "1y",
        plan_multiplier: 2,
        plan_months: 12,
        reviewed_at: now,
        reviewed_by: gate.user.id,
        starts_at: now,
        ends_at: endsAt.toISOString(),
      });

    if (creditError) {
      return { ok: false, error: creditError.message };
    }
  }

  const { error } = await gate.supabase
    .from("profit_requests")
    .update(
      input.status === "approved"
        ? {
            status: "approved" as const,
            decline_reason: null,
            reviewed_at: now,
            reviewed_by: gate.user.id,
          }
        : {
            status: "declined" as const,
            decline_reason: input.declineReason!.trim(),
            reviewed_at: now,
            reviewed_by: gate.user.id,
          }
    )
    .eq("id", input.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  await writeAudit(
    gate.supabase,
    input.status === "approved"
      ? request.request_type === "withdraw"
        ? "Withdraw approved"
        : "Reinvest approved"
      : "Profit request declined",
    input.status === "approved"
      ? `$${amount} ${request.request_type}`
      : `Declined $${amount}: ${input.declineReason!.trim()}`,
    gate.user.id
  );

  revalidateProfitPaths();
  revalidatePath("/admin/approvals");
  return { ok: true };
}
