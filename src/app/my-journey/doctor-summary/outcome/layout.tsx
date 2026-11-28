import { redirect } from "next/navigation";
import { requireAdminAal2 } from "@/server/auth";

// The outcome form is for the doctor side. Until stage 7 builds the doctor
// role, only admins (with MFA) may open it; everyone else is sent home.
export default async function OutcomeLayout({ children }: { children: React.ReactNode }) {
  let allowed = false;
  try {
    await requireAdminAal2();
    allowed = true;
  } catch {
    allowed = false;
  }
  if (!allowed) redirect("/my-journey");
  return <>{children}</>;
}
