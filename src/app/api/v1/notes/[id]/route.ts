import { updateNoteRequestSchema } from "@/contracts";
import { authed, parseIdParam, parseJsonBody } from "@/lib/http/handler";
import { noContent, ok } from "@/lib/http/respond";
import { deleteNote, updateNote } from "@/lib/services/notes";

export const dynamic = "force-dynamic";

type Params = { id: string };

export const PATCH = authed<Params>(async ({ userId, traceId, request, params }) => {
  const input = await parseJsonBody(request, updateNoteRequestSchema);
  return ok(await updateNote(userId, parseIdParam(params.id), input), { traceId, message: "Note updated" });
});

export const DELETE = authed<Params>(async ({ userId, traceId, params }) => {
  await deleteNote(userId, parseIdParam(params.id));
  return noContent(traceId);
});
