import { idSchema } from "@/contracts/common";
import type { Granularity } from "@/lib/scoring";
import { addDays } from "@/lib/scoring";
import { Workspace } from "@/components/workspace/Workspace";
import type { DetailData } from "@/components/workspace/types";
import { tourLanguageFor } from "@/lib/tour/copy";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { localDateInZone } from "@/lib/time";
import { listEntries } from "@/lib/services/entries";
import { getFieldDetail, listFields } from "@/lib/services/fields";
import { getTrend } from "@/lib/services/history";
import { listNotes } from "@/lib/services/notes";
import { getChatState } from "@/lib/services/chat";
import { getProfile, getSettings } from "@/lib/services/profile";
import { getRadar } from "@/lib/services/radar";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ parent?: string; field?: string; granularity?: string; conversation?: string; tour?: string }>;

/** How far back the trend chart reaches for each granularity (all within the API's 366-day limit). */
const RANGE_DAYS: Record<Granularity, number> = { day: 90, week: 182, month: 365 };

const asGranularity = (value: string | undefined): Granularity => (value === "week" || value === "month" ? value : "day");
const asId = (value: string | undefined) => (value && idSchema.safeParse(value).success ? value : null);

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUserOrRedirect();
  const params = await searchParams;

  const page = await listFields(user.id, { page: 1, limit: 100, includeArchived: false });
  const fields = page.items;
  const known = new Set(fields.map((f) => f.id));
  // Unknown or foreign ids in the URL are ignored rather than shown as errors.
  const requestedParent = asId(params.parent);
  const requestedField = asId(params.field);
  const parentId = requestedParent && known.has(requestedParent) ? requestedParent : null;
  const selectedId = requestedField && known.has(requestedField) ? requestedField : null;
  const granularity = asGranularity(params.granularity);
  // Conversation history usability: an explicit ?conversation=… pins that conversation; unknown or
  // foreign ids fall back to the latest conversation (same policy as the field params).
  const requestedConversation = asId(params.conversation);

  const profile = await getProfile(user.id, user.name);
  const settings = await getSettings(user.id);
  const today = localDateInZone(new Date(), profile.timezone);
  const radar = await getRadar(user.id, { parentId: parentId ?? undefined, date: today });

  const chat = await getChatState(user.id, requestedConversation);
  // The tour is offered once, in the language the user already chose for the assistant. Arriving through an
  // explicit conversation link is a returning-user intent, so the tour stays out of the way there.
  // `?tour=1` is the deliberate replay from Settings: it always opens, even after the tour was completed,
  // because those steps point at controls that only exist on this page.
  const replayRequested = params.tour === "1";
  const tourPending = replayRequested || (settings.tourCompletedAt === null && !requestedConversation);
  const tourLanguage = tourLanguageFor(profile.preferredLanguage);

  let detail: DetailData | null = null;
  if (selectedId) {
    const range = { from: addDays(today, -(RANGE_DAYS[granularity] - 1)), to: today };
    const hasChildren = fields.some((f) => f.parentId === selectedId);
    const [field, trend, entries, notes, breakdown] = await Promise.all([
      getFieldDetail(user.id, selectedId, ["settingsHistory"]),
      getTrend(user.id, selectedId, { ...range, granularity }),
      listEntries(user.id, selectedId, { page: 1, limit: 20 }),
      listNotes(user.id, selectedId, { page: 1, limit: 50 }),
      hasChildren ? getRadar(user.id, { parentId: selectedId, date: today }) : Promise.resolve(null),
    ]);
    detail = { field, granularity, range, trend, entries: entries.items, entriesTotal: entries.total, notes: notes.items, breakdown };
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("home.title")}</h1>
      <p className="mb-4 text-fg-muted">{t("home.welcome", { email: user.email })}</p>
      <Workspace fields={fields} radar={radar} parentId={parentId} selectedId={selectedId} granularity={granularity} today={today} detail={detail} chat={chat} reducedMotion={settings.reducedMotion} tickStyle={settings.taskTickStyle} heartColor={settings.taskHeartColor} tourLanguage={tourLanguage} tourPending={tourPending} />
    </>
  );
}
