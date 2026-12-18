**통합 개발 인수 기준은 [MULTI-002](docs/TO-0009-WORK-002.md)에 기록했다. 아래 내용은 PR #24의 초기 이력이다.**

# TO-00-009-MULTI-001 v2.0 — implementation checkpoint 01
Approval TO-DEC-009-004 C and TO-DEC-009-005 A. Base RC4 7a097261b8afc81570ad34971b8ca63651994c35.
This commit is a pure contract prototype, NOT production schema activation or completed UI.
- Destination identity is independent of repeat visits. Country-only and empty plans are valid. Dates optional except confirmed.
- Stable opaque IDs; overlap permitted for same-day movement, conflicting candidates require selection. Historical linked records must be retained.
- ISO-shaped codes are syntactic only here; authoritative country/region/city catalog, alias resolution, supported currency validation and timezone selection are pending.
- Limits 128 destinations/366 visit records are provisional technical limits, not product constraints approved by owner. Archival reference helper is preflight only, not authorization.
- Legacy strings remain unmodified; no automatic migration. New subcollections and optional links proposed, pending transactional Rules and restore review.
- MULTI-01 partial: pure data contract + tests. MULTI-02~13 pending. No runtime import yet, no production configuration or database changes.
- Next: repository integration with transaction/revision and stale-client guard; Rules emulator; backup/restore and old clients; staged UI; itinerary links and time-zone transitions; images and UI. Public sharing allowlist and actual historical FX remain unchanged until explicit compatible integration. No main merge/deploy/production Rules/data without separate approval.
