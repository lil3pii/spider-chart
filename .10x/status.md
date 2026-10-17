# Project status

Phase 0: PASSED.
Phase 1: implemented-unverified (owner ran npm install and Docker; `verify` stopped at docs:check path bug, now fixed; lint/typecheck/test/build not yet seen).
Phase 2: implemented-unverified (schema, auth, profile API and UI written; nothing executed; tests written).
Owner decisions: OQ-01 daily drop cap 1.5 (applied); D-05 Better Auth + Argon2id accepted (spike test pending run).
Blockers: build sandbox has no npm registry access, so install/migrate/typecheck/test/build must run on the owner's machine.
