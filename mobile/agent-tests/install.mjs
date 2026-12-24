// Copies VAMO's testers, briefs and replay tests into a clone of a mobile-agent-testers repo.
// Usage: node mobile/agent-tests/install.mjs <path to the testers repo>
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ID = 'com.travelai.mobile';
const VERSION = 'App version 1.0.0. Tap 5 times to toggle demo mode.';
const LAUNCH = 'VAMO. Drop a reel. Find the place.';
const HOME = 'DEMO DESTINATIONS (OFFLINE)';
const COLOSSEUM = 'Colosseum, Colosseo, Piazza del Colosseo, Celio, Municipio Roma I, Roma, Roma Capitale, Lazio, 00184, Italia';
const TREVI = 'Trevi Fountain, Fontana di Trevi, Piazza di Trevi, Trevi, Municipio Roma I, Roma, Roma Capitale, Lazio, 00187, Italia';

// A step is [action, ...checks]. A check is a text that must show, or not('text').
const not = (text) => ({ kind: 'notVisible', target: { text } });
const tap = (text) => ({ kind: 'tapOn', target: { text } });
const scrollTo = (text) => ({ kind: 'scrollUntilVisible', target: { text } });
const type = (text) => ({ kind: 'inputText', text });
const launch = (clearState) => ({ kind: 'launchApp', appId: APP_ID, clearState });
const back = { kind: 'pressKey', key: 'Back' };

// The launch layer takes every tap until it is gone.
const open = [launch(true), 'Drop a reel.', not(LAUNCH)];
const toggleDemo = [
  [tap('Profile and settings'), 'Go back to main view'],
  [scrollTo(VERSION)],
  ...Array.from({ length: 5 }, () => [tap(VERSION)]),
];
const demo = [open, ...toggleDemo, [back, HOME]];
const result = (place) => [tap(`Run demo scenario for ${place}`), 'Demo data · Sample output', place];
const save = (place) => [
  [tap('Save to my places'), `Saved ${place}. Close`],
  [tap(`Saved ${place}. Close`), 'Remove from saved places'],
];

const TESTS = {
  'demo-jeju': ['See a result for Jeju Island.', ...demo, result('Jeju Island')],
  'demo-rome': ['See a result for Rome.', ...demo, result('Rome')],
  'demo-kyoto': ['See a result for Kyoto.', ...demo, result('Kyoto')],
  'demo-any-link': ['Run the demo from a pasted link.', ...demo,
    [tap('Instagram Reel link input')],
    [type('demo'), 'Analyze reel'],
    [tap('Analyze reel'), 'Demo data · Sample output']],
  'cancel-analysis': ['Stop an analysis and land on home.', ...demo,
    [tap('Run demo scenario for Rome'), 'Finding your place.'],
    [tap('Cancel reel analysis'), HOME, not('Demo data · Sample output')]],
  'save-survives-relaunch': ['Save Rome, close the app, and find it again.', ...demo, result('Rome'), ...save('Rome'),
    [launch(false), HOME, not(LAUNCH)],
    [tap('Saved Places Tab'), '1 SAVED PLACE']],
  'unsave': ['Change my mind about a saved place.', ...demo, result('Rome'), ...save('Rome'),
    [tap('Remove from saved places'), 'Save to my places']],
  'demo-saves-stay-in-demo': ['Demo places never mix with real ones.', ...demo, result('Rome'), ...save('Rome'),
    [back, HOME], ...toggleDemo,
    [back, 'Try sample reel link'],
    [tap('Saved Places Tab'), 'Your locker is waiting.', not('1 SAVED PLACE')]],
  'share-card': ['Open and close the story card.', ...demo, result('Rome'),
    [tap('Share destination dossier'), 'Story card: Rome, Italy. Found with VAMO.', 'Share story card'],
    [tap('Close'), 'Save to my places', not('Share story card')]],
  'nearby-filter-and-detail': ['Filter nearby places and open one.', ...demo, result('Rome'),
    [scrollTo('Filter by Ancient Amphitheatre, 1 places')],
    [tap('Filter by Ancient Amphitheatre, 1 places'), not(TREVI)],
    [tap('Filter by All, 5 places')],
    [scrollTo(COLOSSEUM)],
    [tap(COLOSSEUM), 'View location on exploration map'],
    [back, 'Save to my places']],
  // For builds without GOOGLE_MAPS_ANDROID_API_KEY. With a key this test must be deleted.
  'map-without-key': ['Open the map in a build with no map key.', ...demo, result('Rome'),
    [tap('Open interactive map'), "Maps aren't set up in this build", 'Back to results'],
    [tap('Back to results'), 'Save to my places']],
  'link-not-a-link': ['Type something that is not a link.', open,
    [tap('Instagram Reel link input')],
    [type('hello'), 'Analyze reel'],
    [tap('Analyze reel'), 'Enter a valid public Instagram Reel or Post URL.']],
  'link-to-a-profile': ['Paste a profile instead of a Reel.', open,
    [tap('Instagram Reel link input')],
    [type('instagram.com/natgeo'), 'Analyze reel'],
    [tap('Analyze reel'), 'Please provide a direct Reel or Post link, not a user profile.']],
};

const here = dirname(fileURLToPath(import.meta.url));
const repo = process.argv[2];
if (!repo || !existsSync(join(repo, 'scripts', 'replay_set.py'))) {
  console.error('Usage: node install.mjs <clone of your mobile-agent-testers repo>');
  process.exit(1);
}
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');

const ours = readJson(join(here, 'personas.json'));
const theirs = readJson(join(repo, 'personas.json')).filter((p) => !ours.some((o) => o.id === p.id));
writeJson(join(repo, 'personas.json'), [...theirs, ...ours]);
cpSync(join(here, 'briefs'), join(repo, 'briefs'), { recursive: true });

const { id, profile, locale } = ours[0];
const out = join(repo, 'traces', 'vamo', id);
mkdirSync(out, { recursive: true });
for (const [name, [goal, ...steps]] of Object.entries(TESTS)) {
  writeJson(join(out, `${name}.trace.json`), {
    schema: 'ecr.trace/0',
    id: `vamo-${name}`,
    adapter: { id: 'mobile-maestro' },
    persona: { id, profile, goal, locale },
    steps: steps.map(([action, ...checks], i) => ({
      id: `s${i + 1}`,
      action,
      checkpoints: checks.map((c, j) => ({
        id: `s${i + 1}-c${j + 1}`,
        check: typeof c === 'string' ? { kind: 'visible', target: { text: c } } : c,
      })),
    })),
    provenance: { exploredAt: '2026-12-22T00:00:00.000Z', agent: "written by hand from VAMO's source" },
  });
}
console.log(`Added ${ours.length} testers, 4 briefs and ${Object.keys(TESTS).length} replay tests to ${repo}`);
