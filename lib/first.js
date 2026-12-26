'use strict';
// What setup offers a project: first rules, and the drawing of how a step is made.

/** id, the rule itself, and whether setup recommends it. The first sentence is the rule, the rest is why. */
const RULES = [
  { id: 'try', best: true, text: '**Try it before you say it works.** Run it, look at it, and say plainly what was not tried. "Should work" is how legends about bugs begin.' },
  { id: 'small', best: true, text: '**One thing per commit,** with a first line that a friend would understand. No sweeping rewrites on the side.' },
  { id: 'ask', best: true, text: '**Ask before anything that cannot be taken back** or that others will see: pushes, uploads, deleting what somebody made.' },
  { id: 'keys', best: true, text: '**Keys and passwords never go into the code,** a commit or the chat. Found one? Say where it is, never what it is.' },
  { id: 'data', best: true, text: '**Never test on real data.** Use a copy or something made up.' },
  { id: 'stuck', best: true, text: '**Stop after two failed repairs of the same fault** and say what is known. The third guess is never the good one.' },
  { id: 'packages', best: false, text: '**No new package without asking.** It brings friends.' },
  { id: 'questions', best: false, text: '**A question comes with its options,** the recommended one first, and can be understood without reading back.' },
  { id: 'short', best: false, text: '**Answer first, then the reason.** Short plain sentences, no pep talk, no recap.' },
  { id: 'notes', best: false, text: '**Write down what a new session must know:** what was decided and why, and what is left. Not what the code already says.' },
];

const RULES_HEAD = `# Rules

Read at the start of every session, through a line in CLAUDE.md. Change them freely: this is the place to correct Claude for good.

`;

/** The drawing for the page. Only what was switched on stands in it. */
function flow({ ask, never, secrets, steps, notes }) {
  const guards = [ask && 'asks before a push, an upload or a wipe', never?.length && 'keeps out of the folders you named', secrets && 'no commit with a key in it'].filter(Boolean);
  return {
    guard: { name: guards.length ? 'Guards, always on' : 'No guards', line: guards.join(' · ') || 'setup can switch them on' },
    steps: [
      { name: 'You choose the step', kind: 'you', lines: ['one small thing'] },
      { name: 'The session starts', lines: ['the rules below are read', ...(notes ? ['and where we stopped'] : [])] },
      { name: 'Build', lines: ['a small change'] },
      { name: 'Check', lines: ['{checks}'], back: 3, backLabel: 'a check fails' },
      { name: 'Try it', lines: ['the real thing, not only its tests', 'what was not tried is said'], back: 3, backLabel: 'it does not work yet' },
      { name: 'Commit', lines: ['one thing, a plain first line'] },
      { name: 'Save', lines: [notes ? 'notes: what is done, what is left' : 'nothing is left uncommitted', 'then the session can be cleared'] },
    ],
    again: 'you read the change; next step',
    strips: [
      { name: 'You can follow it in', kind: 'out', items: [{ name: 'This page' }, ...(steps ? [{ name: 'The band above the chat' }] : [])] },
      { name: 'When you ask for it', items: [{ name: 'Security check' }] },
    ],
  };
}

module.exports = { RULES, RULES_HEAD, flow };
