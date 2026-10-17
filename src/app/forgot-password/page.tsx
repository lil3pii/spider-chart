import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { t } from "@/lib/i18n/t";

export default function ForgotPasswordPage() {
  return (
    <div className="max-w-md">
      <h1 className="mb-2 text-2xl font-semibold">{t("auth.forgot.title")}</h1>
      <p className="mb-4 text-fg-muted">{t("auth.forgot.body")}</p>
      <ForgotPasswordForm />
    </div>
  );
}
