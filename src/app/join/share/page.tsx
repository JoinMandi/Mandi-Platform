import { redirect } from "next/navigation";
import { ShareScreen } from "@/components/join/JoiningScreens";
import { getSessionUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/** TP30: share her summary with her Mandi doctor (C3), on the doctor path before matching. */
export default async function SharePage() {
  if (!(await getSessionUser())) redirect("/auth/login?next=/join/share");
  return <ShareScreen />;
}
