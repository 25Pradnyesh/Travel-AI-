# Brief: VAMO when things go wrong

Read AGENT_BRIEF.md first: its tools, rules and report files apply. Follow these steps instead of
your persona's goal. Leave demo mode OFF until step 5.

1. Home, link field: try each of these and note the exact message: `hello`, `instagram.com/natgeo`,
   a story link, 300 characters of random text. Each needs a message that says what to do next.
2. Enter `https://www.instagram.com/reel/C8xyzExample1/` and analyse it. This build has no engine, so
   it must fail with a readable message, Try Again and a way home. Not a finding. A spinner that is
   still there after 3 minutes, a blank screen or a crash is a finding.
3. Android: `adb shell cmd connectivity airplane-mode enable`. The app must say it is offline and
   still let you look at Saved. Then `... airplane-mode disable`: the notice must go away.
4. Cancel an analysis halfway, start it again, cancel with the phone's Back. You must land on home
   each time, and no result may open later by itself.
5. Turn on demo mode (briefs/vamo.md says how). Save a place, turn demo mode off the same way, and
   open Saved: the demo place must be gone. Turn it on again: it must be back.
6. Leave the app during an analysis for 10 seconds (Home key), then return to it.
