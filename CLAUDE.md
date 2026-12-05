# Gym Dashboard: project notes

A personal fitness PWA for one user. It uses a dark gym style and is built mainly for iPhone (added to the Home Screen), with laptop use too.

## Working with the owner
- They are **not a developer**. Explain in plain English, give exact tap-by-tap steps, and build in small stages.
- Data safety matters. Never lose or overwrite their records, and tell them where data lives.
- Keep replies short. They pay per message, so batch work and avoid long back-and-forth.
- Never ask for the Supabase secret/service_role key or the database password. The publishable key in `js/config.js` is meant to be public.

## Stack
- Static site with **no build step**: Preact + htm (`vendor/preact-htm.js`), Chart.js 4 (UMD), supabase-js 2 (UMD, `window.supabase`), Barlow Condensed fonts vendored.
- Hosted on **GitHub Pages**: https://arday1975.github.io/gym-dashboard/ (repo arday1975/gym-dashboard, branch `main`). Pushing to main deploys it.
- `sw.js` is a network-first service worker. **Bump `VERSION` in sw.js on every app change.**
- Testing: Playwright with iPhone 13 emulation. Open with `?demo` to skip login and keep data on the device only.

## Data
- Offline-first. Records live in localStorage (`gym.records.v1`, pending uploads `gym.pending.v1`) and sync to the Supabase table `records` (user_id, id PK, kind, data jsonb, deleted, updated_at). RLS limits each user to their own rows (`setup.sql`).
- Record kinds: `exercise`, `routine`, `settings` (id `settings`), `session`, `skip`, `bodyweight` (`bw_<date>`), `health` (`hl_<date>`).
- Deleting an exercise sets `archived: true` so its history is kept.

## Training rules (the owner's choices)
- Cycle: Push, Pull, Legs, Rest, Upper, Lower, Rest. Push falls on Friday. Rest days advance by themselves. A training day advances only when it is logged or skipped, so a missed day shifts the schedule. The anchor is stored in settings.
- Upper/Lower are **free sessions**: exercises are picked on the day.
- "Do a different workout today" logs a session with `countsAs: <planned routine>` so it fills that cycle slot and the schedule is unchanged.
- 2 working sets per exercise. Rest timer is 3 minutes. RIR is logged. Single-arm exercises log L/R reps separately. Weights are in kg.
- **PB = heaviest weight for 5+ reps.** On single-arm exercises the weaker side counts. Starting numbers are the baseline. e1RM uses the Epley formula.
- Starting exercises/routines are in `js/seed.js`.

## Code map (`js/`)
`config.js` (Supabase URL/key) · `store.js` (records, auth, sync, backup) · `logic.js` (schedule, last performance, sessions) · `workout.js` (logging, rest timer, PB pop-up) · `library.js` (routines/exercises editors, cycle editor) · `progress.js` (charts, PBs, weekly volume, bodyweight) · `health.js` (steps/nutrition cards, targets, Shortcut guide) · `ui.js` (sheets, dialogs, toasts, icons) · `app.js` (shell, tabs Today/Calendar/Progress/Library/Settings, login) · `util.js`.

## Apple Health (steps + Cronometer nutrition)
- An iPhone Shortcut, "Send to Gym", POSTs to `…/rest/v1/rpc/log_health?apikey=<publishable key>` with a **JSON** body. All fields are **Text**: `p_token, p_date, p_steps, p_kcal, p_protein, p_fat, p_carbs`.
- It runs automatically at 1pm, 7pm and 11pm. Each send overwrites that day's health record.
- SQL lives in `health.sql`, then `health-fix.sql`, `health-fix2.sql` and `health-fix3.sql` (all have been run). `log_health` takes text params and is forgiving: it cleans the key, returns a readable message instead of an error, and the `log_health(json)` overload normalises messy field names.
- Gotchas we hit: a Number-typed field truncates the key to its leading digits, so p_token **must be Text**. A Form body breaks on field names with stray spaces, so use **JSON**.
- Open issue at handover: kcal arrived as 0. This is likely Cronometer's Health permissions or Cronometer not having synced yet.

## Status
Stages 1–4 are done and working: gym tracker, progress/PBs/bodyweight, health sync, and Update 4 (targets, stall detector, workout summary, swap, bulk/cut goal — goal stored in settings as `bwGoal`).

## Next: Update 4 (the owner picked these 5 features)
1. **"Beat last time" targets.** Each set shows the number to beat, e.g. "59kg × 6 to beat last week" (+1 rep, or +weight once at the top of the rep range).
2. **Stall detector.** Flag an exercise with no progress in top weight or reps for 3+ weeks and suggest a fix (drop the weight about 10% and build back, change the rep range, or swap the exercise).
3. **Workout summary.** When a session is finished, show a card with duration, PBs hit, and volume compared with the last session of the same routine.
4. **Swap an exercise.** Mid-workout, replace one exercise with another for this session only. The routine itself stays unchanged.
5. **Bulk/cut tracker.** Set a goal weight and direction on the bodyweight screen. Show the weekly rate of change (from the 7-day average) and whether they're on pace.
Build all 5 in one go, test with Playwright (`?demo`), bump the sw.js VERSION, push to main, then give the owner a short plain-English "what's new" list.
