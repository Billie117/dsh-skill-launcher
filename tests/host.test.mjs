// Offline smoke test for the Host half. Run with `node tests/host.test.mjs`.
import assert from 'node:assert/strict';
import { apply, inject } from '../index.js';

assert.deepEqual(inject, ['skills']);

const routes = new Map();
const listeners = new Map();
let snapshotOptions;
let resolved = [];
let leaseDisposed = 0;
let leaseOptions;
const server = {
  register(route) {
    assert.ok(!routes.has(route.path), 'duplicate test route');
    routes.set(route.path, route);
    return () => routes.delete(route.path);
  },
};
const ctx = {
  skills: {
    async snapshot(options) {
      snapshotOptions = options;
      return {
        complete: true,
        skills: [
          { name: 'dsh-doc', description: 'DSH documentation', invocation: { userInvocable: true, modelInvocable: true }, source: 'bundled', provider: 'bundled', path: 'D:\\App\\DeepSeek Harness\\resources\\app.asar\\dsh\\SKILL.md', whenToUse: 'When facts are needed' },
          { name: 'manual-only', description: 'Manual only', invocation: { userInvocable: true, modelInvocable: false }, source: 'custom' },
          { name: 'model-only', description: 'Not user invocable', invocation: { userInvocable: false, modelInvocable: true }, source: 'bundled' },
        ],
      };
    },
  },
  on(event, listener) { listeners.set(event, listener); return () => listeners.delete(event); },
  effect(fn) { return fn(); },
  inject(names, fn) {
    assert.deepEqual(names, ['webServer']);
    fn({ webServer: server, effect: callback => callback(), get: name => ctx.get(name) });
  },
  get(name) {
    if (name === 'workspaceRegistry') return { resolveByPath: async (directory) => { resolved.push(directory); return directory === 'D:\\DSH Work' ? { id: 'ws-1' } : undefined; } };
    if (name === 'agentPresets') return { acquireScope: async (preset) => { leaseOptions = preset; return { key: 'scoped:' + preset, [Symbol.asyncDispose]: async () => { leaseDisposed++; } }; } };
    if (name === 'workingDirectory') return { defaultDirectory: 'D:\\DSH Work' };
    return undefined;
  },
};

apply(ctx);
assert.equal(routes.size, 2);
const dataRoute = routes.get('/api/dsh-skill-launcher/skills');
const eventRoute = routes.get('/api/dsh-skill-launcher/skills/events');
assert.ok(dataRoute && eventRoute);
assert.equal(dataRoute.kind, 'exact');
assert.equal(dataRoute.auth, 'required');
assert.equal(eventRoute.kind, 'exact');
assert.equal(eventRoute.auth, 'required');
assert.equal(typeof dataRoute.resource, 'function');
assert.equal(typeof eventRoute.handler, 'function');

const request = new Request('http://dsh.local/api/dsh-skill-launcher/skills?cwd=' + encodeURIComponent('D:\\DSH Work') + '&preset=standard', { headers: { accept: 'application/json' } });
const response = await dataRoute.resource(request);
assert.equal(response.status, 200);
assert.equal(response.headers.get('cache-control'), 'no-store');
const body = await response.json();
assert.equal(body.ok, true);
assert.equal(body.complete, true);
assert.equal(body.workspace, 'D:\\DSH Work');
assert.equal(body.preset, 'standard');
assert.equal(body.scoped, true);
assert.deepEqual(resolved, ['D:\\DSH Work']);
assert.equal(leaseOptions, 'standard');
assert.equal(leaseDisposed, 1);
assert.equal(snapshotOptions.cwd, 'D:\\DSH Work');
assert.equal(snapshotOptions.scope, 'scoped:standard');
assert.ok(snapshotOptions.signal instanceof AbortSignal);
assert.equal(body.skills.length, 2);
assert.deepEqual(body.skills.map(skill => skill.name), ['dsh-doc', 'manual-only']);
assert.deepEqual({ ...body.skills[0] }, {
  name: 'dsh-doc',
  description: 'DSH documentation',
  whenToUse: 'When facts are needed',
  source: 'bundled',
  provider: 'bundled',
  path: 'D:\\App\\DeepSeek Harness\\resources\\app.asar\\dsh\\SKILL.md',
  modelInvocable: true,
});
assert.deepEqual(body.skills[1], { name: 'manual-only', description: 'Manual only', source: 'custom', modelInvocable: false });

snapshotOptions = undefined;
const denied = await dataRoute.resource(new Request('http://dsh.local/api/dsh-skill-launcher/skills?cwd=' + encodeURIComponent('C:\\Windows') + '&preset=standard'));
assert.equal(denied.status, 403);
const deniedBody = await denied.json();
assert.equal(deniedBody.ok, false);
assert.equal(deniedBody.error, 'Unknown workspace');
assert.deepEqual(deniedBody.skills, []);
assert.equal(snapshotOptions, undefined);
assert.deepEqual(resolved, ['D:\\DSH Work', 'C:\\Windows']);

let writes = 0, ended = 0, closeHandler;
const fakeResponse = {
  writeHead(status, headers) {
    assert.equal(status, 200);
    assert.match(headers['Content-Type'], /^text\/event-stream/);
  },
  write() { writes++; return true; },
  end() { ended++; },
  on(event, handler) { if (event === 'close') closeHandler = handler; return this; },
};
const realSetInterval = globalThis.setInterval;
globalThis.setInterval = () => ({ unref() {} });
try {
  await eventRoute.handler({ method: 'GET', on() { return this; } }, fakeResponse);
} finally {
  globalThis.setInterval = realSetInterval;
}
assert.equal(writes, 1);
listeners.get('skills/change')();
assert.equal(writes, 2);
closeHandler();
assert.equal(ended, 1);

console.log('Host tests passed: routing, workspace authorization, skill projection, lease cleanup, and SSE updates.');
