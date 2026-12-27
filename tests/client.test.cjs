// Offline behavioral smoke test for the Client half. Run with `node tests/client.test.cjs`.
const assert = require('node:assert/strict');
const path = require('node:path');
const clientFile = path.join(__dirname, '..', 'client.js');
const PACKAGE_NAME = '@billie117/dsh-skill-launcher';

const hook = { i: 0, states: [], refs: [], effects: [], nextEffects: [] };
let cleanups = [];
let tree;
const React = {
  createElement(type, props, ...children) { return { type, props: props || {}, children: children.flat().filter(c => c !== null && c !== undefined && c !== false) }; },
  useState(init) { const i = hook.i++; if (!(i in hook.states)) hook.states[i] = typeof init === 'function' ? init() : init; return [hook.states[i], next => { hook.states[i] = typeof next === 'function' ? next(hook.states[i]) : next; }]; },
  useRef(init) { const i = hook.i++; if (!(i in hook.refs)) hook.refs[i] = { current: init }; return hook.refs[i]; },
  useMemo(fn) { return fn(); },
  useCallback(fn) { return fn; },
  useEffect(fn) { hook.nextEffects.push(fn); },
  useSyncExternalStore(_subscribe, get) { return get(); },
};
function render(Component, props) {
  hook.i = 0; hook.nextEffects = [];
  tree = Component(props);
  for (const effect of hook.nextEffects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup); }
}
function walk(node, visit) {
  if (node === null || node === undefined || typeof node === 'boolean') return;
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return; }
  if (typeof node !== 'object' || typeof node.type === 'function') return;
  visit(node);
  if (node.children) walk(node.children, visit);
}
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const events = [];
  const calls = { created: [], submissions: [], prompts: [], opened: [], released: [], abandoned: [], remoteUnsubscribed: 0 };
  const sessionList = { phase: 'ready', ids: ['old'], byId: { old: { id: 'old', cwd: 'D:\\DSH Work', updatedAt: Date.now(), projectionValues: { agentPreset: 'standard' }, retainedBy: { mainView: 1 } } } };
  const workspaceList = { phase: 'ready', items: [{ workspaceId: 'ws-1', path: 'D:\\DSH Work', title: 'DSH Work', sessionIds: ['old'], defaultEnvironmentId: 'env-1', createdAt: new Date().toISOString() }] };
  const remoteSkills = [
    { name: 'sync-opencode-go-models', description: 'Sync the Go model list', path: 'C:\\Users\\tester\\.dsh\\skills\\sync-opencode-go-models\\SKILL.md', modelInvocable: true },
    { name: 'manual-only', description: 'Manual skill', modelInvocable: false },
  ];
  const session = {
    sessionId: 'new-session',
    getSnapshot: () => ({ openState: 'open' }),
    beginSubmission(input) { events.push('beginSubmission'); calls.submissions.push(input); return { requestId: 'req-1', abandon() { calls.abandoned.push('req-1'); } }; },
    async prompt(content, mode, signal, requestId) { events.push('prompt'); calls.prompts.push({ content, mode, requestId }); return { ok: true, value: { accepted: true } }; },
  };
  let captured;
  const registered = [];
  const ctx = {
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup); return cleanup; },
    locale: { register(ns, dictionaries) { assert.equal(ns, 'dshSkillLauncher'); assert.ok(dictionaries.zh && dictionaries.en); return () => {}; }, bind() { return key => key; } },
    slots: {
      inject(_name, fn) { return fn(); },
      register(options, component) { events.push('register:' + options.name); registered.push({ options, component }); return () => {}; },
    },
    layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel() { events.push('selectPanel'); } },
    sessions: {
      list: { getSnapshot: () => sessionList, subscribe: () => () => {} },
      async create(request) { events.push('create'); calls.created.push(request); return 'new-session'; },
      retain(id, options) {
        events.push('retain'); assert.equal(id, 'new-session'); assert.equal(options.source, 'skillsLauncher');
        return { sessionId: id, ready: Promise.resolve({}), get binding() { return { sessionId: id, session }; }, release() { events.push('release'); calls.released.push(id); } };
      },
    },
    workspaces: { list: { getSnapshot: () => workspaceList, subscribe: () => () => {} } },
    uiSession: { adapter: { current: { getSnapshot: () => ({ key: 'old' }), subscribe: () => () => {} } } },
    uiWorkspace: { openSession(id) { events.push('openSession'); calls.opened.push(id); } },
    remote: {
      $on(event) { assert.ok(['plugin-manager/changed', 'agent-preset/selected'].includes(event)); return () => { calls.remoteUnsubscribed++; }; },
      skills: { async list(request) { calls.remoteRequest = request; return { ok: true, value: { skills: remoteSkills } }; } },
    },
    on() { return () => {}; },
  };
  global.window = { __ModuleLoader__: { load(definition) { captured = definition; } }, location: { origin: 'null' }, addEventListener() {}, removeEventListener() {}, setInterval() { return 1; }, clearInterval() {} };
  global.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  global.EventSource = class { constructor() { throw new Error('not needed in fallback path'); } };
  global.fetch = undefined;
  require(clientFile);
  assert.equal(captured.id, PACKAGE_NAME);
  const plugin = captured.factory(name => { assert.equal(name, 'react'); return React; });
  for (const service of ['slots', 'locale', 'sessions', 'workspaces', 'uiSession', 'uiWorkspace', 'remote', 'remote:skills', 'layout']) assert.ok(plugin.inject.includes(service), 'missing inject ' + service);
  assert.ok(!plugin.inject.includes('remote.skills'), 'old dotted service key must not be used');
  plugin.apply(ctx);
  const icon = registered.find(entry => entry.options.name === 'sidebar.panellist');
  const main = registered.find(entry => entry.options.name === 'main');
  assert.equal(icon.options.id, PACKAGE_NAME + ':skills');
  assert.equal(icon.options.label(), 'panel');
  assert.equal(main.options.key, icon.options.id);
  assert.equal(main.options.locale, 'dshSkillLauncher');

  const t = (key, params) => key + (params ? ':' + Object.values(params).join(',') : '');
  render(main.component, { t });
  await flush();
  render(main.component, { t });
  await flush();
  const cards = [];
  walk(tree, node => { if (node.type === 'button' && String(node.props.className || '').includes('dsh-sla-card')) cards.push(node); });
  assert.equal(cards.length, 2);
  assert.ok(JSON.stringify(tree).includes('sync-opencode-go-models'));
  assert.equal(calls.remoteRequest.sessionId, 'old');

  cards[0].props.onClick();
  await sleep(20);
  assert.deepEqual(calls.created, [{ workspaceId: 'ws-1', agentPreset: 'standard' }]);
  assert.equal(calls.submissions.length, 1);
  assert.equal(calls.submissions[0].mode, 'queue');
  assert.equal(calls.submissions[0].text, '/sync-opencode-go-models ');
  assert.deepEqual(calls.submissions[0].attachments, []);
  assert.deepEqual(calls.prompts, [{ content: [{ type: 'text', text: '/sync-opencode-go-models ' }], mode: 'queue', requestId: 'req-1' }]);
  assert.deepEqual(calls.opened, ['new-session']);
  assert.deepEqual(calls.released, ['new-session']);
  assert.equal(calls.abandoned.length, 0);
  assert.deepEqual(events.filter(event => !event.startsWith('register:')), ['create', 'retain', 'beginSubmission', 'prompt', 'openSession', 'release']);

  for (const cleanup of cleanups.reverse()) { try { cleanup(); } catch { /* already disposed */ } }
  assert.ok(calls.remoteUnsubscribed >= 2);
  console.log('Client tests passed: registration, live-catalog fallback, prompt submission, and navigation.');
})().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; });
