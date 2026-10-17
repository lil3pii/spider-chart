import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/auth";

// Handled by the auth library; responses use the library's own shapes (docs/API_CONTRACTS.md section 1).
// The instance is created per call (memoized) so this module can be imported without environment variables.
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return toNextJsHandler(getAuth()).GET(request);
}

export function POST(request: Request) {
  return toNextJsHandler(getAuth()).POST(request);
}
