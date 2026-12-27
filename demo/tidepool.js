'use strict';
// Tidepool does not exist. It is a made-up tide and beach planner, so that the
// page can be shown without anybody's real project. Everything here is invented.

// A feature: its name, its folder, its first and last day (counted from the
// start), and its commits in order. "!" opens a repair, "?" tests, "#" notes.
// Text after " | " is the commit's longer message.
exports.features = [
  { name: 'Tides', dir: 'src/tides', from: 0, to: 225, commits: [
    'a page that says when the water comes | One harbour, one day, two highs and two lows. It is ugly and it is right.',
    'read a year of tides from one small file',
    'draw the day as a curve | The curve is a cosine between each high and low, which is within two centimetres of the harbour’s own table.',
    'a dot on the curve for now',
    '! the dot no longer runs backwards after midnight',
    'heights in feet for those who insist',
    'the next low tide in large letters on top',
    '? the curve against a printed table of 30 days',
    'swipe to tomorrow, and back to regret',
    '! the summer clock moved every tide by an hour',
    'the whole week in one strip',
    'spring and neap tides marked',
    'the strip draws only the days in sight | A year in one strip was 700 curves. Now it is nine.',
    '! low tides below zero were drawn above the beach',
    'shade the hours when the rocks are dry',
    'work out the tides for places between two harbours',
    '? places between harbours, against five real ones',
    'the curve follows a finger and says the height',
    '! a finger off the curve crashed the page',
    'work out a day once and keep it',
  ] },
  { name: 'Map', dir: 'src/map', from: 9, to: 230, commits: [
    'a map with the first harbour on it',
    'forty harbours, each a pin',
    'pins become a number when they are close',
    '! the number said 1 for a while, which is just a pin',
    'pins are blue while the tide falls and green while it rises',
    'find the nearest beach | Uses the place of the phone once, on this phone, and does not keep it.',
    'rock pools drawn as small blobs',
    '? pins and their numbers at every zoom',
    '! the map forgot where it was after a tap on back',
    'a lighter map, a third of the size',
    'draw pins in one go | From 40 drawing calls a frame to 1.',
    'parking, toilets and ice cream',
    '! ice cream was listed under toilets',
    'dog beaches, by request of several dogs',
    'the water’s edge moves with the time slider',
    '! the slider flooded a car park that is on a cliff',
    'maps for dark mode',
  ] },
  { name: 'Beach planner', dir: 'src/planner', from: 28, to: 236, commits: [
    'pick a beach and a day, get the best two hours',
    'a score from the tide, the light and the wind',
    '# how the score is worked out, in plain words',
    '! a storm got 9 out of 10 because the tide was lovely',
    'say why a day scores low',
    'bring the children: no steep paths',
    '? the score on fourteen days that we know were bad',
    'a list to pack, with towels at the top',
    'save a plan',
    'move a plan when the forecast turns',
    '! two plans on one day fought over the same towel list',
    'suggest the next good weekend',
    'plans for a group, with who brings what',
    '! the group list forgot whoever joined last',
    'leave-home time, with the drive',
    'score a whole month at once | The month took 1.9 s. The slow part was asking for the same sunrise 31 times.',
  ] },
  { name: 'Weather', dir: 'src/weather', from: 41, to: 210, commits: [
    'wind and sun beside the tide',
    'waves, from the sea forecast',
    '! rain was shown in inches per fortnight',
    'keep the last forecast for an hour',
    'warn about lightning in red',
    '? what we show when the forecast does not answer',
    'say how old the forecast is',
    'water temperature, with an honest word for it | Below 14 degrees it says “brave”.',
    '! sunset was missing in the far north, where there is none',
    'a second forecast when the first one is down',
    'ask for the forecast once for beaches close together',
    'fog, as a warning and not as a mood',
  ] },
  { name: 'Alerts', dir: 'src/alerts', from: 62, to: 215, commits: [
    'tell me an hour before low tide',
    'choose how long before',
    '! alerts at 3 in the morning, sorry everyone',
    'quiet hours, on from the start',
    'an alert when a planned day turns bad',
    '? alerts across the change to summer time',
    '! the same alert came twice after a restart',
    'one alert a day at most, unless there is lightning',
    'an alert that says what to do, not only what is wrong',
    'turn an alert off from the alert',
  ] },
  { name: 'Creatures', dir: 'src/creatures', from: 88, to: 238, commits: [
    'what lives in this pool: the first 30 animals',
    'a card for each animal, with its size beside a thumb',
    'crabs, all of them',
    '! the hermit crab was filed under shells, which is fair but wrong',
    'mark an animal as seen',
    'a page of what you have seen this year',
    '# where the facts about each animal come from',
    'which animals come out at which tide',
    '? every animal has a picture and a source',
    'look, do not poke: a note on every card',
    '! the anemone’s picture was a cupcake',
    'animals by colour, for people who are four',
    'the animals of a beach on its page',
    'load a picture when its card comes in sight',
  ] },
  { name: 'Photo log', dir: 'src/photos', from: 121, to: 232, commits: [
    'add a photo to a day at the beach',
    'the tide at the time of the photo, written under it',
    '! photos stood on their side',
    'take the place out of a photo before it is shared',
    'a year on one page',
    '? the place is gone from every kind of photo',
    'photos stay on the phone',
    '! a large photo filled the memory',
    'make small copies in the background',
    'find photos by animal',
  ] },
  { name: 'Offline', dir: 'src/offline', from: 104, to: 205, commits: [
    'tides without a connection | Most rock pools have no signal. This should have been first.',
    'keep the map of the beaches you starred',
    '! an old forecast looked like a new one without a connection',
    'say what is missing instead of a blank page',
    '? the whole app with the network off',
    'send what was waiting when the connection is back',
    '! what was waiting was sent twice',
    'clear old maps when the phone is full',
  ] },
  { name: 'Sharing', dir: 'src/sharing', from: 140, to: 226, commits: [
    'send a plan as a link',
    'a picture of the tide curve for the group chat',
    '! the link opened the wrong Tuesday',
    'add a plan to the calendar',
    '? links from old versions still open',
    'a link works without the app',
    'stop sharing a plan',
  ] },
  { name: 'Settings', dir: 'src/settings', from: 34, to: 200, commits: [
    'metres or feet, once and for all',
    'dark mode, for people who plan at night',
    '! dark mode had dark letters',
    'choose a home beach',
    'larger letters',
    'every button can be reached with the keyboard',
    '? colours are strong enough in both modes',
    'settings that nobody changed are gone',
    'export everything in one file',
  ] },
  { name: 'Website', dir: 'site', from: 70, to: 220, commits: [
    'a page with one picture and one button',
    'the tide of today on the front page',
    '! the button went to a page that did not exist',
    'questions people really asked',
    '# what we store about you: a short page, because it is little',
    'load in half the time without the big font',
    'pictures of version 1.0',
    'a page for each beach, for people who search',
  ] },
  { name: 'Tests and tools', dir: 'tools', from: 4, to: 234, commits: [
    'run the tests before every commit',
    'a made-up harbour for the tests, with very tidy tides',
    '? the made-up harbour itself',
    'measure start-up, scrolling and size of every release',
    '! the tests passed when there were none',
    'a script that makes the tide files',
    'check the text of the app for typing errors',
    'refuse a commit that holds a key',
    'build the app twice as fast',
    '! the measuring counted the first start, which is always slow',
  ] },
  { name: 'Plans and notes', dir: 'docs', from: 1, to: 240, commits: [
    '# what Tidepool is, on one page',
    '# the plan for the first version',
    '# why the map comes from two places',
    '# ideas from the beach clean-up day',
    '# what testers said about version 0.3',
    '# the plan until 1.0',
    '# no accounts: written down so that we do not change our minds',
    '# how a day is worked out, with a drawing',
    '# what we learned from the summer-time fault',
    '# the plan after 1.0',
    '# research: boats, or not (not)',
    '# steps for a release',
  ] },
];

// Small commits that come after a larger one, in every feature.
exports.after = [
  '! the same on a small phone', '! the last change broke the old phones', '! one pixel to the left', '! two pixels to the right, sorry',
  '! the button could be pressed twice', '! long names of beaches ran off the edge', '! it blinked once at the start', '! the wrong word for one',
  '! nothing happened with gloves on', '! an empty list looked like a fault',
  '? the case from yesterday', '? with no data at all', '? on the last day of the month', '? with a very long name',
  'shorter words', 'larger buttons, for cold fingers', 'less movement for those who asked for less', 'colours that can be told apart in the sun',
  'the same in half the code', 'names that say what things are', 'say it when it takes longer', 'the empty page says what to do first',
  'keep the place when turning the phone', 'an undo', 'works with one hand', 'take out what nobody used',
];

// Day, version, what is said.
exports.releases = [
  [26, '0.1.0', 'one harbour, for the brave'],
  [54, '0.2.0', 'a map and a planner'],
  [83, '0.3.0', 'alerts, and an apology for them'],
  [112, '0.4.0', 'what lives in the pool'],
  [139, '0.5.0', 'works without a connection'],
  [163, '1.0.0', 'the one for everybody'],
  [171, '1.0.1', 'the right Tuesday'],
  [199, '1.1.0', 'photos'],
  [224, '1.2.0', 'plans for a group'],
];

exports.branches = [
  { name: 'boats', day: 176, commits: ['Boats: a try at depth for small boats', 'Boats: warn when the harbour is too shallow', 'Boats: parked, see the plan'] },
  { name: 'tide-sounds', day: 229, commits: ['Tide sounds: a wave you can hear when the tide turns', 'Tide sounds: not at night'] },
];

// Per release: start-up in s, scrolling the week in ms, memory in MB, size in MB.
exports.measured = {
  '0.1.0': [0.9, 14, 61, 3.1],
  '0.2.0': [1.6, 22, 118, 7.4],
  '0.3.0': [1.7, 24, 124, 7.9],
  '0.4.0': [2.4, 31, 171, 18.6],
  '0.5.0': [2.1, 19, 160, 19.2],
  '1.0.0': [1.4, 11, 132, 12.8],
  '1.0.1': [1.4, 11, 133, 12.8],
  '1.1.0': [1.7, 12, 188, 14.1],
  '1.2.0': [1.2, 9, 139, 13.6],
};

exports.config = {
  name: 'Tidepool',
  app: ['src/'],
  measurements: {
    start: { name: 'Start until the tide shows', unit: 's', better: 'down', stray: 0.03, what: 'The average of five starts, after a first one that does not count.' },
    scroll: { name: 'Scroll the week', unit: 'ms', better: 'down', stray: 0.05, what: 'The slowest picture while the week strip moves. Above 16 it can be seen.' },
    memory: { name: 'Memory at rest', unit: 'MB', better: 'down', stray: 0.03, what: 'With the map open and nobody touching it.' },
    size: { name: 'Size of the download', unit: 'MB', better: 'down', stray: 0.01, what: 'What a phone has to fetch.' },
  },
  checks: ['types', 'lint', 'tests', 'secret scan', { name: 'on a real phone', slow: true }],
  rules: [
    { name: 'Tidepool', about: 'Read at the start of every session.', file: 'CLAUDE.md', heading: '## Rules' },
    { name: 'Working together', about: 'How we go about it.', file: 'CLAUDE.md', heading: '## Working together' },
    { name: 'Release day', about: 'Only when a version goes out.', file: 'docs/release.md', heading: '## Steps' },
  ],
};

exports.flow = {
  guard: { name: 'Guards, always on', line: 'refuses or asks first: keys in the code, pushes, uploads, anything in the real photo folder' },
  steps: [
    { name: 'You choose the step', kind: 'you', lines: ['one small thing', 'from the plan or a new idea'] },
    { name: 'The session starts', lines: ['the rules below are read', 'and where we stopped'] },
    { name: 'Build', lines: ['a small change', 'no new packages without asking'] },
    { name: 'Check', lines: ['{checks}'], back: 3, backLabel: 'a check fails' },
    { name: 'Try it on a phone', lines: ['a real one, with wet hands', 'what was not tried is written down'], back: 3, backLabel: 'it does not work yet' },
    { name: 'Commit', lines: ['one thing, a plain first line', 'this page is written again'] },
    { name: 'Measure', lines: ['when the app itself changed', 'slower twice: find out why'] },
    { name: 'Save', lines: ['plan, notes, what is left', 'then the session can be cleared'] },
  ],
  again: 'you read the change; next step',
  strips: [
    { name: 'You can follow it in', kind: 'out', items: [{ name: 'This page' }, { name: 'The band above the chat' }] },
    { name: 'When you ask for it', items: [{ name: 'Security check' }, { name: 'A release', then: true }, { name: 'Your go-ahead', kind: 'you', then: true }, { name: 'Upload' }] },
    { name: 'Planned, not built', kind: 'later', items: [{ name: 'Test by seagull' }] },
  ],
};

exports.claude = `# Tidepool

A tide and beach planner. It does not exist: it is the made-up project of the history page.

## Rules

- **The tide is never a guess.** A height that is not known is shown as not known. Somebody will stand on that rock.
- **Nothing leaves the phone** unless a person sends it. No accounts, no counting of visitors.
- **Works without a connection.** Rock pools have no signal. Every new page says what it does with the network off.
- **Safety before charm.** Lightning, fog and a rising tide are said first and in plain words; jokes come after.
- No new package without asking. The last one brought 41 friends.
- **Photos lose their place before they are shared**, always, without a setting for it.

## Working together

- One thing per commit, with a first line that a friend would understand.
- **Try it before you say it works.** On a phone, outside if possible. Say what was not tried.
- **Ask before anything that cannot be taken back:** uploads, pushes, deleting what a user made.
- Stop after two failed repairs of the same fault and say what you know. The third guess is never the good one.
`;

exports.release = `# A release

## Steps

- All checks pass, the slow ones too.
- **Measure and compare with the last version.** Slower by a tenth: find out why first.
- Write what is new in words for people at a beach.
- **A person says yes.** Then the upload, not before.
- Look at the live page once, on a phone.
`;
