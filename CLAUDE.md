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
| Settings page | `sync` / `renderSync` | `settings` / `renderSettings` |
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
- Tick a goal with `tickGoal()` and drop one with `killGoal()`: they save when it happened (`doneAt`, `killedAt`). Older goals have no times. That means unknown, so never fill one in.
- Weekly and monthly goals also roll, but only from the last week or month that had any, so long-forgotten goals don't return. There, `firstSeen` is the period the goal started in.
- `DB.set()` returns false instead of throwing when the phone is out of room, and shows a warning. Check the result before telling the user something was saved.
- Closing a form or leaving the app calls `keepTyped()`. Unfinished quick logs go in the `drafts` storage key until they are saved or cancelled.
- Colours come from CSS variables, defined for both the dark (default) and light themes. Check both.

## Look and feel

Read `DESIGN.md` first: it holds the philosophy, colours, words and the status of each screen. Update it when Jimmy approves or changes one. Jiya should feel like a breath of fresh air, never like a spreadsheet. **Show a glance, and let the user choose what to open.** Keep new screens in the same style:

- One idea per page. Aim for a page that fits one phone screen, with about four things and 40 words in view. Clamp long text and open it on tap.
- Prefer a symbol, colour or ring over a word. Every symbol still needs an `aria-label`.
- Summary is three calm cards to swipe through (`weekCards()`, `state.sumAt`). Jimmy found a page of things to tap too much work, seven cards too congested, and cards with only words boring. So what belongs together is grouped: how you felt (feelings, thoughts, old rants), what was hard (struggles, losses), what went well (wins, gratitude, finished goals), and that last one closes the week on purpose. Don't add a fourth card. Each card has **symbols first, then one short sentence**: the four feeling rings, or signs (`signsOf()`) that say which part of life it was about, as a gold gem (win), a warm light (grateful), a stone (struggle) or a drop (loss). At most two signs of each, nothing from an entry that `isRaw()`, and never a number: nothing may hint at the balance of wins and losses. "Read more" (`state.sumOpen`) has the details, on the same material (`room`), with cards that look like what they hold (`.kind-*`).
- The whole Summary card is one material (`VIEWS`), and each has its own presence. How you felt: a warm evening sky with edges of mist (`mistAround()`). What was hard: wet stone with a weight on it (`weightAt()`), so slow and small that you feel it more than you see it. What went well: a cut emerald that glows from the inside, softly. Waves of time flow behind them with a light for each day (`drawTide()`). They blur and fade before they get to "Week" and "Month" (`wordsAt()`): nothing that moves may make words harder to read. The words come in once per visit (`state.sumSeen`), and the cards beside it stay blurry: tapping one goes to that card, never past it. Move or blur only `.slab-in`, never `.slab`: scroll snapping goes by where the card really is. Only the card in front is redrawn (`canvas.resting`). After changing a drawing in `VIEWS`, run it for a few minutes of `t`: one bad number in a gradient stops it halfway.
- History is a month of lights on calm water (`monthOfLights()`). Every day someone wrote is a lantern, cool after a hard day and warm after a good one (`toneOf()`: the rating, or else the mood, flipped). They all shine just as much, so no day looks like it matters less, and an empty day is only a number. Below it is one card for one day (`state.histDay`), and the two follow each other: swipe the cards or tap a light. Only "Open this day" leaves the page, and coming back lands on the same day (`state.histBack`). Words that match `isRaw()` stay covered. `dragRow()` lets a mouse drag a row of cards.
- Lists of thoughts are a `deck()`: one card at a time. On Summary and on the page of a person or thing they are `smallCards()`: two in view, a tap unfolds one in its place, and anything `isRaw()` stays covered.
- Motion is slow and small (5 seconds or longer), never carries information by itself, and stops with `prefers-reduced-motion`. The sparkles (`#dust`) pause when nobody can see them.

- **No emojis anywhere in the interface.** Use the thin line icons in `ICONS` through `ico(name)` or `withIcon(name, text)`.
- No boxes around sections. A `.card` is just space and a serif title. Use a tinted `.sky-panel`, `.tile` or `.thought` only for something to tap.
- Headings, big numbers and quotes use `var(--serif)`. Everything else is DM Sans, 14px or larger (times under a thought are 13px, bottom bar labels 12px).
- `--gold` is for words and lines. `--honey` with `--honey-ink` is for anything filled in, such as the mic and main buttons. The logo and app icon stay peach.
- The light behind the page is warm by day and lavender from 6 pm to 4 am (`data-sky`).
- The mic stays in the middle of the bottom bar on every page. The logo is on the journal pages. On the talk page it only appears for a second when Jiya opens for a quick log, then turns into the mic (`drawLogoMic`).
- The backup dot in the header is hidden while everything is synced.
- An entry is deleted from its "Change entry" form, not from the list.
- Don't show win and loss counts side by side.

## Reading the saved data

`mood` and `endMood` run **best to worst** (0 = On Fire, 4 = Terrible). `energy`, `sleep`, `productivity` and `intentMatch` run low to high (0 = worst). Anything that reads the data, including exports for an AI, must flip mood. Don't change the stored numbers without migrating every saved day, Drive backups included.

## Talk page and voice

- The `// ─── VOICE ───` block, up to `// ─── GOALS ───`, is identical in both files. Keep it that way.
- The app is two pages side by side: talking on the left, the journal on the right. Swiping sideways moves between them. The talk page sits outside `#app`, so `render()` can't interrupt a recording.
- It has three kinds: `morning` (4 am to noon, until started or skipped), `night` (9 pm to 4 am; after midnight it is still for the day before) and `day`. `onOpen()` picks one at launch and after 5 minutes away.
- A recording goes to Groq Whisper and Deepgram. An open model on Groq compares both, then fills in the rundown or splits the words into entries. Results save straight into the day they were recorded for.
- `day.talks`, `morning.talks` and `night.talks` keep the raw words of every recording. Never drop them. Voice never replaces something the user typed or picked.
- The model answers with level names such as "Good", never numbers, because the mood scale runs backwards.
- Rundown questions are `[question, hint, id]`, shown one at a time by `renderAsk()`. While recording, `listen()` in `drawOrb()` hears the pauses.
- Two seconds into a pause, `catchAnswer()` sends only the sound since the current question (`r.tape`) for a quick read. It returns tags to show and the ids of later questions to skip. It is a guess: never save it. It uses its own two models so it can't use up the daily limit of the careful read, and any failure must fall back to simply showing the next question.
- `drawFace()` draws the sun's smile and the moon's yawn. `FACE_TIMES` sets when the face turns into the letter and the mic. The CSS `--late` has to follow it.
- In a spoken morning the mic turns into a drawing for each question (`orbArt()`, `ORB_ART` says which one goes with which question id). It reuses the written morning's drawings: `drawSleep` with `s.window`, `energyLife` around the light, `FACE_LOOK`'s mouths. It only listens until `catchAnswer()` returns `felt` (sleep, mood, energy) or `things`, and then moves to that. It is a guess to look at: never save it, and keep `felt` empty when someone says something raw, so nothing puts a face on it. The night has six of its own (`NIGHT_ART`): one flat lavender (`nightRgb()`), slow, every picture ends quieter than it began, and each question is a little darker (`NIGHT_DIM`). They never show a mood or a score, and nothing may pop, flash or get brighter. The everyday mic has no drawings. On a light page the rings use the third color in `ORB_TONES`, because a pale ring disappears there.
- `letGo()` puts open goals around the moon. The order matters: the moon lands, the goals fade in out of the dark, a split second later it yawns (`yawnAt()`) and they drift away. `HEAVY` keeps painful things out: extend it rather than loosen it.
- Both written rundowns are `renderSteps()`, set up in `WRITTEN`. `MORNING_ASKS` and `NIGHT_ASKS` are what gets asked, and the other steps only get a tag on the review page. A step with `pair` puts two questions on one page. `livingLine()` runs the energy and sleep drawings (`drawEnergy`, `drawSleep`) and stops when its canvas leaves the page. `slideOn()` is the shared finger tracking: up and down must scroll, never answer. `rateLine()` draws the ten soft lights for the rating. Its number is DM Sans, because the 1 of the serif looks like an I. Each match answer has a moon (`match0` to `match4`) that is as full as the day was close to what they wanted. All have one size and one color, so no answer looks like the prize. `MATCH_WORDS` is only how `MATCH` reads on screen: the stored 0-4 and the voice prompt stay as they are. In the morning, `plannedCategories`, `scheduleLoad`, `stressor` and `anticipation` are still filled in by voice and stay editable once they have a value, so keep them in the data.
- `INVITES` are the fading lines under the everyday greeting. Keep them short, never in honey, and only invite what Jiya can really do (so no reminders until those exist).
- While recording, "Write instead" stops and keeps what was said, and "Cancel" asks first after 3 seconds. In a rundown, "Write instead" goes on with the next open question (`voice.write`), shows on top what was kept, and ends with the overview page. Never add a way out of a recording that silently drops it.
- Nobody picks a type before talking. An unsure entry has `maybeType`, one that couldn't be sorted has `unsorted`. Rant is retired: old entries keep it, new ones use `feeling`.
- `renderGoodbye()` is the page after a rundown: `morningWords()` or `nightWords()`, then `carryIntoDay()` or `dimToSleep()`. After the night the screen stays on "Sleep well" (`sleepWell()`), also when the phone restarts the app (storage key `asleep`, on the phone only). Between 6 pm and 4 am any touch asks "It's bedtime" first. In the morning it opens without asking. `IN_CRISIS` is checked first. Keep it that way. Each quote in `QUOTES` is exact and names its author and the book it is in. Check both in the book before adding one. The book by the quote is one thin outline on purpose, with no color, so it never competes with what Jiya says. `bookOf()` opens the book on Google only after a 3 second hold, never on a tap, so nobody leaves the journal by accident.
- To add a character, add a drawing to `LIBRARIES` (220 by 150, wrapped in `painted({suit, hair, cape, glow}, ...)`) and a sleeper with its own line to `BEDTIMES`. `SUITS` says which mornings it fits. `CONFIG.loves` is which libraries each person gets, and a name listed twice shows up more often. Jimmy tests, so his has every library. When you add one, add it there too. A bedtime drawing can use `asleep` instead of a person who yawns first. `drawnFor()` shuffles by day. `LOVES` finds the rest in their entries. Only original characters: no copied costumes, symbols, names or logos.
- Settings has a Characters card (`renderCastCard()`). Choices live in the `cast` storage key and stay on the phone: `groups` holds only what someone switched themselves, `off` the single characters they turned off. `castToday()` is the one place that decides who can show up. A new character also needs a plain name in `NAMES`, and each `BEDTIMES` entry a `who`.
- Food goes in `FOODS`, one drawing used awake and asleep. It has a face of its own and never comes with a person. The cat has its own page in the Characters card (`CAT_DAYS`), just to look at.
- One character is the companion for the whole day (`companionOf()`, storage key `companion`, on the phone only). After each log they do one move: `aboutLog()` reads what it was about, `friendFor()` picks, `moveOf()` or `doing()` plays it. The shared moves are in `SHARED`, in the character's own power and shape (`OWN`). One is theirs alone (`SIGNATURE`). `BACKDROP` is what stays still while they move.
- **Every new character needs all of these, and each must be something that character would really do, never just a nice effect:** a drawing, `NAMES`, `OWN`, `SIGNATURE`, a `BEDTIMES` entry, a morning in `HANDS` (they get ready with their own hands: reach, take it, put it on) or `READY` for what arrives by itself, a meal in `EATS`, and a few words in `SAYS` (`wordsOf()` adds the person's name, and uses `SOFTLY_SAID` on slow, rough and heavy mornings). Never a line from a film, a show or a book. List them in `ARMLESS` if they have no arms to eat or train with.
- **Movement has to be physically believable.** Feet stay on the floor and knees bend to reach it. Heavy things are lifted with the legs, never slid up. Everything starts lying somewhere or in a hand, stays exactly in the hand that holds it, falls in an arc when thrown, and is caught with a small bump. Nothing pops up from nowhere: fire starts as a spark, water comes out of a puddle, rocks come out of the ground after a stomp. Arms don't stretch (only the captain's do). Wheels roll, boats rock, and people who sit don't hop. One thing never shows up twice. Bits that fly off fall by what they are (`WEIGHT`). **Everything that moves has a visible reason to move, and the cause comes first:** a fish comes up because the hook is in its mouth (nibble, bite, the rod bends, then the pull), a slingshot shoots the star that was in its pouch, and a net gives way when the ball hits it (`netAt()`). Two things that are joined share one point at every moment, so work out one from the other instead of animating each by itself. Water that splashes up falls back in (`splash()`). Never let drops fly around a face: it looks like crying.
- `useHands()` moves the body, legs, arms and things together, from the plans in `HANDS` (the options are explained above it) and `doing()` for logs. A path such as `"3.7-8"` counts children in the drawing, so changing a drawing can break its morning: watch it again. Never let anyone look bald before the hat or helmet lands (the `before` drawing). If they transform or use a power, show the build-up and then the moment itself: `boom: [second, in front, behind]` is what goes off then (the golden fighter starts with black hair, the lightning strikes the raised hammer).
- Log moves stay a small set: working out (`WORKED_OUT`), eating (`ATE`), family and friends (`gather`, their group stands around them), and the general ones. Don't add one for every action. `NOT_THIS` stops eating and gym moves when the words sound like worry about food or weight, and `NOT_NICE` keeps the crew away from sad family news. Extend them rather than loosen them.
- `ON_ICE` lists groups that are drawn but hidden (food, by the water), because they can't act.
- Hard entries get a quiet companion, heavy ones the cat, and `IN_CRISIS` no character at all, only `CARE`. After 9 pm there is no colour and no excitement. Never count, score or withhold anything here.
- Feedback can be spoken. `renderNoteTalk()` records with kind `note`: the words go into the box (storage key `note`) and never into the journal, no names or world go along, and nothing is sent to anyone until they tap send.
- More people will get a journal later. Keep everything personal in `CONFIG`: the name, `loves`, `feedbackTo`. Never write a name into the interface text itself.
- `airOf()` draws the quiet movement behind the rundown pages, on the shared loop `alive()`, which stops by itself when the page closes.
- `morning.bedtime` is only set when the user says or confirms it. The night rundown time is just a hint.
- **Your world** (`state.world`, storage key `world`): people, pets and things the user talks about. A bubble's `id` never changes and bubbles are marked `removed`, never deleted, because entries and the backup guard point to them.
- Your world shows the writer in the middle and seven parts of life around them (`SECTIONS`), always in the same order. Each part is a small world drawn in `LANDS`, and moves the way that part feels. Their edges keep changing (`edgeOf()`, `soft` is how much), and only the writer in the middle is a steady circle. The mind is a ball of water in real 3D: `WATER` is a small WebGL shader on one hidden canvas, and `drawWater()` returns nothing when a phone can't do it, so the flat sea in `LANDS` has to stay. The smoke in it only hints at a brain: `paintBrain()` paints the shape once, and `smoke()` in the shader makes it drift. It should never look like a real brain again, and never be complete: a faint mist of the whole shape, with only some parts gathered. Inside the shader text no backticks, not even in a comment. The people in these worlds are figures of light (`LIT`) with no skin, hair or clothes, so anyone can see themselves in them. The runner is made of `SPARKS` that fill in while they run, and is never complete on purpose either. Which part is missing keeps changing. That is the idea behind both: nobody is ever finished, there is always room to grow. `worldLately()` sets the size and the lane (`near`, three `LANES`: close, middle, far): how often a part came up in the last four weeks. That is attention, not hours, so never call it time, never show it as a number or a score, and never make a small one look neglected: far away is a light haze, never gray, dim, still or empty. All seven travel around the writer on their own lane (`onLane()`, `TURN`, four minutes for one round) with a small tail of light behind them. They all go at the same pace, on purpose: at different paces they'd catch up and run into each other. A name stays on the side away from the middle and changes sides with a short fade. Each time someone opens the page everything spins into place (`spinLeft()`, `state.worldClock`), but not when they come back from a bubble. The name is part of the planet: `nameOn()` lays it around the ball in thin slices, inside a belt, under the clouds and the shading, and it turns together with the land. Never put it on top as loose text. The page has its own calm teal (`data-place="world"`), day and night, because what it shows can be hard to look at. `partsOf()` works out the parts of an entry from its areas and the people and things in it, so old entries count too. `placeOnLanes()` spreads them so that no bubble or name touches another at any moment of a whole turn. At most three can be close: when nearly everything is, nothing stands out, so all move out a little. After a change, test whole turns with uneven sizes, all the same size, and one alone on its lane. `placeAround()` does the same for the page of one part. A goal has no bubble of its own: it sits in its part (`partOfGoal()`, from `area` or from its words). Every part needs a plain name and one line in `means`, which the legend shows. "Lately" leaves out anything that matches `HEAVY` or `IN_CRISIS`.
- Tapping a person or thing opens its own page (`renderOne()`, `state.worldOne`): what it is, and a light for every time it came up (`renderTimes()`, three `TIMES` lanes: this week, this month, earlier). `timesOf()` finds them, also in typed entries that were never sorted (those have no `about`), by name. It counts how often something **came up**, never how often it was done, because "skipped soccer" is in there too: keep the words that way until entries can tell the two apart. Anything that matches `isRaw()` is counted, but its words stay hidden until they open that day. This week shines the most and the lanes get softer the longer ago it was (`lit`, `halo`), but never hard to see. Below the lights are only the small cards of one lane at a time (`state.worldPick`): tapping a lane or its name switches it, tapping a card or a light unfolds that one, and only "Open this day" leaves the page. In the `person` drawing the bones of an arm keep their length and turn at the shoulder and the elbow (elbow first): never move a hand on its own and let the elbow follow, because then it flips.
- No `||=` or `??=` for the same reason as below: older iPhones stop reading the whole script.
- No regular expressions with `(?<=` or `(?<!`: older iPhones can't read them, and then the whole app doesn't start.
- Questions about who someone is: one per talk, at most once a day plus the night rundown, three tries, and never after "Don't ask". Don't make it ask more than that.
- **Coming back to it** (`state.loops`, storage key `loops`): while sorting, the model may keep one unfinished thing with a question for after it happened (`COME_BACK`). `loopDue()` decides if it shows, in the place of the invitations. The rules are on purpose, so never loosen them: one a day, two tries and then never again, always with "Let it go", not between 9 pm and 4 am, nothing on a day (or the day after) with something heavy in it, and never anything that matches `HEAVY` or `IN_CRISIS`. Loops are never deleted, only given a `done`, so a restore can't ask twice. Deleting an entry also clears what was kept from it (`forgetLoops()`). `answer` and `from` link what someone expected to what really happened: keep both. Voice setup has a switch for it.
- Privacy: keep `mip_opt_out` and `redact_usage` on every Deepgram request. Voice keys live in the `voice` storage key and must never reach `buildSyncPayload()`. Only its `names` and `about` go into the backup. Recordings stay in IndexedDB only until they are written down. Names and relations from Your world go to the voice services, but what Jiya has learned about someone (`notes`) doesn't. The Voice setup card must say what is sent.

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
