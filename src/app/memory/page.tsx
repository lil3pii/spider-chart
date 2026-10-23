import { MemoryManager } from "@/components/memory/MemoryManager";
import { requireUserOrRedirect } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { listMemory } from "@/lib/services/memory";

export const dynamic = "force-dynamic";

export default async function MemoryPage() {
  const user = await requireUserOrRedirect();
  const page = await listMemory(user.id, { page: 1, limit: 100 });
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{t("memory.title")}</h1>
      <MemoryManager items={page.items} />
    </>
  );
}
