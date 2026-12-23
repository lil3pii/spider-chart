import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { TourSettings } from "@/components/settings/TourSettings";
import { ProviderSettings } from "@/components/providers/ProviderSettings";
import { supportedProviders } from "@/lib/ai/adapters/registry";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { getSettings } from "@/lib/services/profile";
import { t } from "@/lib/i18n/t";
import { listConnections } from "@/lib/services/connections";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUserOrRedirect();
  const [connections, settings] = await Promise.all([listConnections(user.id, { page: 1, limit: 100 }), getSettings(user.id)]);
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">{t("providers.title")}</h1>
      <AppearanceSettings settings={settings} />
      <ProviderSettings connections={connections.items} providers={supportedProviders()} />
      <TourSettings />
    </div>
  );
}
