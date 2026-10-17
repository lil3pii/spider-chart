import { PlaceholderPanel } from "@/components/ui/PlaceholderPanel";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireUserOrRedirect();
  return (
    <div className="max-w-xl">
      <PlaceholderPanel title={t("settings.title")} body={t("settings.body")} phase={5} />
    </div>
  );
}
