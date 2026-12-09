"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { reviewProfitRequest } from "@/actions/payments";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatAdminCad, formatAdminDate } from "@/lib/format-money";
import { cn } from "@/lib/utils";
import type { ProfitRequestStatus, ProfitRequestType } from "@/types/database";

export type WithdrawalRequestRow = {
  id: string;
  userName: string;
  userEmail: string;
  requestType: ProfitRequestType;
  amountCad: number;
  status: ProfitRequestStatus;
  declineReason: string | null;
  createdAt: string;
  profitDate: string;
};

const filters: Array<ProfitRequestStatus | "all"> = [
  "all",
  "pending",
  "approved",
  "declined",
];

function TypePill({ type }: { type: ProfitRequestType }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize",
        type === "withdraw"
          ? "bg-amber-100 text-amber-900"
          : "bg-moss-100 text-brand-800"
      )}
    >
      {type}
    </span>
  );
}

function StatusPill({ status }: { status: ProfitRequestStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize",
        status === "pending" && "bg-amber-100 text-amber-900",
        status === "approved" && "bg-emerald-100 text-emerald-900",
        status === "declined" && "bg-red-100 text-red-800"
      )}
    >
      {status}
    </span>
  );
}

export function WithdrawalsPanel({
  initialItems,
}: {
  initialItems: WithdrawalRequestRow[];
}) {
  const [items, setItems] = useState(initialItems);
  const [statusFilter, setStatusFilter] = useState<ProfitRequestStatus | "all">(
    "pending"
  );
  const [selected, setSelected] = useState<WithdrawalRequestRow | null>(null);
  const [declineMode, setDeclineMode] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return items;
    return items.filter((i) => i.status === statusFilter);
  }, [items, statusFilter]);

  const closeDialog = () => {
    setSelected(null);
    setDeclineMode(false);
    setDeclineReason("");
  };

  const approve = async () => {
    if (!selected) return;
    setBusy(true);
    const result = await reviewProfitRequest({
      id: selected.id,
      status: "approved",
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.id === selected.id
          ? { ...i, status: "approved", declineReason: null }
          : i
      )
    );
    toast.success(
      selected.requestType === "withdraw"
        ? "Withdrawal approved"
        : "Reinvest approved — added to Assets"
    );
    closeDialog();
  };

  const decline = async () => {
    if (!selected) return;
    const reason = declineReason.trim();
    if (!reason) {
      toast.error("Please enter a decline reason");
      return;
    }
    setBusy(true);
    const result = await reviewProfitRequest({
      id: selected.id,
      status: "declined",
      declineReason: reason,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.id === selected.id
          ? { ...i, status: "declined", declineReason: reason }
          : i
      )
    );
    toast.success("Request declined");
    closeDialog();
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold tracking-[0.18em] text-brand-500 uppercase">
          Review
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight text-brand-900 sm:text-3xl">
          Withdrawals
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Approve or decline partner withdraw and reinvest requests for
          today&apos;s profit. Payouts are manual after withdraw approval.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setStatusFilter(f)}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors",
              statusFilter === f
                ? "bg-brand-700 text-white shadow-sm"
                : "bg-moss-100 text-brand-700 ring-1 ring-brand-300/30 hover:bg-moss-200"
            )}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="surface-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Profit date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Submitted</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-neutral-600"
                >
                  No requests in this filter.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="font-medium text-brand-900">
                      {item.userName}
                    </div>
                    <div className="text-xs text-neutral-600">
                      {item.userEmail}
                    </div>
                  </TableCell>
                  <TableCell>
                    <TypePill type={item.requestType} />
                  </TableCell>
                  <TableCell>{formatAdminCad(item.amountCad)}</TableCell>
                  <TableCell className="text-neutral-600">
                    {item.profitDate}
                  </TableCell>
                  <TableCell>
                    <StatusPill status={item.status} />
                  </TableCell>
                  <TableCell className="text-neutral-600">
                    {formatAdminDate(item.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelected(item);
                        setDeclineMode(false);
                        setDeclineReason(item.declineReason ?? "");
                      }}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton>
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle className="capitalize">
                  {selected.requestType} request
                </DialogTitle>
                <DialogDescription>
                  {selected.userName} · {selected.userEmail}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-neutral-600">
                  <span>
                    Amount:{" "}
                    <strong className="text-brand-900">
                      {formatAdminCad(selected.amountCad)}
                    </strong>
                  </span>
                  <TypePill type={selected.requestType} />
                  <StatusPill status={selected.status} />
                </div>
                <p className="text-neutral-600">
                  Profit date:{" "}
                  <strong className="text-brand-900">
                    {selected.profitDate}
                  </strong>
                </p>
                {selected.requestType === "withdraw" ? (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
                    Approve after you have sent the withdrawal payout manually.
                  </p>
                ) : (
                  <p className="rounded-lg bg-moss-100 px-3 py-2 text-brand-900">
                    Approving will add this amount to the partner&apos;s Assets.
                  </p>
                )}

                {selected.status === "declined" && selected.declineReason ? (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
                    <strong>Decline reason:</strong> {selected.declineReason}
                  </p>
                ) : null}

                {declineMode ? (
                  <div className="space-y-2">
                    <label
                      htmlFor="profit-decline-reason"
                      className="text-sm font-medium text-brand-900"
                    >
                      Decline reason
                    </label>
                    <textarea
                      id="profit-decline-reason"
                      rows={3}
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      placeholder="Explain why this request is declined…"
                      className="flex w-full rounded-xl border border-brand-300/35 bg-white/80 px-3 py-2 text-sm outline-none focus-visible:border-brand-500 focus-visible:ring-3 focus-visible:ring-brand-500/25"
                    />
                  </div>
                ) : null}
              </div>

              {selected.status === "pending" ? (
                <DialogFooter className="gap-2 sm:justify-between">
                  {declineMode ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDeclineMode(false)}
                        disabled={busy}
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        onClick={() => void decline()}
                        disabled={busy}
                      >
                        Confirm decline
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDeclineMode(true)}
                        disabled={busy}
                      >
                        Decline
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void approve()}
                        disabled={busy}
                      >
                        Approve
                      </Button>
                    </>
                  )}
                </DialogFooter>
              ) : (
                <DialogFooter showCloseButton />
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
