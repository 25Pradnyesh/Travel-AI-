# Brief: sharing a Reel into VAMO (Android only)

Read AGENT_BRIEF.md first: its tools, rules and report files apply. Follow the steps below
instead of your persona's goal. On iOS, stop and report "not applicable": sharing is Android only.

Instagram is not on this phone. This command does what its Share button does:

    adb shell "am start -n com.travelai.mobile/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://www.instagram.com/reel/FIRSTreel01/'"

Turn on demo mode first (briefs/vamo.md says how), so that an analysis ends in about 6 seconds with
a sample place. The bottom of the processing screen shows which Reel is being analysed: that line is
how you tell the Reels apart. Take a screenshot after each step.

1. App open on the home screen: share FIRSTreel01. It must go straight to processing, then a result.
2. App open on a result: share SECONDreel2. It must start a new analysis. Back from the new result
   must lead to the home screen, not to the older result.
3. While an analysis runs: share two Reels 2 seconds apart, in one command:

       adb shell "am start -n com.travelai.mobile/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://www.instagram.com/reel/FIRSTreel01/'; sleep 2; am start -n com.travelai.mobile/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'https://www.instagram.com/reel/SECONDreel2/'"

   The processing screen must show SECONDreel2, one result must open, and Back must lead home.
4. App closed (`adb shell am force-stop com.travelai.mobile`): share FIRSTreel01. The app must open
   and analyse it once. Go home, then open the app from its icon: it must not analyse it again.
5. Text around the link: share `Look at this https://www.instagram.com/reel/THIRDreel03/?igsh=abc123 wow`.
   It must analyse THIRDreel03.
6. No Reel link: share `hello from a friend`. The home screen must say
   "That share had no Instagram Reel link. Paste one below."
7. The phone's own share sheet lists VAMO for text:

       adb shell am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT hello

In findings.json add `"share": {"1": "pass", "2": "fail", ...}` with one entry per step. A step that
does not do what is written above is a "major" issue; a crash is a "blocker".
