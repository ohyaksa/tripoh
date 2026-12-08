# V26 travel integration contract (development only)
V23 trip/schedule/expense field names are mapped explicitly. No real data or legacy HTML is committed.
- Each trip has immutable groupId; child schedules and expenses live under that trip.
- Master manages trips and schedules. Member reads only own group's trips; expense create/update is restricted to own memberId, a positive-budget existing schedule of the same trip, and linked budget category. Member cannot change the linked schedule on an existing expense. These conservative restrictions are an interim implementation; group representative scope remains undecided.
- Hard deletion and group transfer intentionally disabled pending safe cascade/history handling; no travel deletion UI is claimed complete.
- This is a repository adapter, not the complete V23 UI integration. Notices, orders, checklists, cars, photos, live share refresh and migration are pending. No production Firebase config or rule deployment.
- Reuses the existing Google auth session and member binding. Existing successful phone OAuth test is not repeated.
- No auto deploy. Review emulator changes before any real rules application.
