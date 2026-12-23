# Jiya Journal

Mobile-first personal journal web apps, used daily on phones as home-screen apps.

- `index.html`: Jiya Journal
- `maya.html`: Maya's Journal, a near-identical copy plus a feedback form

`main` is the live site. Anything merged there reaches real users with real data.

## Hard rules

1. **One self-contained HTML file per app.** CSS and JS stay inline. No frameworks, no npm packages, no build step, no splitting into modules. The only external scripts are Google sign-in (`gsi/client`) and the Google API client (`api.js`).
2. **Local dates, never UTC, for day keys.** Use `today()`, `dateKey(d)` and `addDays(dateStr, n)`. Never use `new Date().toISOString().split("T")[0]` for "today": it moves evening entries to the next day. To parse a day key, use `new Date(key + "T12:00:00")`. `nowISO()` is only for timestamps (`at`, `createdAt`, `lastModified`).
3. **Never lose or rename stored data.** Do not rename `localStorage` keys or change what an existing field means. Add new fields to `blankDay()` and also backfill them in `initDay()`, because old days won't have them.
4. **This repo is public.** Never commit journal exports (`*-journal-*.json`, `latest.json`), passwords, tokens, or anything from real entries. Use made-up data in tests and examples.

## The two files

Every fix or feature goes into both files unless Jimmy says otherwise. The only differences are the ones below and how each app addresses its user. Port changes by hand. Never copy one file over the other, because these differ on purpose:

| | `index.html` | `maya.html` |
|---|---|---|
| Storage prefix | `jiya-` (written out) | `STORAGE_PREFIX`, from `CONFIG.userName` |
| Drive file names | `jiya-journal-*.json` | `maya-journal-*.json` |
| Last tab | `sync` / `renderSync` | `settings` / `renderSettings` |
| Feedback form | no | yes, `sendFeedback` |
| V1 data migration | yes | empty on purpose |

In `maya.html`, changing `CONFIG.userName` changes the storage prefix and would make existing entries disappear from the app.

Both apps can run on the same device, so their storage keys must never overlap.

## How the code works

- All state is in one `state` object. `render()` clears `#app` and rebuilds the page with the `h(tag, attrs, ...children)` helper.
- A full `render()` drops keyboard focus, so don't call it on each keystroke. Use `autoTextarea` / `autoInput`, which save after 300 ms without re-rendering.
- Save day edits with `save()` and goal edits with `saveGoals()`. Both write to `localStorage`, then schedule a Drive sync.
- Today and the past 7 days are editable (`EDIT_WINDOW_DAYS`). Older and future days are read-only: `initDay()` gives them a copy, so changing `state.day` can't reach the real entry. Hide edit buttons on them too.
- Weeks start on Sunday. Typed moments need at least one category. Spoken ones can have none.
- Unfinished daily goals roll over to today and keep `firstSeen`, which drives the "Day N" count. Rolling copies the goal, so one id can sit under several dates. Once any past copy is done or killed, it stops rolling.
- Weekly and monthly goals also roll, but only from the last week or month that had any, so long-forgotten goals don't return. There, `firstSeen` is the period the goal started in.
- `DB.set()` returns false instead of throwing when the phone is out of room, and shows a warning. Check the result before telling the user something was saved.
- Closing a form or leaving the app calls `keepTyped()`. Unfinished quick logs go in the `drafts` storage key until they are saved or cancelled.
- Colours come from CSS variables, defined for both the dark (default) and light themes. Check both.

## Reading the saved data

`mood` and `endMood` run **best to worst** (0 = On Fire, 4 = Terrible). `energy`, `sleep`, `productivity` and `intentMatch` run low to high (0 = worst). Anything that reads the data, including exports for an AI, must flip mood. Don't change the stored numbers without migrating every saved day, Drive backups included.

## Talk page and voice

- The `// ─── VOICE ───` block, up to `// ─── GOALS ───`, is identical in both files. Keep it that way.
- The app is two pages side by side: talking on the left, the journal on the right. Swiping sideways moves between them. The talk page sits outside `#app`, so `render()` can't interrupt a recording.
- It has three kinds: `morning` (4 am to noon, until started or skipped), `night` (9 pm to 4 am; after midnight it is still for the day before) and `day`. `onOpen()` picks one at launch and after 5 minutes away.
- A recording goes to Groq Whisper and Deepgram. An open model on Groq compares both, then fills in the rundown or splits the words into entries. Results save straight into the day they were recorded for.
- `day.talks`, `morning.talks` and `night.talks` keep the raw words of every recording. Never drop them. Voice never replaces something the user typed or picked.
- The model answers with level names such as "Good", never numbers, because the mood scale runs backwards.
- Nobody picks a type before talking. An unsure entry has `maybeType`, one that couldn't be sorted has `unsorted`. Rant is retired: old entries keep it, new ones use `feeling`.
- `morning.bedtime` is only set when the user says or confirms it. The night rundown time is just a hint.
- **Your world** (`state.world`, storage key `world`): people, pets and things the user talks about. A bubble's `id` never changes and bubbles are marked `removed`, never deleted, because entries and the backup guard point to them.
- Questions about who someone is: one per talk, at most once a day plus the night rundown, three tries, and never after "Don't ask". Don't make it ask more than that.
- Privacy: keep `mip_opt_out` and `redact_usage` on every Deepgram request. Voice keys live in the `voice` storage key and must never reach `buildSyncPayload()`. Recordings stay in IndexedDB only until they are written down. Names and relations from Your world go to the voice services, but what Jiya has learned about someone (`notes`) doesn't. The Voice setup card must say what is sent.

## Drive sync

- Normal sync is **upload only**. The app downloads a backup only to check it before overwriting, or to restore it.
- **Backup guard:** before overwriting any Drive file, `findBackupConflict()` checks that this device has every day, goal and world bubble in it. If not, status becomes `paused`, nothing is uploaded, and the user picks "Restore from Drive" (merges, `restoreFromDrive`) or "Start fresh" (keeps a `-kept-` copy, `startFreshOnDrive`). Never add an upload path that skips this check.
- The guard relies on `createdAt` staying fixed for a day and on goals being marked `killed`, never deleted. Keep both true.
- The guard compares whole days and goals. If two devices edit the same restored day, the last one to sync still wins.
- Each sync writes the full journal to `<app>-journal-latest.json` and to today's dated file, plus the dated file of an edited past day.
- Keep the Google scope at `drive.file`, which only reaches files the app created.

## Before finishing a change

There are no automated tests. Open each changed file in a browser at phone width (about 390 px) and check that:

- there are no console errors
- the changed screen works in both dark and light themes
- an entry is still there after a reload
- entries saved before the change still load

Never test against a real Google account or real journal data.
