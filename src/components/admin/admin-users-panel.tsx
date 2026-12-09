"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  adminAddInvestment,
  adminCreateUser,
  adminDeductInvestment,
  adminSetUserPassword,
} from "@/actions/admin-users";
import { setDailyProfit } from "@/actions/payments";
import { UserStatusPill } from "@/components/admin/status-pill";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { UserStatus } from "@/lib/dashboard-types";
import { formatAdminCad, formatAdminDate } from "@/lib/format-money";
import type { ProfitRequestStatus } from "@/types/database";

export type AdminUserRow = {
  id: string;
  fullName: string;
  email: string;
  role: "user" | "admin";
  status: UserStatus;
  activeInvestment: number;
  password: string | null;
  createdAt: string;
  todaysProfit: number | null;
  todaysProfitDate: string;
  profitRequestStatus: ProfitRequestStatus | null;
};

function generatePassword(length = 12) {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => alphabet[n % alphabet.length]).join("");
}

export function AdminUsersPanel({
  initialUsers,
}: {
  initialUsers: AdminUserRow[];
}) {
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState(() => generatePassword());
  const [createInvestment, setCreateInvestment] = useState("");
  const [creating, setCreating] = useState(false);

  const [selected, setSelected] = useState<AdminUserRow | null>(null);
  const [passwordDraft, setPasswordDraft] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [dailyProfitAmount, setDailyProfitAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, query]);

  const openManage = (user: AdminUserRow) => {
    setSelected(user);
    setPasswordDraft(generatePassword());
    setAdjustAmount("");
    setDailyProfitAmount(
      user.todaysProfit != null ? String(user.todaysProfit) : ""
    );
    setRevealedPassword(null);
  };

  const closeManage = () => {
    setSelected(null);
    setPasswordDraft("");
    setAdjustAmount("");
    setDailyProfitAmount("");
    setRevealedPassword(null);
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy");
    }
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const initialRaw = createInvestment.trim();
    const initialInvestmentCad = initialRaw
      ? Number(initialRaw)
      : undefined;

    const result = await adminCreateUser({
      email: createEmail,
      fullName: createName,
      password: createPassword,
      initialInvestmentCad,
    });
    setCreating(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setRevealedPassword(result.password);
    if (result.warning) {
      toast.warning(result.warning);
    } else {
      toast.success("User created");
    }

    const funded =
      !result.warning &&
      !!initialInvestmentCad &&
      initialInvestmentCad >= 1;

    if (result.userId) {
      setUsers((prev) => {
        const dateHint = prev[0]?.todaysProfitDate ?? "";
        return [
          {
            id: result.userId!,
            fullName: createName.trim(),
            email: createEmail.trim().toLowerCase(),
            role: "user",
            status: funded ? "active" : "inactive",
            activeInvestment: funded ? initialInvestmentCad! : 0,
            password: result.password,
            createdAt: new Date().toISOString(),
            todaysProfit: null,
            todaysProfitDate: dateHint,
            profitRequestStatus: null,
          },
          ...prev,
        ];
      });
    }

    setCreateOpen(false);
    setCreateName("");
    setCreateEmail("");
    setCreatePassword(generatePassword());
    setCreateInvestment("");
  };

  const submitPassword = async () => {
    if (!selected) return;
    setBusy(true);
    const result = await adminSetUserPassword({
      userId: selected.id,
      password: passwordDraft,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRevealedPassword(result.password);
    setUsers((prev) =>
      prev.map((u) =>
        u.id === selected.id ? { ...u, password: result.password } : u
      )
    );
    setSelected((prev) =>
      prev ? { ...prev, password: result.password } : prev
    );
    toast.success("Password updated");
  };

  const submitAdjust = async (direction: "add" | "deduct") => {
    if (!selected) return;
    const amount = Number(adjustAmount);
    if (!Number.isInteger(amount) || amount < 1) {
      toast.error("Enter a whole number ≥ 1");
      return;
    }

    setBusy(true);
    const result =
      direction === "add"
        ? await adminAddInvestment({ userId: selected.id, amountCad: amount })
        : await adminDeductInvestment({
            userId: selected.id,
            amountCad: amount,
          });
    setBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== selected.id) return u;
        const next =
          direction === "add"
            ? u.activeInvestment + amount
            : Math.max(0, u.activeInvestment - amount);
        return {
          ...u,
          activeInvestment: next,
          status: next > 0 ? "active" : u.status === "pending" ? "pending" : "inactive",
        };
      })
    );
    setSelected((prev) =>
      prev
        ? {
            ...prev,
            activeInvestment:
              direction === "add"
                ? prev.activeInvestment + amount
                : Math.max(0, prev.activeInvestment - amount),
          }
        : prev
    );
    setAdjustAmount("");
    toast.success(
      direction === "add"
        ? `Added $${amount} active investment`
        : `Deducted $${amount} from active investment`
    );
  };

  const submitDailyProfit = async () => {
    if (!selected || selected.role === "admin") return;
    const amount = Number(dailyProfitAmount);
    if (!Number.isInteger(amount) || amount < 0) {
      toast.error("Enter a whole number ≥ 0");
      return;
    }
    if (
      selected.profitRequestStatus &&
      selected.profitRequestStatus !== "declined"
    ) {
      toast.error("Cannot change today's profit after a claim request");
      return;
    }

    setBusy(true);
    const result = await setDailyProfit({
      userId: selected.id,
      amountCad: amount,
      profitDate: selected.todaysProfitDate || undefined,
    });
    setBusy(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setUsers((prev) =>
      prev.map((u) =>
        u.id === selected.id ? { ...u, todaysProfit: amount } : u
      )
    );
    setSelected((prev) =>
      prev ? { ...prev, todaysProfit: amount } : prev
    );
    toast.success(`Today's profit set to $${amount}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full max-w-sm">
          <label htmlFor="user-search" className="text-xs font-medium text-neutral-600">
            Search
          </label>
          <Input
            id="user-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or email"
            className="mt-1"
          />
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          Add user
        </Button>
      </div>

      {revealedPassword ? (
        <div className="rounded-xl border border-brand-300/30 bg-moss-100/60 px-4 py-3 text-sm">
          <p className="font-semibold text-brand-900">
            Password ready — copy if needed
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded-lg border border-brand-300/30 bg-white px-3 py-2 font-mono text-xs font-semibold text-brand-900 sm:text-sm">
              {revealedPassword}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void copyText(revealedPassword, "Password")}
            >
              Copy
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setRevealedPassword(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      <div className="surface-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Password</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Active investment</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-neutral-600"
                >
                  No users found.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium text-brand-900">
                    {user.fullName || "—"}
                  </TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    {user.password ? (
                      <div className="flex max-w-[220px] items-center gap-1.5">
                        <code className="truncate font-mono text-xs font-semibold text-brand-900">
                          {user.password}
                        </code>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 shrink-0 px-2 text-xs"
                          onClick={() =>
                            void copyText(user.password!, "Password")
                          }
                        >
                          Copy
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-500">
                        Unknown until next login
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {user.role === "admin" ? (
                      <span className="text-xs font-semibold uppercase tracking-wide text-brand-500">
                        Admin
                      </span>
                    ) : (
                      <UserStatusPill status={user.status} />
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {user.role === "admin"
                      ? "—"
                      : formatAdminCad(user.activeInvestment)}
                  </TableCell>
                  <TableCell className="text-neutral-600">
                    {formatAdminDate(user.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    {user.role === "admin" ? (
                      <span className="text-xs text-neutral-500">—</span>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openManage(user)}
                      >
                        Manage
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              Creates a login account. Optional funding becomes active
              investment immediately (no referral commissions).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreate} className="space-y-4">
            <div>
              <label htmlFor="create-name" className="text-xs font-medium text-neutral-600">
                Full name
              </label>
              <Input
                id="create-name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                required
                className="mt-1"
              />
            </div>
            <div>
              <label htmlFor="create-email" className="text-xs font-medium text-neutral-600">
                Email
              </label>
              <Input
                id="create-email"
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                required
                className="mt-1"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="create-password" className="text-xs font-medium text-neutral-600">
                  Password
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setCreatePassword(generatePassword())}
                >
                  Regenerate
                </Button>
              </div>
              <Input
                id="create-password"
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                required
                minLength={8}
                className="mt-1 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="create-investment" className="text-xs font-medium text-neutral-600">
                Initial investment (optional)
              </label>
              <Input
                id="create-investment"
                inputMode="numeric"
                placeholder="e.g. 100"
                value={createInvestment}
                onChange={(e) =>
                  setCreateInvestment(e.target.value.replace(/[^\d]/g, ""))
                }
                className="mt-1"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Creating…" : "Create user"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selected} onOpenChange={(open) => !open && closeManage()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manage user</DialogTitle>
            <DialogDescription>
              {selected?.fullName} · {selected?.email}
            </DialogDescription>
          </DialogHeader>

          {selected ? (
            <div className="space-y-5">
              <p className="text-sm text-neutral-600">
                Active investment:{" "}
                <strong className="text-brand-900">
                  {formatAdminCad(selected.activeInvestment)}
                </strong>
              </p>

              <div className="space-y-2 border-t border-brand-300/20 pt-4">
                <p className="text-sm font-semibold text-brand-900">
                  Password
                </p>
                <p className="text-xs text-neutral-600">
                  Current:{" "}
                  <code className="font-mono font-semibold text-brand-900">
                    {selected.password ?? "Unknown until next login"}
                  </code>
                </p>
                <p className="text-xs text-neutral-600">
                  Set a new password below to update Auth and the admin record.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={passwordDraft}
                    onChange={(e) => setPasswordDraft(e.target.value)}
                    minLength={8}
                    className="min-w-0 flex-1 font-mono text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPasswordDraft(generatePassword())}
                  >
                    Generate
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || passwordDraft.length < 8}
                  onClick={() => void submitPassword()}
                >
                  Save password
                </Button>
              </div>

              <div className="space-y-2 border-t border-brand-300/20 pt-4">
                <p className="text-sm font-semibold text-brand-900">
                  Adjust active investment
                </p>
                <Input
                  inputMode="numeric"
                  placeholder="Amount"
                  value={adjustAmount}
                  onChange={(e) =>
                    setAdjustAmount(e.target.value.replace(/[^\d]/g, ""))
                  }
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void submitAdjust("add")}
                  >
                    Add
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void submitAdjust("deduct")}
                  >
                    Deduct
                  </Button>
                </div>
              </div>

              {selected.role !== "admin" ? (
                <div className="space-y-2 border-t border-brand-300/20 pt-4">
                  <p className="text-sm font-semibold text-brand-900">
                    Today&apos;s profit
                  </p>
                  <p className="text-xs text-neutral-600">
                    Date: {selected.todaysProfitDate || "today"}
                    {selected.todaysProfit != null
                      ? ` · current $${selected.todaysProfit}`
                      : " · not set"}
                    {selected.profitRequestStatus
                      ? ` · request: ${selected.profitRequestStatus}`
                      : ""}
                  </p>
                  <Input
                    inputMode="numeric"
                    placeholder="e.g. 5"
                    value={dailyProfitAmount}
                    onChange={(e) =>
                      setDailyProfitAmount(e.target.value.replace(/[^\d]/g, ""))
                    }
                    disabled={
                      !!selected.profitRequestStatus &&
                      selected.profitRequestStatus !== "declined"
                    }
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={
                      busy ||
                      (!!selected.profitRequestStatus &&
                        selected.profitRequestStatus !== "declined")
                    }
                    onClick={() => void submitDailyProfit()}
                  >
                    Save today&apos;s profit
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeManage}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
