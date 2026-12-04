import DataRequestsBoard from "@/components/admin/DataRequestsBoard";
import { fetchDataRequests } from "@/server/actions/data-requests";

export const dynamic = "force-dynamic";

/** POPIA requests (TP72): open and closed, and "Mark answered". Admin only. */
export default async function DataRequestsPage() {
  const requests = await fetchDataRequests();
  return (
    <div className="px-6 sm:px-10 py-10 max-w-6xl mx-auto">
      <DataRequestsBoard requests={requests} />
    </div>
  );
}
