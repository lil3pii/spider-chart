import { ProviderSettings } from "@/components/providers/ProviderSettings";
import { PlaceholderPanel } from "@/components/ui/PlaceholderPanel";
import { supportedProviders } from "@/lib/ai/adapters/registry";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { listConnections } from "@/lib/services/connections";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUserOrRedirect();
  const connections = await listConnections(user.id, { page: 1, limit: 100 });
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">{t("providers.title")}</h1>
      <ProviderSettings connections={connections.items} providers={supportedProviders()} />
      <div className="max-w-xl">
        <PlaceholderPanel title={t("settings.appearance")} body={t("settings.body")} phase={8} />
      </div>
    </div>
  );
}
