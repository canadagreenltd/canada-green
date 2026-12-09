import {
  WithdrawalsPanel,
  type WithdrawalRequestRow,
} from "@/components/admin/withdrawals-panel";
import { createClient } from "@/lib/supabase/server";

export default async function AdminWithdrawalsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profit_requests")
    .select(
      "id, request_type, amount_cad, status, decline_reason, created_at, user:profiles!user_id ( full_name, email ), daily_profit:daily_profits!daily_profit_id ( profit_date )"
    )
    .order("created_at", { ascending: false });

  if (error) {
    console.error("withdrawals load:", error.message);
  }

  const initialItems: WithdrawalRequestRow[] = (data ?? []).map((row) => {
    const profile = Array.isArray(row.user) ? row.user[0] : row.user;
    const daily = Array.isArray(row.daily_profit)
      ? row.daily_profit[0]
      : row.daily_profit;
    return {
      id: row.id,
      userName: profile?.full_name || "Member",
      userEmail: profile?.email || "—",
      requestType: row.request_type,
      amountCad: Number(row.amount_cad),
      status: row.status,
      declineReason: row.decline_reason,
      createdAt: row.created_at,
      profitDate: daily?.profit_date || "—",
    };
  });

  return <WithdrawalsPanel initialItems={initialItems} />;
}
