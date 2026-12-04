import { notFound } from "next/navigation";
import { getSessionUser } from "@/server/auth";

/** Superadmin only, and not in the admin menu. Other admins get a 404. */
export default async function SuperadminOnlyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (user?.role !== "superadmin") notFound();
  return <>{children}</>;
}
