import { HeadlinePanel } from "@/components/admin/headline-panel";
import { createClient } from "@/lib/supabase/server";

export default async function AdminHeadlinePage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("portal_announcements")
    .select("message, is_published")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold tracking-[0.18em] text-brand-500 uppercase">
          Control panel
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight text-brand-900 sm:text-3xl">
          Headline
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Publish a site-wide notice for the investor portal.
        </p>
      </div>

      <HeadlinePanel
        initialMessage={data?.message ?? ""}
        initialPublished={data?.is_published ?? false}
      />
    </div>
  );
}
