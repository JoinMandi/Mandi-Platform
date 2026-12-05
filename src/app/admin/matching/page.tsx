import MatchingBoard from "@/components/admin/MatchingBoard";
import RecordAppointment from "@/components/admin/RecordAppointment";
import { fetchMatching } from "@/server/actions/matching";

export const dynamic = "force-dynamic";

/** TP66: Hermi, daily. Target: 95% matched within 48 hours of paying. */
export default async function MatchingPage() {
  const screen = await fetchMatching();
  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-6 p-4 md:p-10">
      <MatchingBoard screen={screen} />
      <RecordAppointment matched={screen.matched} />
    </div>
  );
}
