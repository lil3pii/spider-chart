import { ProfileForm } from "@/components/profile/ProfileForm";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { getProfile } from "@/lib/services/profile";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await requireUserOrRedirect();
  const profile = await getProfile(user.id, user.name);
  const timezones = Intl.supportedValuesOf("timeZone");
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{t("profile.title")}</h1>
      <ProfileForm initial={profile} timezones={timezones} />
    </>
  );
}
