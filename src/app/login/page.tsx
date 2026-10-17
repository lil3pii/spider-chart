import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <div className="max-w-md">
      <h1 className="mb-4 text-2xl font-semibold">{t("login.title")}</h1>
      <LoginForm />
    </div>
  );
}
