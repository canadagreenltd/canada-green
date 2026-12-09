"use client";

import { useState } from "react";
import { toast } from "sonner";
import { adminUpdatePortalHeadline } from "@/actions/admin-users";
import { Button } from "@/components/ui/button";

export function HeadlinePanel({
  initialMessage,
  initialPublished,
}: {
  initialMessage: string;
  initialPublished: boolean;
}) {
  const [message, setMessage] = useState(initialMessage);
  const [isPublished, setIsPublished] = useState(initialPublished);
  const [saving, setSaving] = useState(false);

  const save = async (publish: boolean) => {
    setSaving(true);
    const result = await adminUpdatePortalHeadline({
      message,
      isPublished: publish,
    });
    setSaving(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    setIsPublished(publish);
    toast.success(publish ? "Headline published" : "Headline saved as draft");
  };

  return (
    <div className="surface-card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="font-heading text-lg font-semibold text-brand-900">
          Investor portal headline
        </h2>
        <p className="mt-1 text-sm text-neutral-600">
          When published, this message appears at the top of the user
          dashboard.
        </p>
      </div>

      <div>
        <label
          htmlFor="headline-message"
          className="text-xs font-medium text-neutral-600"
        >
          Headline text
        </label>
        <textarea
          id="headline-message"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="e.g. New investment window opens this week — submit payments on Billing."
          className="mt-1 flex min-h-[96px] w-full rounded-xl border border-brand-300/35 bg-white/80 px-3.5 py-2.5 text-sm shadow-sm outline-none focus-visible:border-brand-500 focus-visible:ring-3 focus-visible:ring-brand-500/25"
        />
      </div>

      <p className="text-xs text-neutral-600">
        Status:{" "}
        <strong className="text-brand-900">
          {isPublished ? "Published" : "Draft / unpublished"}
        </strong>
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={saving}
          onClick={() => void save(true)}
        >
          {saving ? "Saving…" : "Publish"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => void save(false)}
        >
          Save unpublished
        </Button>
      </div>
    </div>
  );
}
