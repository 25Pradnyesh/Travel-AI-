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

Files are in `marketing/instagram/`. Change the wording in `build.py` there and run it to redraw them. Add the bio link before posting, because the posts point to it. Post in this order, then pin all three.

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

It suggests going from September to November and staying 3 to 5 days.

These are estimates from national price levels, not live prices. Flights, visas and insurance are extra.

Save this for when you plan your Jeju trip.

#jejuisland #koreatravel #travelbudget #tripplanning
```

Alt text for slide 1:

```text
Sunrise behind Seongsan Ilchulbong, a flat-topped volcanic crater by the sea on Jeju Island. Text: What a day in Jeju costs.
```

## Stories and highlights

Post the stories from the phone app, then save each group as a highlight. In a new highlight, choose Edit cover and pick the matching file from `highlight-covers/`.

| Highlight | Stories | Sticker |
| --- | --- | --- |
| How it works | `how-it-works-1` to `3` | none |
| Waitlist | `waitlist-1` | Link: `https://vamo-xi.vercel.app/waitlist`, placed in the lower half |
| Questions | `questions-1` to `3` | Question box on the last one: "What else do you want to know?" |

## Checks before posting

- Don't post the full app recording. It shows another creator's reel, and temperatures for Jeju that look too low.
- Ask a creator before showing their reel.
- Don't state a price, launch date, rating or user count.
