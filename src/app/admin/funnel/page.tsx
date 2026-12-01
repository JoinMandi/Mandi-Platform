import { FunnelWindow, H1Window } from "@/components/admin/FunnelBoard";
import { fetchFunnel } from "@/server/actions/funnel";

export const dynamic = "force-dynamic";

/** TP70 (weekly funnel) and, under it, TP70b (H1, Gate 1). ?week=YYYY-MM-DD picks a Monday. */
export default async function FunnelPage({ searchParams }: { searchParams: { week?: string | string[] } }) {
  const week = typeof searchParams.week === "string" ? searchParams.week : null;
  const { funnel, h1 } = await fetchFunnel(week);
  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-[28px] p-4 md:p-10">
      <FunnelWindow funnel={funnel} />
      <H1Window h1={h1} />
    </div>
  );
}
