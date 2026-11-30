import { redirect } from "next/navigation";
import { FollowUpScreen } from "@/components/join/JoiningScreens";
import { getSessionUser } from "@/server/auth";

export const dynamic = "force-dynamic";

/** TP35, step 3 of 3: may we check in with her (C5)? */
export default async function FollowUpPage() {
  if (!(await getSessionUser())) redirect("/auth/login?next=/join/follow-up");
  return <FollowUpScreen />;
}
