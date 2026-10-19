import { NextResponse } from "next/server";
import type { ApiError } from "@/contracts/common";
import {
  ERROR_STATUS,
  failureEnvelope,
  sanitizeRequestId,
  successEnvelope,
  type ErrorType,
} from "./envelope";

export function resolveTraceId(request: Request): string {
  return sanitizeRequestId(request.headers.get("x-request-id")) ?? crypto.randomUUID();
}

export function ok<T>(data: T, options: { traceId: string; status?: 200 | 201; message?: string }) {
  return NextResponse.json(successEnvelope(data, options.message), {
    status: options.status ?? 200,
    headers: { "x-request-id": options.traceId },
  });
}

export function fail(type: ErrorType, traceId: string, detail: string, errors?: ApiError["errors"], retryAfterSeconds?: number) {
  return NextResponse.json(failureEnvelope(type, detail, traceId, errors), {
    status: ERROR_STATUS[type],
    headers: { "x-request-id": traceId, ...(retryAfterSeconds !== undefined ? { "retry-after": String(retryAfterSeconds) } : {}) },
  });
}

export function noContent(traceId: string) {
  return new NextResponse(null, { status: 204, headers: { "x-request-id": traceId } });
}
