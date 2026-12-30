// A pretend session, so you can look round the office before hooking a real one in. Uses the same events a real session sends.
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
    steps: [[...read('web/pages/checkout.tsx'), 4], [...write('web/components/LoyaltyCard.tsx', 'export function LoyaltyCard({ points }: Props) {\n  return <section aria-label="Loyalty card">…'), 9], [...edit('web/pages/checkout.tsx', '<OrderSummary />', '<LoyaltyCard points={points} />\n<OrderSummary />'), 6], [...bash('Build the web shop', 'npm run build --workspace web'), 8]], says: 'The card goes above the order summary, so people see it before they pay.', result: 'The checkout page shows the card with the current balance and a button to spend points.' },
  { type: 'general-purpose', job: 'Test the points service', brief: 'Write tests for earning, spending and refunds. Try to break it.',
    steps: [[...read('api/points/ledger.ts'), 5], [...write('api/points/ledger.test.ts', 'test("a refund takes the points back", async () => {\n  await earn("card-1", 2000);\n  await refund("order-1");'), 8], [...bash('Run the points tests', 'npm test -- api/points'), 7, 'Exit code 1: refund() left 20 points on the card'], ['SendMessage', { to: 'main', message: 'Refunds leave the points on the card. The ledger needs a row for refunds too.' }, 2], [...edit('api/points/ledger.ts', 'export async function spend', 'export async function refund(order: string) {'), 7], [...bash('Run the points tests again', 'npm test -- api/points'), 6]], says: 'Refunds are the risky part, so I am starting there.', result: '14 tests pass. I found one real bug: refunds left the points behind. It is fixed and has a test.' },
  { type: 'general-purpose', job: 'Style the loyalty card', brief: 'Make the loyalty card fit the shop design and work on a phone.',
    steps: [[...read('web/styles/theme.css'), 4], [...write('web/components/LoyaltyCard.css', '.loyalty-card {\n  border-radius: 14px;\n  background: var(--leaf);'), 9], [...edit('web/components/LoyaltyCard.css', 'padding: 24px;', 'padding: clamp(14px, 4vw, 24px);'), 6]], says: 'It should look like the paper card people already have.', result: 'The card matches the shop theme and fits a 320 px wide phone.' },
  { type: 'general-purpose', job: 'Migrate the customers table', brief: 'Add the points ledger table and a card number for every customer.',
    steps: [[...read('db/schema.sql'), 4], [...write('db/migrations/014_loyalty.sql', 'create table points_ledger (\n  id bigserial primary key,\n  card text not null,'), 7], [...bash('Run the migration on the test database', 'npm run migrate -- --env test'), 9, null, 'ask'], [...bash('Check every customer has a card number', 'psql $TEST_DB -c "select count(*) from customers where card is null"'), 5]], says: 'I will only touch the test database.', result: 'Migration 014 ran on the test database. All 212 test customers have a card number.' },
];

export async function playDemo(office) {
  const mine = ++run; const alive = () => mine === run;
  const base = { session_id: ID, cwd: ROOT, demo: true, model: 'claude-opus-5-6' };
  let n = 0;
  const say = (name, more = {}) => alive() && office.handle({ ...base, hook_event_name: name, ...more });
  const tool = async (who, [name, input, secs = 3, err, ask]) => {
    const e = { ...who, tool_name: name, tool_input: input, tool_use_id: `demo-${mine}-${++n}` };
    say('PreToolUse', e);
    if (ask) { await wait(1); say('PermissionRequest', e); }
    await wait(secs * (0.8 + Math.random() * 0.5));
    if (err) say('PostToolUseFailure', { ...e, error: err, duration_ms: secs * 1000 }); else say('PostToolUse', { ...e, tool_response: {}, duration_ms: secs * 1000 });
    return e;
  };

  office.sessions.delete(ID);
  say('SessionStart', { source: 'startup' });
  const s = office.sessions.get(ID); s.project = 'corner-shop'; s.title = 'Demo'; s.c4 = { source: 'claude', problems: [], data: C4, stamp: 0 };
  const card = (id, patch) => alive() && (office.task(s, id, patch), office.changed(s));

  while (alive()) {
    for (const k of Object.keys(s.tasks)) delete s.tasks[k];
    say('UserPromptSubmit', { prompt: 'Swarm it: add a loyalty card to the checkout, so shoppers earn a point for every pound they spend.' });
    await wait(1.5);
    s.agents.main.saying = 'This splits into seven jobs, so I will look at the project, then hand them out.';
    await tool({}, ['Bash', { command: 'ls && git log --oneline -5', description: 'Look at the project' }, 3]);
    const extra = ['Release behind a switch', 'Tell the shop staff how it works'];
    [...TEAM.map(t => t.job), ...extra].forEach((title, i) => card(String(i + 1), { title, status: 'todo' }));
    await tool({}, ['TaskCreate', { subject: 'Plan the work on the Kanban' }, 2]);

    const work = TEAM.map(async (t, i) => {
      await wait(1 + i * 2.2);
      const id = `demo${mine}x${i}`; const call = `demo-call-${mine}-${n}-${i}`;
      const input = { description: t.job, prompt: t.brief, subagent_type: t.type };
      say('PreToolUse', { tool_name: 'Agent', tool_input: input, tool_use_id: call });
      await wait(0.4);
      say('PostToolUse', { tool_name: 'Agent', tool_input: input, tool_use_id: call, tool_response: { status: 'async_launched', agentId: id }, duration_ms: 20 });
      const who = { agent_id: id, agent_type: t.type };
      say('SubagentStart', who); card(String(i + 1), { status: 'doing', owner: id });
      await wait(5);
      for (const [k, step] of t.steps.entries()) {
        if (!alive()) return;
        if (k === 1 && s.agents[id]) s.agents[id].saying = t.says;
        await tool(who, step); await wait(0.8 + Math.random() * 1.6);
      }
      say('SubagentStop', { ...who, last_assistant_message: t.result }); card(String(i + 1), { status: 'done' });
    });
    await wait(18);
    await tool({}, [...edit('api/checkout/index.ts', 'await charge(order);', 'await charge(order);\nawait points.earn(order.card, order.total);'), 9]);
    say('Stop', { last_assistant_message: 'The team is working. I will check each piece as it comes back.' });
    await Promise.all(work);
    say('UserPromptSubmit', { prompt: '<task-notification><status>completed</status></task-notification>' });
    card('8', { status: 'doing', owner: 'main' });
    await tool({}, [...edit('api/config/switches.ts', 'export const switches = {', 'export const switches = {\n  loyaltyCard: "staff-only",'), 6]);
    card('8', { status: 'done' }); card('9', { status: 'doing', owner: 'main' });
    await tool({}, [...write('docs/loyalty-for-staff.md', '# The new loyalty card\n\nShoppers earn 1 point for every £1.\nPoints come off again after a refund.'), 7]);
    card('9', { status: 'done' });
    say('Stop', { last_assistant_message: 'The loyalty card is ready, switched on for staff only. Shoppers earn a point per pound, can spend points at checkout, and lose them again after a refund. 14 tests pass.' });
    await wait(25);

    for (const k of Object.keys(s.tasks)) delete s.tasks[k];
    say('UserPromptSubmit', { prompt: 'Change the pay button to say "Pay now".' });
    await wait(2);
    await tool({}, ['Grep', { pattern: 'Place order', path: f('web') }, 3]);
    await tool({}, [...edit('web/components/PayButton.tsx', '<button>Place order</button>', '<button>Pay now</button>'), 5]);
    await tool({}, [...bash('Run the web tests', 'npm test --workspace web'), 7]);
    say('Stop', { last_assistant_message: 'The button now says "Pay now", and the web tests pass.' });
    await wait(25);
  }
}
