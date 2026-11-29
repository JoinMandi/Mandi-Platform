import type { Metadata } from "next";
import PrivacyNotice from "@/components/site/PrivacyNotice";

export const metadata: Metadata = {
  title: "Privacy notice | Mandi",
  description:
    "How JoinMandi handles your personal and health information, in line with POPIA.",
};

/** /privacy on joinmandi.com (the middleware rewrites it here). */
export default function PublicPrivacyPage() {
  return <PrivacyNotice site="public" />;
}
