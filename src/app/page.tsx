import { Workspace } from "@/components/workspace/Workspace";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await requireUserOrRedirect();
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("home.title")}</h1>
      <p className="mb-4 text-fg-muted">{t("home.welcome", { email: user.email })}</p>
      <Workspace />
    </>
  );
}
