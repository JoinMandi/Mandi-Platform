import { redirect } from "next/navigation";

/**
 * The old Reminders page is gone (Stage 8a; reminders come back in Stage 9).
 * Old links, such as the reminder-offer email's, land on Me.
 */
export default function RemindersPage() {
  redirect("/my-journey/me");
}
