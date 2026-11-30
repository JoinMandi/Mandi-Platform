import { redirect } from "next/navigation";
import { WhatMattersScreen } from "@/components/join/JoiningScreens";
import { getSessionUser } from "@/server/auth";
import { findVisitorByUser } from "@/server/data/visitors";
import { withService } from "@/server/db/withUser";

export const dynamic = "force-dynamic";

/** TP34, step 2 of 3: what matters most to her right now (paid_reason). */
export default async function WhatMattersPage() {
  const user = await getSessionUser();
  if (!user) redirect("/auth/login?next=/join/what-matters");
  const visitor = await withService((db) => findVisitorByUser(db, user.id));
  return <WhatMattersScreen chosen={visitor?.paid_reason ?? null} />;
}
