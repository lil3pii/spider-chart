import { PlaceholderPanel } from "@/components/ui/PlaceholderPanel";
import { t } from "@/lib/i18n/t";

export default function Page() {
  return (
    <div className="max-w-xl">
      <PlaceholderPanel title={t("settings.title")} body={t("settings.body")} phase={5} />
    </div>
  );
}
