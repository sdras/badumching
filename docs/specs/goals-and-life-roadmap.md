# Plan: Personal Goal Coordination, Execution & Refocusing

Status: Draft roadmap (lean, personal scope — ready to split into feature specs and GitHub Issues via `spec` / `to-tickets`)
Updated: 2027-01-02

## Overarching Vision

Badumching is a personal system for **coordinating and executing goals** (certifications, Master's admissions & coursework, and essential life commitments) across devices.

Its core job is not to become a bloated all-in-one productivity suite — it is to keep the plan clear, surface what actually matters next, and **refocus direction when you forget *why* or your mood/energy shifts**, so you can keep working the plan without guilt or friction.

Principles (preserving [PRODUCT.md](../../PRODUCT.md)):
- **Build only what earns its keep** for daily personal use — skip speculative or generic features.
- **The week is the page**; goals, deadlines, and recurrences propose — you place.
- **Refocus over guilt**: when energy drops or you drift, shrink the step or move it cleanly — never pile on shame.
- **Cross-device via Supabase Sync + Web Push** (no Google/Outlook OAuth calendar app).
- **Sync-safe & agent-ready**: keyed records / child blocks for 3-way merge (`src/merge.ts`), with matching WebMCP tools (`src/webmcp.ts`).

---

## What Already Exists (Build On, Don't Duplicate)

- Goal boards with `detail` ("why it matters"), `vision` items (images/quotes), `reward` blocks, `phases` + 1-level `phaseParent` groups, `target`, `budget`, `paused`, and `goalRank` (`src/types.ts`, `src/board.ts`).
- `Block.min` / `Block.minDone` ("smallest version that still counts") and evening check-in moods (`great | ok | rough`) (`src/components/TodayView.tsx`).
- Cross-device Web Push nudges with `NudgeSheet` (`src/nudges.ts`, `src/components/NudgeSheet.tsx`) and 12-week multi-goal clash roadmap (`src/roadmap.ts`).

---

## What We're Intentionally Cutting (YAGNI)

To keep the app fast, calm, and focused on working the plan, we are **not** building:
- Google/Outlook OAuth calendar sync (using cross-device Web Push instead; zero-OAuth `.ics` feeds only if genuinely needed later).
- Spaced-repetition engine, exam readiness score trackers, or syllabus PDF importers.
- Kanban ↔ Goal bridging, ECTS/grade metadata, or dedicated course resource hubs.
- Context/energy tag taxonomies, split Saturday/Sunday columns, focus timer / forecast calibration, or Monthly/Term review dashboards.

---

## The Lean Roadmap (3 Focus Areas)

### 1. Refocus & "Work the Plan" (Mood Shifts, Drift & Why)
*The core differentiator: when motivation dips or you lose the thread, the app brings back your "why" and gives you an immediate, low-friction next move.*

1. **Interactive Refocus & Rough-Day Adaptation** (`src/components/TodayView.tsx`, `src/components/NudgeSheet.tsx`, `src/capacity.ts`):
   - Complete AC-45: when checking in as `rough` — or anytime via a lightweight **"Low energy / Refocus"** trigger on Today & `NudgeSheet` — surface your top active goal's **Why + Vision/Reward** and offer real **1-tap actions**:
     - Switch today's step to its **smallest version (`min`)** (or tick `minDone` directly from `NudgeSheet`).
     - Move an open step to **`nextDayWithRoom()`** without guilt.
     - Pull **one small step** onto today if the list is empty or you've drifted.
   - Surface goal **Why / Direction** more visibly when Today has no momentum yet (not buried below the list only when a step is already placed).

2. **Cross-Device Refocus Push Nudges** (`src/nudges.ts`, `public/push-sw.js`, `server/`):
   - Lift the single-goal limit: nudge across your active ranked goals (still respecting quiet hours and `DAILY_CAP`).
   - Make **drift & post-rough-day nudges** explicitly refocusing: show your `why` / vision quote / next reward, and offer the step's `min` version or 30m snooze right inside `NudgeSheet` (plus background `Done`/`Snooze` where supported).

### 2. Coordination Without Blind Spots (Multi-Goal Visibility & Hard Deadlines)
*Keep multi-month goals (certifications, Master's admissions/semesters) coordinated so hard dates never sneak up and external blockers don't clutter daily execution.*

3. **Upcoming Deadlines Radar (14–30 Days) + Escalating Push Alerts** (`src/due.ts`, `src/nudges.ts`, `src/components/TodayView.tsx`, `src/components/WeekView.tsx`):
   - Extend beyond "due today only" (`dueOnPages()`): show open `due` items for the next **14–30 days** across all goals/lists, sorted chronologically with countdown chips and 1-click **"Place on week"**.
   - Send escalating Web Push reminders (e.g., **14d / 7d / 3d / 1d** before hard deadlines like exam bookings, uni cutoffs, or submissions).
   - WebMCP tool: `get_upcoming_deadlines`.

4. **Multi-Zoom Roadmap (12 Weeks / 6 Months / 12 Months)** (`src/roadmap.ts`, `src/components/RoadmapView.tsx`):
   - Extend the hardcoded 12-week window so multi-month certs and Master's timelines are visible end-to-end with pinned hard milestones, while keeping 12 Weeks as the default.

5. **Lightweight `waitingOn` / `followUp` State + Real Recurrences** (`src/types.ts`, `src/week.ts`, `src/merge.ts`, `src/webmcp.ts`):
   - `waitingOn?: string` and `followUp?: string` on `Block` so tasks blocked on others (referees, transcripts, replies) stay out of rollover nag counts and resurface on their follow-up date.
   - Extend `Routine` recurrences beyond weekly (`biweekly`, `monthly`, `yearly`) so recurring life admin doesn't leak mental bandwidth out of goal execution.

### 3. Cross-Device Trust & Reliability
*So the app works instantly on phone and laptop whenever you need to check or update the plan.*

6. **Offline-First PWA Shell + IndexedDB Primary Storage** (`public/sw.js` / `public/push-sw.js`, `src/storage.ts`):
   - Versioned app-shell caching so the installed PWA cold-starts offline and shows a clean pending-sync indicator.
   - Move primary storage from `localStorage` (~5 MB ceiling) to **IndexedDB** (with one-time migration) so multi-year archives never silently fail to save.

*(Optional later, only if phone capture feels like real friction: Persistent Inbox + PWA `share_target` / `POST /api/capture`.)*

---

## Sequenced Execution Order

### Wave 1 — Refocus & No Missed Deadlines
1. **Interactive Refocus & Rough-Day 1-Tap Adaptation** (Today + `NudgeSheet`, AC-45 + `min` action + visible Why).
2. **Upcoming Deadlines Radar (14–30d) + Escalating Deadline Push Alerts**.
3. **Multi-Goal & Refocus Push Nudges** (lift single-`activeGoal()` limit + drift/post-rough-day refocus copy).

### Wave 2 — Multi-Month Coordination & Low-Friction Admin
4. **Multi-Zoom Roadmap** (12w / 6m / 12m).
5. **`waitingOn` / `followUp` + Real Recurrences** (bi-weekly / monthly / yearly).

### Wave 3 — Cross-Device Foundation
6. **Offline PWA App Shell + IndexedDB Primary Storage** (plus split cold archive sync if row size approaches Realtime's 1 MiB limit).

---

## Notes From Harness Setup (2027-01-01)
- Portable harness (`~/Downloads/Codebases/harness` `origin/main` + local fixes) is installed into `badumching` with adapters: `agents`, `antigravity`, `claude`, `codex` and kits: `deploy-selfhostly`, `stack-nestjs`, `stack-postgres`, `stack-react`.
- Pick any Wave 1–3 item above and run the `spec` / `to-tickets` skills to break it into tracked GitHub Issues and PRs.
