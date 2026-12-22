# Instagram profile text

Live on [@heyvamo](https://www.instagram.com/heyvamo/) since 2026-12-22: name, bio, contact email and a Business profile. Still to do in the phone app: the link.

## Profile

**Name** (searchable; Instagram limits how often you can change it)

```text
VAMO | Find Reel Locations
```

**Bio** (150 characters at most)

```text
Drop a reel. Find the place. 📍
Where it was filmed, when to go, what a day costs.
Not out yet. Join the waitlist 👇
```

**Link**

- URL: `https://vamo-xi.vercel.app/waitlist`
- Title: `Join the VAMO waitlist`

**Category:** `Product/service`, hidden on the profile. Instagram didn't offer `App page`. Avoid `Travel agency`, because VAMO doesn't sell trips.

**Contact email:** `heyvamo.app@gmail.com`

**Account type:** professional (Business or Creator). The DM bot can't connect to a personal account.

## Launch posts

Files are in `marketing/instagram/`. Change the wording in `build.py` there and run it to redraw them. Add the bio link before posting, because the posts point to it. Post 1 to 3 in this order, then pin those three. The dates are in [INSTAGRAM_PLAYBOOK.md](INSTAGRAM_PLAYBOOK.md).

### Post 1: what VAMO is (carousel)

Files: `1-what-vamo-is/1.jpg` to `8.jpg`

```text
Where was this reel filmed? If nobody in the comments knows, you're stuck.

This one is Múlafossur, a waterfall that drops into the sea by the village of Gásadalur in the Faroe Islands.

VAMO is an app we're building to answer that question. Paste the link to a public Instagram Reel, and it looks for the place and helps you plan the trip.

It isn't out yet, and it can get a place wrong. We'll let testers in a few at a time. Join the waitlist through the link in our bio.

Photos: Unsplash

#faroeislands #hiddenplaces #travelreels #travelplanning
```

Alt text for slide 1:

```text
Múlafossur waterfall falling from a cliff into the sea in the Faroe Islands, with a flat-topped mountain behind it. Text: Where was this filmed?
```

### Post 2: how it works (Reel)

File: `2-how-it-works/reel.mp4`. Cover: `2-how-it-works/cover.jpg`. The video has no sound, so pick a track from Instagram's library. Business accounts get a smaller library.

```text
How to find where an Instagram Reel was filmed: copy the link and paste it into VAMO.

It looks for clues in the caption, scenery, landmarks, on-screen text and speech, then finds a match on the map.

This reel was Jeju Island, South Korea. Its caption named the island, so it was an easy one. A reel with few clues is harder, and VAMO can get it wrong.

It's an early prototype. If you'd like to test it, join the waitlist through the link in our bio.

#jejuisland #southkoreatravel #traveltips #travelapp
```

### Post 3: what a day costs (carousel)

Files: `3-jeju-costs/1.jpg` to `7.jpg`

```text
What does a day in Jeju Island cost? We ran a reel through VAMO, and it gave us three answers.

Per person, with a room:

Budget: KRW 48,000, about ₹3,430
Mid-range: KRW 125,000, about ₹8,950
Comfortable: KRW 268,000, about ₹19,230

It'd go in autumn.

Don't treat these as live prices, because they're estimates from national price levels, and they leave out your flights, visas and insurance.

Save this for when you plan your Jeju trip.

#jejuisland #koreatravel #travelbudget #tripplanning
```

Alt text for slide 1:

```text
Sunrise behind Seongsan Ilchulbong, a flat-topped volcanic crater by the sea on Jeju Island. Text: What a day in Jeju costs.
```

### Post 4: guess the place (Reel)

File: `5-guess-the-place/reel.mp4`. Cover: `5-guess-the-place/cover.jpg`. No sound, so add a track.

```text
You have 10 seconds. Where is this? There's a clue halfway through.

Pause if you like. We won't know.

It's Geirangerfjord in Norway, and the falls are the Seven Sisters. If you got it before the clue, you're quicker than most of us.

We're building VAMO, an app that looks for the place in a public travel reel. More of these are coming.

Comment the second you got it.

Photo: Unsplash

#geirangerfjord #norway #guesstheplace #traveltrivia
```

### Post 5: find a reel's location yourself (carousel)

Files: `4-find-a-reel-location/1.jpg` to `8.jpg`

```text
Stop asking where it was filmed. Check these 5 things first.

1. The whole caption, the hashtags and the place tag.
2. The comments. Someone has usually asked.
3. Signs, number plates and the language on them.
4. An image search on a screenshot of a landmark.
5. Satellite view, to see if the coast and roads match.

It takes a while, which is why we're building VAMO to help find a reel location for you. It isn't out yet.

Save this for the next reel you can't place.

Photos: Unsplash

#traveltips #travelplanning #hiddenplaces #travelreels
```

Alt text for slide 1:

```text
Mountains in Ladakh reflected in still water, with two horses grazing on the bank. Text: Find where a reel was filmed.
```

### Two Reels to film yourself

Reels with a person in them did best among the accounts we checked (see [INSTAGRAM_PLAYBOOK.md](INSTAGRAM_PLAYBOOK.md)). A hand and a phone are enough if you don't want to show your face.

**Reel A: "How many have you saved?"** About 24 seconds. Change the numbers and places to your own real ones before you film.

| Say | On screen |
| --- | --- |
| I've saved {{40}} travel reels. | {{40}} SAVED |
| I can find {{3}} of them on a map. | {{3}} FOUND |
| This one? No idea. | Your Saved folder, with other people's names and faces blurred |
| This one's caption just says "{{paradise}}". | The next one, blurred |
| And this one says {{Faroe Islands, which is 18 islands}}. | The next one, blurred |
| So we're building VAMO. | The app |
| You paste the link, and it looks for the place. | Paste the link |
| It isn't out yet, and it still gets some wrong. | NOT OUT YET |
| How many have you saved? | HOW MANY HAVE YOU SAVED? |

The comment question is the only ask. Leave the waitlist to the caption.

**Reel B: "Me against our own app"** About 25 seconds with the timer. Use a reel you filmed, or one you have permission to show. Everything in {{brackets}} is an example, so replace it with what really happens.

| Say | On screen |
| --- | --- |
| No caption. No tag. Where's this? | WHERE'S THIS? |
| I get 10 seconds before our app has a go. | A 10-second timer |
| {{Red roofs, steep hills, and that's definitely the Atlantic.}} | Point at each clue |
| I'm saying {{Portugal}}. | YOUR GUESS |
| VAMO's turn. | The search screen |
| It says {{Madeira, so we're both sort of right}}. | The real answer |
| The person who filmed it says {{Funchal}}. | Who won |
| Where should we try next? | WHERE NEXT? |

Post what really happened, even if VAMO loses. A wrong answer is a good Reel.

### What else is in the demo video

The 27-second app recording is a thin source. It gave us posts 2 and 3, and there isn't a third post in it. Its reel, its result screen and its Jeju temperatures can't be used. For more clips, record VAMO working on a reel you filmed yourself. That one recording would cover Reel B, a carousel of the clues it used, and a story asking people to guess first.

## Stories and highlights

Post the stories from the phone app, then save each group as a highlight. In a new highlight, choose Edit cover and pick the matching file from `highlight-covers/`.

| Highlight | Stories | Sticker |
| --- | --- | --- |
| How it works | `how-it-works-1` to `3` | none |
| Waitlist | `waitlist-1` | Link: `https://vamo-xi.vercel.app/waitlist`, placed in the lower half |
| Questions | `questions-1` to `3` | Question box on the last one: "What else do you want to know?" |

## Checks before posting

- Don't post the full app recording or its Jeju result screen. The recording shows another creator's reel, the picture on the result screen has no known owner, and its Jeju temperatures look too low.
- Ask a creator before showing their reel.
- Don't state a price, launch date, rating or user count.
