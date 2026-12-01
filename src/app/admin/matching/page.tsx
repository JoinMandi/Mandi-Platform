import MatchingBoard from "@/components/admin/MatchingBoard";
import { fetchMatching } from "@/server/actions/matching";

export const dynamic = "force-dynamic";

/** TP66. Hermi, daily; target 95% matched within 48 hours. */
export default async function MatchingPage() {
  const view = await fetchMatching();
  return (
    <div className="p-4 sm:p-6 md:p-10">
      <MatchingBoard view={view} />
    </div>
  );
}
