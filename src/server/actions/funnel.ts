"use server";

import type { FunnelScreen } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import { funnelScreen } from "@/server/funnel";

/** /admin/funnel (TP70, TP70b): the week's funnel and H1. Admin with MFA only. */
export async function fetchFunnel(week: string | null): Promise<FunnelScreen> {
  await requireAdminAal2();
  return funnelScreen(week);
}
