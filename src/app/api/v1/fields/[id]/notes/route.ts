import { createNoteRequestSchema, paginationQuerySchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody, parseQuery } from "@/lib/http/handler";
import { ok } from "@/lib/http/respond";
import { createNote, listNotes } from "@/lib/services/notes";

export const dynamic = "force-dynamic";

type Params = { id: string };

export const GET = authed<Params>(async ({ userId, traceId, request, params }) => {
  const query = parseQuery(request, paginationQuerySchema);
  return ok(await listNotes(userId, parseIdParam(params.id), query), { traceId });
});

export const POST = authed<Params>(async ({ userId, traceId, request, params }) => {
  const input = await parseJsonBody(request, createNoteRequestSchema);
  return ok(await createNote(userId, parseIdParam(params.id), input), { traceId, status: 201, message: "Note created" });
});
