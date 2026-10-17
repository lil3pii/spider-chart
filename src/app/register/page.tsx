import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getSessionUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

export default async function RegisterPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <div className="max-w-md">
      <h1 className="mb-4 text-2xl font-semibold">{t("register.title")}</h1>
      <RegisterForm />
    </div>
  );
}
