# AI testers and replay tests

Tests for VAMO that run on [mobile-agent-testers](https://github.com/pierridotite/mobile-agent-testers):
Claude agents use the app on Android emulators and iOS Simulators, on GitHub's runners.

- `personas.json`: 8 testers (6 Android, 2 iOS), each with a phone, text size and goal.
- `briefs/`: what they test. `vamo.md` first use, `vamo-share.md` sharing a Reel into the app,
  `vamo-errors.md` bad links, no engine and offline, `vamo-visual.md` layout.
- `install.mjs`: holds the 13 replay tests (fixed paths, no AI) and copies everything into the testers repo.

All of it uses the offline demo mode, so it needs no engine, account or API key in the app.

## Set up once

The testers live in their own repo. These steps create a public repo and ask for your Claude sign-in,
so run them yourself, from the folder that should hold it:

```powershell
gh repo create vamo-testers --public --template pierridotite/mobile-agent-testers --clone
cd vamo-testers
powershell -ExecutionPolicy Bypass -File .\setup.ps1
node D:\CONNECT\travel-ai\mobile\agent-tests\install.mjs .
git add personas.json briefs traces; git commit -m "Add VAMO tests"; git push
```

Run the last two lines again after changing anything in this folder.

## Run

Start with the replay tests. They use no Claude credit and prove that the app builds:

```powershell
gh workflow run agent-testers.yml -f source_repo=25Pradnyesh/Travel-AI- -f ref=ui-redesign -f app_dir=mobile -f app_id=com.travelai.mobile -f ios_personas=none -f android_personas=asha -f replay_traces=traces/vamo -f replay_times=2
```

Then the agents. They use Claude credit: about $0.27 each in the tool's own published runs, at most $3.

```powershell
gh workflow run agent-testers.yml -f source_repo=25Pradnyesh/Travel-AI- -f ref=ui-redesign -f app_dir=mobile -f app_id=com.travelai.mobile -f ios_personas=none -f android_personas=asha -f brief=briefs/vamo-share.md
```

| Brief | Testers |
|---|---|
| `briefs/vamo-share.md` | `asha` |
| `briefs/vamo.md` | `asha,rohan,tomas,yusuf`, iOS `leo` |
| `briefs/vamo-visual.md` | `meera,kavya,tomas`, iOS `emma` |
| `briefs/vamo-errors.md` | `rohan` |

Read the reports with `bash scripts/collect.sh <run id>` in the testers repo.

## Only a real phone can check

In order of risk:

1. Share a Reel from the Instagram app: VAMO is in the share list and starts on that Reel.
2. Share a second Reel while the first is being analysed: the second replaces it, and Back goes home.
3. Share card: the picture that reaches Instagram Stories has the photo, name and VAMO mark.
4. Google and Apple sign-in (needs a Supabase project).
5. Map screen: "Maps aren't set up in this build" without a key, tiles and pins with one.
6. Launch animation is smooth, with no jump from the splash screen.
7. Haptics on save, on a result and on errors.
8. Gestures: Back swipe on every screen, dragging the map's bottom sheet.
