import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { t } from "@/lib/i18n/t";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <div className="max-w-md">
      <h1 className="mb-4 text-2xl font-semibold">{t("auth.reset.title")}</h1>
      <ResetPasswordForm token={token ?? null} />
    </div>
  );
}
