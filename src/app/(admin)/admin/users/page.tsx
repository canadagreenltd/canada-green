import { AdminUsersPanel } from "@/components/admin/admin-users-panel";
import type { UserStatus } from "@/lib/dashboard-types";
import { toZonedYmd } from "@/lib/profit";
import { createClient } from "@/lib/supabase/server";
import type { PaymentStatus, ProfitRequestStatus } from "@/types/database";

function userStatusFromPayments(statuses: PaymentStatus[]): UserStatus {
  if (statuses.includes("active")) return "active";
  if (statuses.includes("pending")) return "pending";
  return "inactive";
}

export default async function AdminUsersPage() {
  const supabase = await createClient();
  const today = toZonedYmd(new Date());

  const [
    { data: profiles },
    { data: payments },
    { data: credentials },
    { data: dailyProfits },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, role, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_submissions")
      .select("user_id, amount_cad, status"),
    supabase.from("user_credentials").select("user_id, password_text"),
    supabase
      .from("daily_profits")
      .select("id, user_id, amount_cad")
      .eq("profit_date", today),
  ]);

  const dailyIds = (dailyProfits ?? []).map((d) => d.id);
  const { data: profitRequests } =
    dailyIds.length > 0
      ? await supabase
          .from("profit_requests")
          .select("daily_profit_id, status")
          .in("daily_profit_id", dailyIds)
      : { data: [] as Array<{ daily_profit_id: string; status: string }> };

  const requestByDailyId = new Map<string, ProfitRequestStatus>();
  for (const req of profitRequests ?? []) {
    requestByDailyId.set(
      req.daily_profit_id,
      req.status as ProfitRequestStatus
    );
  }

  const statusesByUser = new Map<string, PaymentStatus[]>();
  const investmentByUser = new Map<string, number>();
  const passwordByUser = new Map<string, string>();
  const profitByUser = new Map<
    string,
    { amount: number; requestStatus: ProfitRequestStatus | null }
  >();

  for (const p of payments ?? []) {
    const list = statusesByUser.get(p.user_id) ?? [];
    list.push(p.status);
    statusesByUser.set(p.user_id, list);

    if (p.status === "active") {
      investmentByUser.set(
        p.user_id,
        (investmentByUser.get(p.user_id) ?? 0) + Number(p.amount_cad)
      );
    }
  }

  for (const c of credentials ?? []) {
    passwordByUser.set(c.user_id, c.password_text);
  }

  for (const row of dailyProfits ?? []) {
    profitByUser.set(row.user_id, {
      amount: Number(row.amount_cad),
      requestStatus: requestByDailyId.get(row.id) ?? null,
    });
  }

  const users = (profiles ?? []).map((profile) => {
    const profit = profitByUser.get(profile.id);
    return {
      id: profile.id,
      fullName: profile.full_name || "—",
      email: profile.email,
      role: profile.role as "user" | "admin",
      status:
        profile.role === "admin"
          ? ("active" as UserStatus)
          : userStatusFromPayments(statusesByUser.get(profile.id) ?? []),
      activeInvestment: investmentByUser.get(profile.id) ?? 0,
      password: passwordByUser.get(profile.id) ?? null,
      createdAt: profile.created_at,
      todaysProfit: profit?.amount ?? null,
      todaysProfitDate: today,
      profitRequestStatus: profit?.requestStatus ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold tracking-[0.18em] text-brand-500 uppercase">
          Control panel
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight text-brand-900 sm:text-3xl">
          Users
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          View passwords, create partners, adjust Assets, and set today&apos;s
          profit. Passwords appear after signup/login or when you set them here.
        </p>
      </div>

      <AdminUsersPanel initialUsers={users} />
    </div>
  );
}
