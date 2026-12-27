# LOOMA

LOOMA is a social discovery app centred on short-lived **moments** and meeting people through shared interests.
This repository contains the Android-first Expo app, the Supabase database schema with Row Level Security, server-side
points and moderation functions, and the release notes for the Google Play Store.

## 1. What is in this repository

```
LOOMA/
  mobile/                         Expo (React Native + TypeScript) app
    src/app/                      Screens (expo-router)
      index.tsx                   Gate + backend setup screen
      welcome.tsx                 Welcome
      sign-in.tsx / sign-up.tsx / forgot-password.tsx
      onboarding.tsx              Name, age range, discovery preference, interests, rules
      main.tsx                    Tab shell: Moments, Discover, Upload, Chats, Me
      upload.tsx                  Create a moment
      wallet.tsx                  Balance, rules, ledger history, report a transaction
      safety.tsx                  Guidelines, privacy summary, blocked users, account deletion
      edit-profile.tsx            Profile, privacy controls, avatar
      profile/[id].tsx            Public profile, gifts, message request, block, report
      chat/[id].tsx               Consent-based conversation
      admin.tsx                   Moderation queue (admins only)
    src/tabs/                     Moments, Discover, Chats, Me tab bodies
    src/components/               UI primitives, moment card, report dialog
    src/lib/                      Supabase client, auth context, API layer, media, upload
      notifications.tsx           In-app notifications (video expiry heads-up and cleanup notices)
  supabase/
    migrations/20261226000001_looma_schema.sql
    migrations/20261227000001_video_moments_cleanup.sql
    migrations/20261228000001_scheduled_cleanup.sql
    migrations/20261229000001_moment_comments.sql
    functions/cleanup-expired-media/index.ts   Scheduled cleanup (Edge Function)
    config.toml                   Function setting: JWT check off (secret key is checked in the function)
    scheduled_cleanup_setup.sql   Vault secrets + test call for the schedule
    seed.sql
  docs/
    privacy.html                  Privacy policy page (host this for Play Store)
    account-deletion.html         External account deletion route (host this too)
  .env.example                    Server-side secret placeholders (never commit .env)
```

## 2. Architecture and stack

| Layer | Choice | Why |
| --- | --- | --- |
| App | Expo SDK 58 (React Native 0.88), TypeScript, expo-router | One codebase ships a real Android app (and web preview). No Android SDK or Gradle is installed on this machine, so a native Kotlin build could not be compiled or tested here. Expo still produces a Play Store ready Android app (AAB) through EAS Build. |
| Backend | Supabase: Auth (email + password), PostgreSQL, Storage, server-side SQL functions, one Edge Function for the scheduled media cleanup (`pg_cron` + `pg_net`) | Matches the brief. Everything privileged runs in `SECURITY DEFINER` Postgres functions that are not callable except through the audited RPCs. |
| Data access | `@supabase/supabase-js` with AsyncStorage session persistence | Clean service layer in `mobile/src/lib/api.ts`. No privileged logic in the client. |

### Security model

- **RLS is enabled on every table.** Clients can only `SELECT` rows the rules allow, and only safe columns of `profiles`.
- **No client writes** to moments, reactions, accounts, transactions, gifts, requests, messages, reports, blocks, or
  moderation tables. All changes go through RPCs that check the caller, age group, blocks, rate limits, and limits.
- **Points ledger** (`point_transactions`) is append-only. A trigger blocks UPDATE and DELETE. Balance changes happen
  only in `app_private.apply_points`, which takes a per-key advisory lock, rejects negative balances, and uses an
  idempotency key per grant, award, gift, or reversal.
- **Media** lives in the private `media` bucket. Users can only write inside `<their-user-id>/...`. The app reads files
  with signed URLs that expire after one hour.
- **Age separation** is enforced on the server: teen (13–17) and adult (18+) accounts never see each other in
  discover, messages, or gifts. The database stores an age range, not a birth date.
- **Message consent**: message requests must be accepted before the sender can send more. Declined requests stay closed.
  Privacy setting can be `everyone`, `requests` (default), or `nobody`.
- **Secrets**: only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` belong in the app. Never put the
  `service_role` key or database password in the app, Git, or chat.

### Points economy (configurable in `app_settings`)

| Rule | Default |
| --- | --- |
| Welcome grant (once, on onboarding) | 100 points |
| Approved original moment | +10 points |
| New reaction on your moment from another user | +2 points |
| Daily earning cap | 100 points |
| Virtual gifts | Rose 10, Sunflower 25, Bouquet 50 |
| Uploads per day | 5 |
| Moment lifetime | 48 hours |

No points are awarded for self-reactions, repeat reactions, rejected/removed moments, or capped days. Removing a moment
reverses its award in the ledger (never below zero). Points cannot be bought, sold, transferred, or paid out.

## 3. Supabase setup (do this once)

1. **Create a project** at <https://supabase.com/dashboard>. Choose a region near your users and save the database
   password in a password manager (not in this repo).
2. **Run the migration.** Open **SQL Editor → New query**, paste the entire contents of
   `supabase/migrations/20261226000001_looma_schema.sql`, and run it. This creates tables, RLS, the private `media`
   storage bucket and policies, the points ledger, and all RPCs. Then open a new query, paste the entire contents of
   `supabase/migrations/20261227000001_video_moments_cleanup.sql`, and run it. It adds 10-second videos, the 72-hour
   video lifetime, notifications, and expired media cleanup. Then run
   `supabase/migrations/20261228000001_scheduled_cleanup.sql` to add the service functions, turn on `pg_cron` and
   `pg_net`, and schedule the cleanup every 30 minutes. All files are safe to run again. Optionally run
   `supabase/seed.sql` afterwards to reset the default settings (the migrations already insert them). Run
   `supabase/migrations/20261229000001_moment_comments.sql` to turn on comments on moments.
   The comments file only needs the first migration, so you can run it now even if the others are on hold.

   **Scheduled cleanup (server-side, runs even when nobody opens the app):**
   1. Deploy the Edge Function. In the Dashboard open **Edge Functions → Deploy a new function → Via Editor**, name it
      `cleanup-expired-media`, paste `supabase/functions/cleanup-expired-media/index.ts`, deploy, then open its
      **Details** and turn **Verify JWT** off. (With the CLI instead: `supabase functions deploy cleanup-expired-media`;
      `supabase/config.toml` already turns the JWT check off for it.)
   2. Open **Settings → API Keys → Secret keys**, reveal the key named `default` (starts with `sb_secret_`), and keep it
      private. Never commit it, share it in chat, or put it in the app.
   3. Open `supabase/scheduled_cleanup_setup.sql`, replace `PASTE_DEFAULT_SECRET_KEY` with that secret key, paste the
      file in the SQL Editor, and run it. It stores the project URL and key in Supabase Vault and makes one test call.
   4. Wait a few seconds, then run this in the SQL Editor to check the answer (expect `status_code` 200 and `"ok": true`):
      ```sql
      select status_code, content, error_msg from net._http_response order by created desc limit 1;
      ```
   The `pg_cron` job `looma-cleanup-expired-media` then runs the function every 30 minutes. The app still runs the same
   cleanup when a signed-in user opens it, so both work together.
3. **Authentication.** Go to **Authentication → Providers → Email** and keep it enabled. For quick local testing, turn
   **Confirm email** off (with it on, new users must click the email link before signing in). Go to
   **Authentication → URL Configuration** and add `looma://` as a redirect URL. The web preview origin
   (`http://localhost:8081`) can be added for web testing.
4. **Get the client keys.** Go to **Project Settings → API** (or the **Connect** button) and copy:
   - Project URL → `EXPO_PUBLIC_SUPABASE_URL`
   - anon / publishable key → `EXPO_PUBLIC_SUPABASE_ANON_KEY`
5. **Configure the app locally.**
   ```bash
   cp mobile/.env.example mobile/.env
   # edit mobile/.env and paste the two values above
   ```
   Never paste the `service_role` / secret key here. Keep it only in a server-side secrets manager if you later add
   trusted server jobs.
6. **Restart the dev server** and reload. The setup screen disappears when the two values are valid.

### Make yourself a moderator

After you finish onboarding in the app, run this in the SQL Editor (replace the username):

```sql
update public.profiles set role = 'admin' where username = 'your_username';
```

Then open **Me → Moderation** to see reports and held moments.

## 4. Run the app

```bash
cd mobile
npm install
npm run web          # browser preview at http://localhost:8081
npm run android      # on a device/emulator with the Expo Go app or a dev build
npm run typecheck    # TypeScript check
npm run export:web   # static web build into mobile/dist
```

Android release builds use [EAS Build](https://docs.expo.dev/build/introduction/):

```bash
cd mobile
npx eas-cli login
npx eas-cli build --platform android --profile production
```

The Android package name is `com.looma.app` (set in `mobile/app.json`). Change it before your first Play Store upload if
you need a different ID, because it cannot change after publishing.

## 5. Testing and verification status

What was verified on this machine:

- `npx tsc --noEmit` passes (TypeScript, strict).
- `npx expo export --platform web` succeeds (all routes bundle).
- The app starts with `npx expo start --web`, the setup screen renders, and the auth screens render when keys are set
  (checked in the browser preview).

What is **not** verified yet (needs your Supabase project):

- Database migration execution, RLS checks with several accounts, auth, storage upload, points ledger, gifts,
  messaging, moderation, and account deletion against a live Supabase instance. This machine has no Docker, so a local
  Supabase stack could not be started either.
- Native video compression on Android (needs an app build; Expo Go uses a small original clip), and the scheduled
  Edge Function + `pg_cron` cleanup (needs the steps above; until then the app removes expired media when a signed-in
  user opens it).

Suggested checks after you connect Supabase (use at least two accounts: one adult, one teen, plus a second adult):

1. **Auth + onboarding**: sign up, confirm email if enabled, finish onboarding, see the 100 point welcome grant once.
2. **Moments**: upload a photo, see it in the feed, react as the other user, confirm +2 points for the author. Upload
   a video of 10 seconds or less, confirm a longer video is rejected, and check the bell shows a notice when a video
   reaches 72 hours and is removed from the `media` bucket.
3. **RLS**: with the anon key, try selecting another user's `point_transactions`, `messages`, or `profiles` private
   columns directly — each must return nothing or be denied.
4. **Points**: try sending a gift above your balance — must fail with `INSUFFICIENT_POINTS`; balance and ledger stay
   unchanged. Check `point_transactions` has an idempotency key per row.
5. **Gifts**: send a rose, see −10 in the sender ledger and the gift in the recipient's profile.
6. **Messaging consent**: send a request; sender cannot send another message while pending; recipient declines — thread
   closes; recipient accepts — both can chat. Teen ↔ adult requests fail with `AGE_GROUP_MISMATCH`.
7. **Blocks/reports**: block a user, confirm they vanish from Discover and messages fail; report a moment, resolve it in
   **Moderation**, confirm the moment award is reversed in the ledger.
8. **Account deletion**: delete an account from Safety centre; sign in again fails and media folder is gone.
9. **Automated SQL checks** can be run in the SQL Editor using `set role authenticated` with `request.jwt.claims`
   set to a test user to exercise policies as that user.

## 6. Play Store readiness checklist

- [ ] Google Play Console account and app created; package `com.looma.app`; app name **LOOMA**.
- [ ] Upload keystore generated and kept safe (EAS manages it if you use EAS Build); Play App Signing enabled.
- [ ] App icon 512×512 and feature graphic 1024×500 (replace the placeholder Expo assets in `mobile/assets/images`).
- [ ] Phone screenshots from a real build; store listing text; short and full description; category (Social).
- [ ] Privacy policy URL: host `docs/privacy.html` (for example with GitHub Pages or your own domain) and paste the
  public URL into Play Console.
- [ ] External account deletion route: host `docs/account-deletion.html` and paste the URL into Play Console.
- [ ] Data safety form: collect email (account), photos and short videos (user content), messages (in-app communications); encrypted in
  transit; users can request deletion. Declare accurately.
- [ ] Content rating questionnaire: user-generated content, communication features; complete honestly.
- [ ] User-generated content safeguards in place before review: moderation queue, reporting on moments/profiles/messages,
  blocking, safety contact (`safety@looma.app`), community guidelines in-app.
- [ ] Target API level and current Play policies checked on the release date. Do not submit until age handling,
  moderation, privacy disclosures, permissions, and backend security were tested with real accounts.
- [ ] Replace the placeholder icon/splash images and the `safety@looma.app` contact with your real support address if it
  differs.

## 7. Known limits of this first version

- Videos are limited to 10 seconds and compressed on the device (Android/iOS use `react-native-compressor`, so the
  native build is needed for full compression; the web preview compresses with the browser MediaRecorder). Videos are
  deleted after 72 hours with an in-app notification. Expired media is removed by a `pg_cron` job that calls the
  `cleanup-expired-media` Edge Function every 30 minutes, and also by the app when a signed-in user opens it (backup).
  Notifications are in-app only (no push notifications yet).
- Discovery uses age group, shared interests, and activity. The private discovery preference is stored but not used to
  filter by gender, because LOOMA does not collect or expose gender.
- Password reset sends the Supabase email link; the app does not yet have a dedicated "set new password" screen.
- Push notifications, comment threads, and follows are not part of this milestone.
- Temporary setup screen and placeholder assets are not fake data; no mock users or fake backend data exist in the app.
#   L O O M A  
 