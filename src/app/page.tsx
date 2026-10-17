import { PlaceholderPanel } from "@/components/ui/PlaceholderPanel";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await requireUserOrRedirect();
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("home.title")}</h1>
      <p className="mb-4 text-fg-muted">{t("home.welcome", { email: user.email })}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_20rem] xl:grid-cols-[16rem_1fr_24rem]">
        <PlaceholderPanel
          className="md:col-span-2 xl:order-2 xl:col-span-1"
          title={t("home.chart.title")}
          body={t("home.chart.body")}
          phase={3}
        />
        <PlaceholderPanel className="xl:order-1" title={t("home.sidebar.title")} body={t("home.sidebar.body")} phase={3} />
        <PlaceholderPanel className="xl:order-3" title={t("home.chat.title")} body={t("home.chat.body")} phase={6} />
      </div>
    </>
  );
}
