# Phase 2 self-review (code-review checklist, not an execution result)

Checked by reading: tenant scoping of profile/settings queries (userId from session only, never from input); mutating routes pass origin check; no secrets logged (reset URL never logged); generic messages on register/forgot flows; no raw NextResponse.json in api routes; env validated lazily.
Open risks: R-05 (reset token storage), R-06 (in-memory rate limit), library option names unverified, `/_not-found` prerender with a dynamic header may need adjustment.
