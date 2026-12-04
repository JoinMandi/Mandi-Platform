import { redirect } from "next/navigation";

/** v4: the admin lands on Matching. */
export default function AdminIndex() {
  redirect("/admin/matching");
}
