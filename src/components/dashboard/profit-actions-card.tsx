"use client";

import { useState } from "react";
import { toast } from "sonner";
import { submitProfitRequest } from "@/actions/payments";
import { Button } from "@/components/ui/button";
import { formatUserCad } from "@/lib/format-money";
import type { ProfitRequestStatus, ProfitRequestType } from "@/types/database";

export function ProfitActionsCard({
  todaysProfit,
  dailyProfitId,
  requestStatus,
  requestType,
}: {
  todaysProfit: number;
  dailyProfitId: string | null;
  requestStatus: ProfitRequestStatus | null;
  requestType: ProfitRequestType | null;
}) {
  const [busy, setBusy] = useState<"withdraw" | "reinvest" | null>(null);
  const [status, setStatus] = useState(requestStatus);
  const [type, setType] = useState(requestType);

  const canClaim =
    !!dailyProfitId &&
    todaysProfit > 0 &&
    (!status || status === "declined");

  const onRequest = async (nextType: ProfitRequestType) => {
    setBusy(nextType);
    const result = await submitProfitRequest({ requestType: nextType });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setStatus("pending");
    setType(nextType);
    toast.success(
      nextType === "withdraw"
        ? "Withdrawal requested"
        : "Reinvest requested"
    );
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-brand-300/20 bg-white/90 p-5 shadow-[0_8px_30px_rgba(20,50,31,0.05)] backdrop-blur-sm">
      <div className="relative space-y-3">
        <p className="text-xs font-semibold tracking-wide text-brand-500 uppercase sm:text-sm sm:normal-case sm:tracking-normal sm:font-medium">
          Withdrawals
        </p>
        <p className="font-heading text-2xl font-bold tracking-tight text-brand-900">
          {formatUserCad(todaysProfit)}
        </p>
        <p className="text-xs text-neutral-600">
          Available from today&apos;s profit
        </p>

        {status === "pending" ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-950">
            {type === "reinvest" ? "Reinvest" : "Withdraw"} request pending
            admin review.
          </p>
        ) : null}
        {status === "approved" ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            {type === "reinvest"
              ? "Reinvest approved — added to Assets."
              : "Withdrawal approved."}
          </p>
        ) : null}
        {status === "declined" ? (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">
            Previous request declined. You can submit again.
          </p>
        ) : null}

        {canClaim ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onClick={() => void onRequest("withdraw")}
            >
              {busy === "withdraw" ? "Sending…" : "Withdraw"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void onRequest("reinvest")}
            >
              {busy === "reinvest" ? "Sending…" : "Reinvest"}
            </Button>
          </div>
        ) : null}

        {!dailyProfitId || todaysProfit <= 0 ? (
          <p className="text-xs text-neutral-500">
            No today&apos;s profit available yet.
          </p>
        ) : null}
      </div>
    </div>
  );
}
