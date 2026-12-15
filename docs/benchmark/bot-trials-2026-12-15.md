# Instagram bot trials: 13 Reels, 15 Dec 2026

## How it was run

Each trial is one Reel sent to the bot as a signed Instagram webhook message ("where is this?? <link>?igsh=…"). The message went through the bot's real webhook code and the real engine running locally, using its default free OpenStreetMap lookup, with Gemini on.

When the bot answered with a place card, the trial continued like a new user would:
1. Tap **Connect VAMO**.
2. Sign in, through the link function.
3. Tap **Save to VAMO**.
4. Tap Save again.

Two parts were stand-ins:
- **Instagram's send API:** replies were captured instead of delivered.
- **The database:** held in memory with the same rules. The SQL itself is tested on real Postgres in `db_test.ts`.

The Reels come from the engine benchmark (`engine/tests/benchmark/dataset.json`), and each has a known answer. The mix:
- 9 Reels where the place is in the caption, on-screen text or speech;
- 1 Reel that shows several places;
- 1 Reel that is newer than the benchmark;
- 2 Reels with no place in them.

Every answer was checked by hand. The benchmark's own grader passed some of the wrong answers below (see finding 3).

Re-run with `supabase/functions/instagram-webhook/trials.ts`; the command is in its header.

## Results

| # | Reel is about | Bot replied | Verdict | Time |
|---|---|---|---|---|
| 1 | Varenna, Lake Como, Italy | Lake Como, **New Jersey**, US | **Wrong place**, shown at 85% "high" confidence | 14 s |
| 3 | Chennai, India (on-screen text) | Chennai, Tamil Nadu, India | Right | 10 s |
| 4 | Austria (speech only) | Austria | Right, but only the country | 67 s |
| 6 | Itoya stationery shop, Ginza, Tokyo | Itoya, **Nagasaki**, Japan | **Wrong city**, 98% | 14 s |
| 11 | Monument Valley, Arizona | Monument Valley, Arizona, US (with photo) | Right | 10 s |
| 16 | Castle Combe, England | "I couldn't identify the place confidently" | Missed | 17 s |
| 20 | Matera, Italy | Matera, Basilicate, Italy | Right | 12 s |
| 28 | Lake Louise, Canada | Lake Louise, **Alaska**, US | **Wrong country**, 97% | 13 s |
| 46 | 7 national parks in Utah | "Places", **Rhode Island**, US | **Wrong**: the word "places" was looked up as a place name, 96% | 13 s |
| 57 | Paisupok Lake, Indonesia | Banggai Islands, Central Sulawesi (with photo) | Right area, not the lake | 16 s |
| 58 | San Juan de Gaztelugatxe, Spain | "I couldn't identify the place confidently" | Missed | 13 s |
| 2 | No place (personal video) | "I couldn't identify the place confidently" | Right | 10 s |
| 56 | No place (video-editing tutorial) | "I couldn't identify the place confidently" | Right | 9 s |

### The bot itself: works

- Every message got a reply. "Finding the place..." came back in under 0.1 s.
- All 9 place cards completed the whole path: Connect VAMO, sign in, Save. Each one gave "Saved to VAMO", and every second tap gave "Already saved to VAMO".
- No errors, and no trial reached the bot's 90 s limit on the engine.
- Supabase allows 150 s per bot run on the free plan.

### Finding the place: needs work

- **Right place:** 4 of 11 Reels that have a place, plus 1 in the right area.
- **Wrong place, shown with 85–98% confidence:** 4.
- **Missed:** 2.
- **"No place" Reels:** 2 of 2 correctly answered with no place.
- **Speed:** typically 13 s. The slowest was 67 s, for the Reel where the place is only spoken.
- **Photos:** only 2 of the 9 cards had one.

A confidently wrong card is the worst outcome. The user may save a lake in New Jersey and go to plan a trip there.

## Where it needs improvement, most important first

1. **Places that share a name end up in the wrong country** (engine). The evidence is in the engine log.
   - For Lake Louise, OpenStreetMap offered the Alaska, Australia and Canada matches. The engine scored Alaska highest, even though the caption also said "rockies".
   - For Lake Como, the Reel's own hashtags were #lakecomoitaly and #italytravel, yet the New Jersey lake won.
   - For Itoya, "Ginza" and "Tokyo" were both found and ignored when choosing which Itoya.
   - Common words get looked up as place names: "Places, Rhode Island" scored 96%, ahead of Bryce Canyon, Capitol Reef and Canyonlands, which were also found.
   - Gemini's double-check is skipped whenever the caption looks confident, and that is exactly when these slipped through.
   - **Fix:**
     - prefer the match that agrees with the Reel's other clues (country words, hashtags, the other places it mentions);
     - always run the double-check when the same name exists in more than one country;
     - never look up common words such as "places" as place names.
2. **Clear captions still missed** (engine).
   - For Gaztelugatxe, the search text was garbled: "Gaztelugatxe officially San Juan de in Spain's Basque Country". It was never retried as just "Gaztelugatxe".
   - For Castle Combe, only hashtags such as #visitcotswolds were tried, and they were not split into words.
   - **Fix:** retry with the place name on its own, and split joined-up hashtags into words.
3. **The benchmark grader is too lenient.** It accepts an answer when the name matches, even if the country is wrong. Lake Como, New Jersey and Lake Louise, Alaska both passed, so the earlier "100%" overstates accuracy. **Fix:** when the expected answer names a country, the country must match too.
4. **Shared Reels may not be recognised** (bot). This can't be checked until a real Reel is shared to the account.
   - The most natural way to send a Reel is Instagram's Share button. Meta's docs list the shared-Reel type (`ig_reel`, with `url`, `title` and `reel_video_id`), but they don't say whether `url` is the Reel's instagram.com address.
   - The docs' only sample link is for a shared post, and it points to a Meta media server.
   - The bot only accepts instagram.com/reel/ addresses, so a shared Reel could get "Send me a Reel link" back.
   - **Check this first** with the Meta test account. Likely fix: analyse the shared Reel's caption (`title`) and video link directly.
5. **Most cards have no photo** (engine). Even Chennai and Matera came back with none.
6. **Smaller issues:**
   - "Open in Maps" opens openstreetmap.org in a browser, not a maps app.
   - The card repeats the country in its title and subtitle.
   - Some region names aren't in English ("Basilicate").
   - The engine limits each IP address to 60 analyses a minute, and all bot traffic arrives from Supabase's addresses. That's fine now, but worth knowing before a launch.

## After the place-matching fix (`129ebd1` on ui-redesign)

The same 13 Reels, the same bot, the same free OpenStreetMap lookup.

| # | Reel is about | Before | After | Time |
|---|---|---|---|---|
| 1 | Varenna, Lake Como, Italy | Lake Como, New Jersey | **Varenna, Lake Como, Italy** | 22 s |
| 6 | Itoya shop, Ginza, Tokyo | Itoya, Nagasaki | **Ginza, Tokyo, Japan** (right area, not the shop) | 13 s |
| 16 | Castle Combe, England | missed | **Castle Combe, England, UK** | 8 s |
| 28 | Lake Louise, Canada | Lake Louise, Alaska | **Banff, Alberta, Canada** (right area: Lake Louise is in Banff National Park) | 9 s |
| 46 | 7 national parks in Utah | "Places", Rhode Island | **Capitol Reef National Park, Utah** (one of the 7) | 7 s |
| 58 | San Juan de Gaztelugatxe, Spain | missed | **Gaztelugatxe, Basque Country, Spain** | 8 s |

Reels 3, 4, 11, 20 and 57 gave the same answer as before, and both "no place" Reels still said so.

| | Before | After |
|---|---|---|
| Right place | 4 | 8 |
| Right area | 1 | 3 |
| Confidently wrong | 4 | **0** |
| Missed | 2 | 0 |
| Cards with a photo | 2 of 9 | 5 of 11 |
| Typical time | 13 s | 9 s |
| Slowest | 67 s | 53 s (#4 again, speech only) |
| Save flow | 9 of 9 | 11 of 11 |

What changed: lakes and national parks are no longer thrown away before scoring; town lookups with no population ("Rockies Dam") are ignored; a place's real-world prominence now counts; hashtags lose "visit"/"travel" wrappers and joined words are split (#castlecombe); a name is retried alone when its qualifier blocks the search; and a place other clues in the same Reel landed near beats a lone namesake abroad. The benchmark grader now fails a right name in the wrong country, so the September-style "pass" for Lake Como, New Jersey can't happen again. By that stricter grader, #28 still counts as a miss: Banff is not Lake Louise.

Still open: the shop in #6 and the lake in #57 are too small for OpenStreetMap search; the speech-only Reel still takes 53 s.

## Compared with September

The September benchmark run (`results/stage10_baseline.json`) used Google Places. It found Varenna, Lake Como, Italy and Itoya, Ginza, Tokyo correctly; today's free-OpenStreetMap run got both wrong.

I tried to re-run the 6 failed Reels with Google Places, but Google rejected every call: the key's Google Cloud project has billing turned off. So the two lookups have not been compared on the same day. The photo-caching problem that led to the switch to OpenStreetMap was fixed in `35a9637`, so switching Google back on is now only a cost decision.

## Not tested

- Real delivery through Instagram: there is no Meta app yet.
- The live database: there is no Supabase project yet.
- Many users at once.
- The shared-Reel path (finding 4).
