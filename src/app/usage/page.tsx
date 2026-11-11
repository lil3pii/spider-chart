import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { localDateInZone } from "@/lib/time";
import { getProfile } from "@/lib/services/profile";
import { getUsageSummary, listUsageRecords } from "@/lib/services/usage";
import { addDays } from "@/lib/scoring";
import type { UsageQuery } from "@/contracts/usage";
import { localDateSchema } from "@/contracts/common";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ from?: string; to?: string; provider?: string; modelId?: string; page?: string }>;

const PROVIDERS = ["openrouter", "openai", "anthropic", "gemini"] as const;

export default async function UsagePage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUserOrRedirect();
  const params = await searchParams;
  const profile = await getProfile(user.id, user.name);
  const today = localDateInZone(new Date(), profile.timezone);

  // Defaults mirror the dashboard intent: the last 30 days, UTC.
  const from = params.from && localDateSchema.safeParse(params.from).success ? params.from : addDays(today, -29);
  const to = params.to && localDateSchema.safeParse(params.to).success ? params.to : today;
  const provider = PROVIDERS.find((candidate) => candidate === params.provider);
  const modelId = params.modelId?.trim() ? params.modelId.trim().slice(0, 200) : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const query: UsageQuery = { from, to, ...(provider ? { provider } : {}), ...(modelId ? { modelId } : {}), page, limit: 20 };
  const [summary, records] = await Promise.all([getUsageSummary(user.id, query), listUsageRecords(user.id, query)]);

  const fmtCost = (value: number | null) => (value === null ? t("usage.unknown") : `${value.toFixed(4)} ${summary.currency ?? "USD"}`);
  const pageLink = (target: number) => {
    const params2 = new URLSearchParams();
    for (const [key, value] of Object.entries({ from, to, provider, modelId, page: String(target) })) {
      if (value) params2.set(key, value);
    }
    return `/usage?${params2.toString()}`;
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{t("usage.title")}</h1>
        <p className="max-w-2xl text-sm text-fg-muted">{t("usage.intro")}</p>
      </header>

      {/* Server-driven filters: a plain GET form keeps the state in the URL (decision D-38). */}
      <form method="get" action="/usage" className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 xl:grid-cols-5" aria-label={t("usage.filters")}>
        <label className="block text-sm font-medium">
          {t("usage.from")}
          <input type="date" name="from" defaultValue={from} className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-fg" />
        </label>
        <label className="block text-sm font-medium">
          {t("usage.to")}
          <input type="date" name="to" defaultValue={to} className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-fg" />
        </label>
        <label className="block text-sm font-medium">
          {t("usage.col.provider")}
          <select name="provider" defaultValue={provider ?? ""} className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-fg">
            <option value="">{t("usage.allProviders")}</option>
            {PROVIDERS.map((candidate) => (
              <option key={candidate} value={candidate}>{t(`provider.${candidate}` as const)}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          {t("usage.col.model")}
          <input type="text" name="modelId" defaultValue={modelId ?? ""} maxLength={200} placeholder="vendor/model" className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 py-2 text-fg placeholder:text-fg-muted" />
        </label>
        <button type="submit" className="mt-1 inline-flex min-h-11 items-center self-end rounded-md bg-primary px-4 font-medium text-on-primary hover:opacity-90">
          {t("usage.apply")}
        </button>
      </form>

      <section aria-labelledby="usage-summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <h2 id="usage-summary" className="sr-only">{t("usage.summary")}</h2>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-fg-muted">{t("usage.totalRequests")}</p>
          <p className="text-xl font-semibold">{summary.totalRequests}</p>
          <p className="text-sm text-fg-muted">{t("usage.successSplit", { ok: summary.successfulRequests, failed: summary.failedRequests })}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-fg-muted">{t("usage.tokens")}</p>
          <p className="text-xl font-semibold">{t("usage.tokenCounts", { input: summary.inputTokens ?? 0, output: summary.outputTokens ?? 0 })}</p>
          <p className="text-sm text-fg-muted">{t("usage.tokensNote")}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-fg-muted">{t("usage.actualCost")}</p>
          <p className="text-xl font-semibold">{fmtCost(summary.costActual)}</p>
          <p className="text-sm text-fg-muted">{t("usage.actualNote")}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-fg-muted">{t("usage.estimatedCost")}</p>
          <p className="text-xl font-semibold">{fmtCost(summary.costEstimated)}</p>
          <p className="text-sm text-fg-muted">{t("usage.estimatedNote")}</p>
        </div>
      </section>

      {summary.byProvider.length > 0 ? (
        <section aria-labelledby="usage-providers" className="overflow-x-auto rounded-lg border border-line bg-surface p-4">
          <h2 id="usage-providers" className="mb-2 font-semibold">{t("usage.byProvider")}</h2>
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="text-fg-muted">
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.provider")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.requests")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.tokensIn")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.tokensOut")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.actual")}</th>
                <th scope="col" className="py-1 text-start font-medium">{t("usage.col.estimated")}</th>
              </tr>
            </thead>
            <tbody>
              {summary.byProvider.map((row) => (
                <tr key={row.provider} className="border-t border-line">
                  <th scope="row" className="py-1 pe-3 text-start font-normal">{t(`provider.${row.provider}` as const)}</th>
                  <td className="py-1 pe-3">{row.requests}</td>
                  <td className="py-1 pe-3">{row.inputTokens ?? t("usage.unknown")}</td>
                  <td className="py-1 pe-3">{row.outputTokens ?? t("usage.unknown")}</td>
                  <td className="py-1 pe-3">{row.costActual === null ? t("usage.unknown") : `${row.costActual.toFixed(4)} ${row.currency ?? ""}`}</td>
                  <td className="py-1">{row.costEstimated === null ? t("usage.unknown") : `${row.costEstimated.toFixed(4)} ${row.currency ?? ""}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section aria-labelledby="usage-records" className="overflow-x-auto rounded-lg border border-line bg-surface p-4">
        <h2 id="usage-records" className="mb-2 font-semibold">{t("usage.records")}</h2>
        {records.items.length === 0 ? (
          <p className="py-6 text-center text-fg-muted">{t("usage.empty")}</p>
        ) : (
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="text-fg-muted">
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.date")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.provider")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.model")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.operation")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.status")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.tokensIn")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.tokensOut")}</th>
                <th scope="col" className="py-1 pe-3 text-start font-medium">{t("usage.col.duration")}</th>
                <th scope="col" className="py-1 text-start font-medium">{t("usage.col.cost")}</th>
              </tr>
            </thead>
            <tbody>
              {records.items.map((record) => (
                <tr key={record.id} className="border-t border-line">
                  <td className="whitespace-nowrap py-1 pe-3">{record.createdAt.replace("T", " ").slice(0, 19)} {t("usage.utcSuffix")}</td>
                  <td className="py-1 pe-3">{t(`provider.${record.provider}` as const)}</td>
                  <td className="max-w-56 truncate py-1 pe-3" title={record.modelId}>{record.modelId}</td>
                  <td className="py-1 pe-3">{record.operation}</td>
                  <td className="py-1 pe-3">{record.success ? t("usage.status.ok") : t("usage.status.failed", { class: record.errorClass ?? "error" })}</td>
                  <td className="py-1 pe-3">{record.inputTokens ?? t("usage.unknown")}</td>
                  <td className="py-1 pe-3">{record.outputTokens ?? t("usage.unknown")}</td>
                  <td className="py-1 pe-3">{t("usage.durationValue", { ms: record.durationMs })}</td>
                  <td className="py-1">
                    {record.cost === null ? t("usage.costUnknown") : `${record.cost.toFixed(4)} ${record.currency ?? ""}`}
                    <span className={`ms-1 text-xs ${record.costBasis === "actual" ? "text-fg-muted" : "text-warning"}`}>
                      {record.costBasis === "actual" ? t("usage.basis.actual") : record.costBasis === "estimated" ? t("usage.basis.estimated") : t("usage.basis.none")}
                    </span>
                    {record.priceSource ? <span className="block text-xs text-fg-muted">{t("usage.priceSource", { source: record.priceSource })}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-fg-muted">{t("usage.page", { page: records.page, total: records.totalPages })}</span>
          {records.totalPages > 1 ? (
            <span className="flex gap-2">
              {records.page > 1 ? <a className="text-primary underline" href={pageLink(records.page - 1)}>{t("usage.prev")}</a> : null}
              {records.page < records.totalPages ? <a className="text-primary underline" href={pageLink(records.page + 1)}>{t("usage.next")}</a> : null}
            </span>
          ) : null}
        </div>
      </section>

      <p className="max-w-2xl text-xs text-fg-muted">{t("usage.disclaimer")}</p>
    </div>
  );
}
