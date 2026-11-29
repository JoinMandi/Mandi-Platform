import type { Metadata } from "next";
import PrivacyNotice from "@/components/site/PrivacyNotice";

export const metadata: Metadata = {
  title: "Privacy notice | Mandi",
  description:
    "How JoinMandi handles your personal and health information, in line with POPIA.",
};

/** /privacy on the app (staging). joinmandi.com serves src/app/site/privacy. */
export default function PrivacyPage() {
  return <PrivacyNotice site="app" />;
}
