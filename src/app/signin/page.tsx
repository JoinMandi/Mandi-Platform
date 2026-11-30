import { PasswordForm } from "@/components/signin/SigninForms";
import { safeNext } from "@/lib/domain/signin";

export default function SigninPage({
  searchParams,
}: {
  searchParams: { next?: string };
}) {
  return <PasswordForm next={safeNext(searchParams.next)} />;
}
