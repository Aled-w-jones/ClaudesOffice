// A pretend session, so you can look round the office before hooking a real one in. Uses the same events a real session sends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = '/demo/corner-shop';
const ID = 'demo-corner-shop';
const wait = s => new Promise(r => setTimeout(r, s * 1000));
let run = 0;

const C4 = {
  name: 'Corner Shop',
  context: {
    nodes: [
      { id: 'shopper', kind: 'person', name: 'Shopper', desc: 'Buys things online' },
      { id: 'staff', kind: 'person', name: 'Shop staff', desc: 'Pack orders, change prices' },
      { id: 'shop', kind: 'system', name: 'Corner Shop', desc: 'Sells and ships groceries', paths: [''] },
      { id: 'pay', kind: 'external', name: 'Card payments', desc: 'Takes the money' },
      { id: 'mail', kind: 'external', name: 'Email service', desc: 'Sends receipts' },
    ],
    links: [{ from: 'shopper', to: 'shop', label: 'orders from' }, { from: 'staff', to: 'shop', label: 'runs' }, { from: 'shop', to: 'pay', label: 'charges cards' }, { from: 'shop', to: 'mail', label: 'sends receipts' }],
  },
  containers: {
    nodes: [
      { id: 'web', kind: 'container', name: 'Web shop', tech: 'React', desc: 'What shoppers see', paths: ['web'] },
      { id: 'admin', kind: 'container', name: 'Staff admin', tech: 'React', desc: 'Orders and prices', paths: ['admin'] },
      { id: 'api', kind: 'container', name: 'API', tech: 'Node.js', desc: 'All the shop rules', paths: ['api'] },
      { id: 'worker', kind: 'container', name: 'Worker', tech: 'Node.js', desc: 'Receipts and stock', paths: ['worker'] },
      { id: 'db', kind: 'database', name: 'Database', tech: 'PostgreSQL', desc: 'Orders, stock, customers', paths: ['db'] },
    ],
    links: [{ from: 'web', to: 'api', label: 'JSON' }, { from: 'admin', to: 'api', label: 'JSON' }, { from: 'api', to: 'db', label: 'reads and writes' }, { from: 'api', to: 'worker', label: 'queues jobs' }, { from: 'worker', to: 'db', label: 'updates stock' }],
  },
  components: {
    of: 'API',
    nodes: [
      { id: 'checkout', kind: 'component', name: 'Checkout', desc: 'Totals and orders', paths: ['api/checkout'] },
      { id: 'points', kind: 'component', name: 'Points', desc: 'Loyalty card balance', paths: ['api/points'] },
      { id: 'catalogue', kind: 'component', name: 'Catalogue', desc: 'Products and prices', paths: ['api/catalogue'] },
      { id: 'accounts', kind: 'component', name: 'Accounts', desc: 'Sign in, addresses', paths: ['api/accounts'] },
      { id: 'payments', kind: 'component', name: 'Payments', desc: 'Talks to the card provider', paths: ['api/payments'] },
    ],
    links: [{ from: 'checkout', to: 'points', label: 'adds points' }, { from: 'checkout', to: 'catalogue', label: 'gets prices' }, { from: 'checkout', to: 'payments', label: 'charges' }, { from: 'points', to: 'accounts', label: 'finds the card' }],
  },
};

// ---- pretend screenshots: a few coloured boxes saved as real PNG files, so they travel the same road as real ones
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); let c = 0xffffffff; for (const b of body) c = CRC[(c ^ b) & 255] ^ (c >>> 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4); return out; };
export function picture(file, w, h, boxes) {
  const rows = Buffer.alloc((w * 3 + 1) * h, 255); for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0;
  for (const [x, y, bw, bh, color] of boxes) for (let j = Math.max(0, y); j < Math.min(h, y + bh); j++) for (let i = Math.max(0, x); i < Math.min(w, x + bw); i++) for (let k = 0; k < 3; k++) rows[j * (w * 3 + 1) + 1 + i * 3 + k] = parseInt(color.slice(k * 2, k * 2 + 2), 16);
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
  return file;
}
const PICS = path.join(os.tmpdir(), 'claudes-office-demo');
const lines = (x, y, w, n, gap = 26) => Array.from({ length: n }, (_, i) => [x, y + i * gap, i === n - 1 ? Math.round(w * 0.6) : w, 10, 'c4cfd0']);
const card = (x, y, w, h) => [[x, y, w, h, '2f8f5b'], [x + 24, y + 24, Math.round(w * 0.4), 16, 'e9f7ee'], [x + 24, y + h - 44, Math.round(w * 0.25), 22, 'f2b632']];
const pics = {
  before: () => picture(path.join(PICS, 'checkout-before.png'), 960, 600, [[0, 0, 960, 64, '1f4a4b'], [32, 22, 150, 20, 'f2b632'], ...lines(48, 120, 480, 5), ...lines(48, 290, 480, 5), [600, 110, 310, 330, 'eef3f2'], ...lines(626, 140, 250, 6, 34), [626, 380, 256, 40, 'ea6540']]),
  after: () => picture(path.join(PICS, 'checkout-with-card.png'), 960, 600, [[0, 0, 960, 64, '1f4a4b'], [32, 22, 150, 20, 'f2b632'], ...card(48, 104, 480, 150), ...lines(48, 300, 480, 8), [600, 110, 310, 330, 'eef3f2'], ...lines(626, 140, 250, 6, 34), [626, 380, 256, 40, 'ea6540']]),
  phone: () => picture(path.join(PICS, 'loyalty-card-phone.png'), 390, 760, [[0, 0, 390, 56, '1f4a4b'], [20, 18, 110, 20, 'f2b632'], ...card(20, 84, 350, 170), ...lines(20, 290, 350, 9), [20, 660, 350, 54, 'ea6540']]),
  staff: () => picture(path.join(PICS, 'staff-switch.png'), 960, 540, [[0, 0, 220, 540, '16393a'], ...lines(28, 90, 150, 6, 44), ...lines(270, 80, 600, 3), [270, 190, 90, 44, '37a970'], [318, 194, 36, 36, 'ffffff'], ...lines(390, 206, 420, 1), ...lines(270, 290, 620, 6)]),
};

const f = p => `${ROOT}/${p}`;
const bash = (description, command) => ['Bash', { command, description }];
const read = p => ['Read', { file_path: f(p) }];
const write = (p, content) => ['Write', { file_path: f(p), content }];
const edit = (p, old_string, new_string) => ['Edit', { file_path: f(p), old_string, new_string }];

const TEAM = [
  { type: 'Explore', job: 'Find how checkout totals work', brief: 'Read the checkout code and explain where the order total is worked out, and the safest place to add loyalty points.',
    steps: [['Grep', { pattern: 'orderTotal', path: f('api') }, 3], [...read('api/checkout/total.ts'), 4], [...read('api/checkout/discounts.ts'), 5], [...read('web/pages/checkout.tsx'), 4]], says: 'Totals are worked out in one place, which makes this easier.', result: 'The total is worked out in api/checkout/total.ts, after discounts and before tax. Points should be added right after the payment succeeds, so refunds stay simple.' },
  { type: 'Plan', job: 'Plan the loyalty card data', brief: 'Decide what we store for a loyalty card and how points are earned and spent.',
    steps: [[...read('db/schema.sql'), 4], [...read('api/accounts/customer.ts'), 5], ['WebSearch', { query: 'loyalty points ledger table design' }, 5], [...write('docs/loyalty-plan.md', '# Loyalty card\n\nKeep a ledger, not a running total.\nOne row each time points are earned or spent.'), 6]], says: 'A ledger is safer than a single balance, because every change can be checked later.', result: 'Plan written to docs/loyalty-plan.md. One points_ledger table, one row per change, balance worked out from the rows.' },
  { type: 'general-purpose', job: 'Build the points service', brief: 'Create api/points: earn points, spend points and get the balance, using the ledger table.',
    steps: [[...read('docs/loyalty-plan.md'), 3], [...write('api/points/ledger.ts', 'export async function earn(card: string, pence: number) {\n  const points = Math.floor(pence / 100);\n  return addRow(card, points);\n}'), 8], [...write('api/points/index.ts', 'router.get("/points/:card", balance);\nrouter.post("/points/spend", spend);'), 7], [...bash('Run the type checker', 'npx tsc --noEmit -p api'), 6], [...edit('api/checkout/total.ts', 'return total;', 'return total - pointsValue(basket);'), 6]], says: 'I will round down, so nobody earns a point they have not paid for.', result: 'api/points can earn, spend and show a balance. Checkout now takes the value of spent points off the total.' },
  { type: 'general-purpose', job: 'Add the loyalty card to checkout', brief: 'Show the shopper their points on the checkout page and let them spend them.',
    steps: [[...read('web/pages/checkout.tsx'), 4], [...write('web/components/LoyaltyCard.tsx', 'export function LoyaltyCard({ points }: Props) {\n  return <section aria-label="Loyalty card">…'), 9], [...edit('web/pages/checkout.tsx', '<OrderSummary />', '<LoyaltyCard points={points} />\n<OrderSummary />'), 6], [...bash('Build the web shop', 'npm run build --workspace web'), 5], [...bash('Take screenshots of the checkout', 'node tools/shots.mjs checkout'), 3, null, null, ['before', 'after']]], says: 'The card goes above the order summary, so people see it before they pay.', result: 'The checkout page shows the card with the current balance and a button to spend points.' },
  { type: 'general-purpose', job: 'Test the points service', brief: 'Write tests for the points service in api/points, and try to break it.\n\nWhat it should do:\n- Earning: 1 point for every full pound, rounded down. £9.99 earns 9.\n- Spending: never more points than the card holds, and never below zero.\n- Refunds: points earned on an order come off again when it is refunded.\n\nPlease check in particular:\n- two spends at the same moment on one card\n- a refund after the points have already been spent\n- an order of exactly £0, and one paid entirely with points\n\nPut the tests beside the code as ledger.test.ts. If something is broken, fix it if the fix is small, and otherwise tell me what you found before changing it. When you report back, list what you tested, what failed, and what you changed.',
    steps: [[...read('api/points/ledger.ts'), 5], [...write('api/points/ledger.test.ts', 'test("a refund takes the points back", async () => {\n  await earn("card-1", 2000);\n  await refund("order-1");'), 8], [...bash('Run the points tests', 'npm test -- api/points'), 7, 'Exit code 1: refund() left 20 points on the card'], ['SendMessage', { to: 'main', message: 'Refunds leave the points on the card. The ledger needs a row for refunds too.' }, 2], [...edit('api/points/ledger.ts', 'export async function spend', 'export async function refund(order: string) {'), 7], [...bash('Run the points tests again', 'npm test -- api/points'), 6]], says: 'Refunds are the risky part, so I am starting there.', result: '14 tests pass. I found one real bug: refunds left the points behind. It is fixed and has a test.' },
  { type: 'general-purpose', job: 'Style the loyalty card', brief: 'Make the loyalty card fit the shop design and work on a phone.',
    steps: [[...read('web/styles/theme.css'), 4], [...write('web/components/LoyaltyCard.css', '.loyalty-card {\n  border-radius: 14px;\n  background: var(--leaf);'), 9], [...edit('web/components/LoyaltyCard.css', 'padding: 24px;', 'padding: clamp(14px, 4vw, 24px);'), 6], [...bash('Check it on a phone screen', 'node tools/shots.mjs loyalty --phone'), 3, null, null, ['phone']]], says: 'It should look like the paper card people already have.', result: 'The card matches the shop theme and fits a 320 px wide phone.' },
  { type: 'general-purpose', job: 'Migrate the customers table', brief: 'Add the points ledger table and a card number for every customer.',
    steps: [[...read('db/schema.sql'), 4], [...write('db/migrations/014_loyalty.sql', 'create table points_ledger (\n  id bigserial primary key,\n  card text not null,'), 7], [...bash('Run the migration on the test database', 'npm run migrate -- --env test'), 9, null, 'ask'], [...bash('Check every customer has a card number', 'psql $TEST_DB -c "select count(*) from customers where card is null"'), 5]], says: 'I will only touch the test database.', result: 'Migration 014 ran on the test database. All 212 test customers have a card number.' },
  { type: 'general-purpose', job: 'Write the card in Welsh and Polish', brief: 'Translate every word on the loyalty card into Welsh and Polish.', broke: true,
    steps: [[...read('web/words/en.json'), 4], [...write('web/words/cy.json', '{\n  "points": "pwyntiau",\n  "spend": "gwario",'), 7], [...write('web/words/pl.json', '{\n  "points": "punkty",'), 5]], says: 'Welsh first, then Polish.', result: 'Agent terminated early due to an API error: You\'ve hit your 5-hour limit · resets 3:40pm (Europe/London) · out of usage credits (error type rate_limit, HTTP 429)' },
];

export async function playDemo(office) {
  const mine = ++run; const alive = () => mine === run;
  const LOG = path.join(PICS, 'session.jsonl'); fs.mkdirSync(PICS, { recursive: true }); fs.writeFileSync(LOG, '');
  const base = { session_id: ID, cwd: ROOT, demo: true, model: 'claude-opus-5-6', transcript_path: LOG };
  const log = (type, content) => alive() && fs.appendFileSync(LOG, `${JSON.stringify({ type, uuid: `demo-${mine}-${++n}`, timestamp: new Date().toISOString(), message: { role: type, content } })}\n`);
  const think = text => log('assistant', [{ type: 'text', text }]);
  let n = 0;
  const say = (name, more = {}) => alive() && office.handle({ ...base, hook_event_name: name, ...more });
  const tool = async (who, [name, input, secs = 3, err, ask, shots = []]) => {
    const e = { ...who, tool_name: name, tool_input: input, tool_use_id: `demo-${mine}-${++n}` };
    if (!who.agent_id) log('assistant', [{ type: 'tool_use', id: e.tool_use_id, name, input }]);
    say('PreToolUse', e);
    if (ask) { await wait(1); say('PermissionRequest', e); }
    await wait(secs * (0.8 + Math.random() * 0.5));
    if (err) say('PostToolUseFailure', { ...e, error: err, duration_ms: secs * 1000 }); else say('PostToolUse', { ...e, tool_response: { stdout: shots.map(k => pics[k]()).join('\n') }, duration_ms: secs * 1000 });
    return e;
  };

  office.sessions.delete(ID);
  say('SessionStart', { source: 'startup' });
  const s = office.sessions.get(ID); s.root = ROOT; s.project = 'corner-shop'; s.title = 'Demo'; s.c4 = { source: 'claude', problems: [], data: C4, stamp: 0 };
  const move = (id, patch) => alive() && (office.task(s, id, patch), office.changed(s));

  while (alive()) {
    for (const k of Object.keys(s.tasks)) delete s.tasks[k];
    log('user', 'A new request'); say('UserPromptSubmit', { prompt: 'Swarm it: add a loyalty card to the checkout, so shoppers earn a point for every pound they spend.' });
    await wait(1.5);
    think('This splits into eight jobs, so I will look at the project, then hand them out.');
    await tool({}, ['Bash', { command: 'ls && git log --oneline -5', description: 'Look at the project' }, 3]);
    const extra = ['Release behind a switch', 'Tell the shop staff how it works'];
    [...TEAM.map(t => t.job), ...extra].forEach((title, i) => move(String(i + 1), { title, status: 'todo' }));
    await tool({}, ['TaskCreate', { subject: 'Plan the work on the Kanban' }, 2]);

    const work = TEAM.map(async (t, i) => {
      await wait(1 + i * 2.2);
      const id = `demo${mine}x${i}`; const call = `demo-call-${mine}-${n}-${i}`;
      const input = { description: t.job, prompt: t.brief, subagent_type: t.type };
      log('assistant', [{ type: 'tool_use', id: call, name: 'Agent', input }]); say('PreToolUse', { tool_name: 'Agent', tool_input: input, tool_use_id: call });
      await wait(0.4);
      say('PostToolUse', { tool_name: 'Agent', tool_input: input, tool_use_id: call, tool_response: { status: 'async_launched', agentId: id }, duration_ms: 20 });
      const who = { agent_id: id, agent_type: t.type };
      say('SubagentStart', who); move(String(i + 1), { status: 'doing', owner: id });
      await wait(5);
      for (const [k, step] of t.steps.entries()) {
        if (!alive()) return;
        if (k === 1 && s.agents[id]) s.agents[id].saying = t.says;
        await tool(who, step); await wait(0.8 + Math.random() * 1.6);
      }
      if (t.broke) { // how a real session hears that an agent ran into your limit
        log('user', 'An agent has stopped'); say('UserPromptSubmit', { prompt: `<task-notification><task-id>${id}</task-id><status>failed</status><summary>Agent "${t.job}" failed: ${t.result}</summary></task-notification>` });
        await wait(2); think('One of the team is out of tokens. The Polish can wait until they are back.'); say('Stop', { last_assistant_message: 'One of the team is out of tokens. The Polish can wait until they are back.' }); return;
      }
      say('SubagentStop', { ...who, last_assistant_message: t.result }); move(String(i + 1), { status: 'done' });
    });
    await wait(17);
    think('Points must only be added once the payment has gone through, so I will wire that part up myself.'); await wait(1);
    await tool({}, [...edit('api/checkout/index.ts', 'await charge(order);', 'await charge(order);\nawait points.earn(order.card, order.total);'), 9]);
    think('Refunds worry me. Wren should check them before anything else.');
    await tool({}, ['SendMessage', { to: `demo${mine}x4`, summary: 'Refunds first', message: 'Please test refunds before anything else. If someone returns their shopping, the points have to come off the card again.' }, 2]);
    think('The team is working. I will check each piece as it comes back.'); say('Stop', { last_assistant_message: 'The team is working. I will check each piece as it comes back.' });
    await Promise.all(work);
    log('user', 'An agent has reported back'); say('UserPromptSubmit', { prompt: '<task-notification><status>completed</status></task-notification>' });
    think('Everyone is back. I will put it behind a switch, so staff can try it before shoppers see it.');
    const [first, second] = extra.map((_, i) => String(TEAM.length + 1 + i)); move(first, { status: 'doing', owner: 'main' });
    await tool({}, [...edit('api/config/switches.ts', 'export const switches = {', 'export const switches = {\n  loyaltyCard: "staff-only",'), 6]);
    await tool({}, [...bash('Check the staff page', 'node tools/shots.mjs staff'), 3, null, null, ['staff']]);
    move(first, { status: 'done' }); move(second, { status: 'doing', owner: 'main' });
    await tool({}, [...write('docs/loyalty-for-staff.md', '# The new loyalty card\n\nShoppers earn 1 point for every £1.\nPoints come off again after a refund.'), 7]);
    move(second, { status: 'done' });
    say('Stop', { last_assistant_message: 'The loyalty card is ready, switched on for staff only. Shoppers earn a point per pound, can spend points at checkout, and lose them again after a refund. 14 tests pass.' });
    await wait(25);

    for (const k of Object.keys(s.tasks)) delete s.tasks[k];
    log('user', 'A new request'); say('UserPromptSubmit', { prompt: 'Change the pay button to say "Pay now".' });
    await wait(2);
    await tool({}, ['Grep', { pattern: 'Place order', path: f('web') }, 3]);
    await tool({}, [...edit('web/components/PayButton.tsx', '<button>Place order</button>', '<button>Pay now</button>'), 5]);
    await tool({}, [...bash('Run the web tests', 'npm test --workspace web'), 7]);
    say('Stop', { last_assistant_message: 'The button now says "Pay now", and the web tests pass.' });
    await wait(25);
  }
}
