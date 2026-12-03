const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const alertLib = require('../../.test-build-push/rate-alert.js');
const fcm = require('../../.test-build-push/fcm.js');
const push = require('../../.test-build-push/rate-push.js');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const serviceAccount = { project_id: 'demo-project', client_email: 'svc@demo-project.iam.gserviceaccount.com', private_key: privateKey };

const rows = (overrides = {}) => [
  { metal_code: 'gold', purity_code: '24K', base_price_per_gram: 7000, final_price_per_gram: 7210 },
  { metal_code: 'gold', purity_code: '22K', base_price_per_gram: 6417, final_price_per_gram: 6609.51 },
  { metal_code: 'gold', purity_code: '18K', base_price_per_gram: 5250, final_price_per_gram: 5407.5 },
  { metal_code: 'silver', purity_code: '999', base_price_per_gram: 100, final_price_per_gram: null, ...overrides },
];

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const noSleep = async () => {};

// ---------------------------------------------------------------- rate-alert

test('display price uses provider final price, else base + 3% like the rates screen', () => {
  assert.equal(alertLib.displayPricePerGram({ metal_code: 'gold', purity_code: '24K', base_price_per_gram: 7000, final_price_per_gram: 7210 }), 7210);
  assert.equal(alertLib.displayPricePerGram({ metal_code: 'silver', purity_code: '999', base_price_per_gram: 100, final_price_per_gram: null }), 103);
  assert.equal(alertLib.displayPricePerGram({ metal_code: 'gold', purity_code: '24K', base_price_per_gram: 7345.5, final_price_per_gram: null }), Math.round(7345.5 * 103) / 100);
});

test('extractAlertRates needs 24K, 22K and silver', () => {
  assert.deepEqual(alertLib.extractAlertRates(rows()), { gold24k: 7210, gold22k: 6609.51, silver: 103 });
  assert.throws(() => alertLib.extractAlertRates(rows().filter((r) => r.purity_code !== '22K')), /RATES_INCOMPLETE/);
  assert.throws(() => alertLib.extractAlertRates(rows().filter((r) => r.metal_code !== 'silver')), /RATES_INCOMPLETE/);
  assert.throws(() => alertLib.extractAlertRates(rows({ base_price_per_gram: 0 })), /RATES_INVALID/);
});

test('ratesEqual ignores floating point noise but sees a one paisa change', () => {
  const a = { gold24k: 7210, gold22k: 6609.51, silver: 103 };
  assert.equal(alertLib.ratesEqual(a, { gold24k: 7210.000000001, gold22k: 6609.51, silver: 103 }), true);
  assert.equal(alertLib.ratesEqual(a, { ...a, silver: 103.01 }), false);
});

test('formatInr uses Indian digit grouping', () => {
  assert.equal(alertLib.formatInr(123456), '\u20B91,23,456.00');
  assert.equal(alertLib.formatInr(7210.5), '\u20B97,210.50');
});

test('first alert has a single price line and string-only data', () => {
  const alert = alertLib.buildRateAlert({ gold24k: 7210, gold22k: 6609.51, silver: 103 }, null, new Date('2026-12-01T03:30:00Z'));
  assert.equal(alert.title, '\u2728 Gold & Silver rates updated');
  assert.equal(alert.body, '24K \u20B97,210.00/g \u00B7 22K \u20B96,609.51/g \u00B7 Silver \u20B9103.00/g');
  for (const [k, v] of Object.entries(alert.data)) assert.equal(typeof v, 'string', k);
  assert.equal(alert.data.type, 'rate_update');
  assert.equal(alert.data.url, '/personal');
  assert.equal(alert.data.gold22k, '6609.51');
});

test('later alerts list only what changed, with direction', () => {
  const before = { gold24k: 7165, gold22k: 6609.51, silver: 103.5 };
  const now = { gold24k: 7210, gold22k: 6609.51, silver: 103 };
  const alert = alertLib.buildRateAlert(now, before, new Date());
  assert.equal(alert.body.split('\n')[1], 'Change: 24K \u25B2\u20B945.00 \u00B7 Silver \u25BC\u20B90.50');
});

// ---------------------------------------------------------------- fcm

test('service account parsing accepts escaped newlines and rejects bad input', () => {
  const escaped = JSON.stringify({ ...serviceAccount, private_key: privateKey.replace(/\n/g, '\\n') });
  assert.equal(fcm.parseServiceAccount(escaped).private_key, privateKey);
  assert.equal(fcm.parseServiceAccount(JSON.stringify(serviceAccount)).project_id, 'demo-project');
  assert.throws(() => fcm.parseServiceAccount(undefined), /FCM_NOT_CONFIGURED/);
  assert.throws(() => fcm.parseServiceAccount('not json'), /FCM_CONFIG_INVALID/);
  assert.throws(() => fcm.parseServiceAccount('{"project_id":"x","client_email":"y","private_key":"nope"}'), /FCM_CONFIG_INVALID/);
});

test('JWT assertion is a valid RS256 signature over the right claims', async () => {
  const jwt = await fcm.createJwtAssertion(serviceAccount, 1_800_000_000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(c, 'base64url'));
  assert.equal(claims.iss, serviceAccount.client_email);
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(claims.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(claims.exp - claims.iat, 3600);
  assert.equal(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url')), true);
});

test('Android payload carries channel, chime, vibration and high priority', () => {
  const alert = alertLib.buildRateAlert({ gold24k: 1, gold22k: 1, silver: 1 }, null, new Date());
  const { message } = fcm.buildFcmMessage('tok', alert);
  assert.equal(message.token, 'tok');
  assert.equal(message.android.priority, 'HIGH');
  assert.equal(message.android.notification.channel_id, 'rate_alerts_v1');
  assert.equal(message.android.notification.sound, 'rate_chime');
  assert.equal(message.android.notification.default_sound, false);
  assert.equal(message.android.notification.default_vibrate_timings, false);
  assert.deepEqual(message.android.notification.vibrate_timings, ['0s', '0.35s', '0.15s', '0.35s', '0.15s', '0.6s']);
  assert.equal(message.android.notification.notification_priority, 'PRIORITY_HIGH');
  assert.equal(message.notification.title, alert.title);
});

test('sendToDevices classifies every FCM response correctly', async () => {
  const alert = alertLib.buildRateAlert({ gold24k: 1, gold22k: 1, silver: 1 }, null, new Date());
  const behaviour = {
    ok: () => json(200, { name: 'm' }),
    gone: () => json(404, { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }),
    bad: () => json(400, { error: { status: 'INVALID_ARGUMENT' } }),
    flaky: (() => { let n = 0; return () => (++n < 2 ? json(503, { error: {} }) : json(200, {})); })(),
    down: () => json(503, { error: {} }),
  };
  const fetchFn = async (_url, init) => behaviour[JSON.parse(init.body).message.token]();
  const result = await fcm.sendToDevices(['ok', 'gone', 'bad', 'flaky', 'down'], alert, { projectId: 'p', accessToken: 'a', fetchFn, sleep: noSleep });
  assert.deepEqual(result.delivered.sort(), ['flaky', 'ok']);
  assert.deepEqual(result.gone, ['gone']);
  assert.deepEqual(result.failed, ['bad']);
  assert.deepEqual(result.transient, ['down']);
  assert.equal(result.aborted, null);
});

test('an authentication failure aborts the run instead of hammering FCM', async () => {
  const alert = alertLib.buildRateAlert({ gold24k: 1, gold22k: 1, silver: 1 }, null, new Date());
  let calls = 0;
  const fetchFn = async () => { calls++; return json(401, { error: { status: 'UNAUTHENTICATED' } }); };
  const tokens = Array.from({ length: 200 }, (_, i) => `t${i}`);
  const result = await fcm.sendToDevices(tokens, alert, { projectId: 'p', accessToken: 'a', fetchFn, sleep: noSleep, concurrency: 5 });
  assert.equal(result.aborted, 'auth');
  assert.ok(calls <= 10, `expected at most one in-flight request per worker, saw ${calls}`);
  assert.equal(result.delivered.length, 0);
  assert.equal(result.skipped, 200);
});

test('sending respects the concurrency limit and the deadline', async () => {
  const alert = alertLib.buildRateAlert({ gold24k: 1, gold22k: 1, silver: 1 }, null, new Date());
  let inFlight = 0, peak = 0;
  const fetchFn = async () => { inFlight++; peak = Math.max(peak, inFlight); await new Promise((r) => setTimeout(r, 5)); inFlight--; return json(200, {}); };
  const tokens = Array.from({ length: 60 }, (_, i) => `t${i}`);
  const all = await fcm.sendToDevices(tokens, alert, { projectId: 'p', accessToken: 'a', fetchFn, concurrency: 8 });
  assert.equal(all.delivered.length, 60);
  assert.ok(peak <= 8, `peak concurrency ${peak}`);

  const late = await fcm.sendToDevices(tokens, alert, { projectId: 'p', accessToken: 'a', fetchFn, deadlineAt: Date.now() - 1 });
  assert.equal(late.aborted, 'deadline');
  assert.equal(late.skipped, 60);
});

// ---------------------------------------------------------------- orchestration

function fakeStore({ tokens = ['a', 'b', 'c'], last = null, duplicate = false } = {}) {
  const log = { claims: [], recorded: null, finished: null };
  return {
    log,
    async claimRun(i) { log.claims.push(i); return duplicate ? 'duplicate' : { id: 1 }; },
    async lastSentRates() { return last; },
    async listActiveTokens() { return tokens; },
    async recordResults(r) { log.recorded = r; },
    async finishRun(_id, s) { log.finished = s; },
  };
}

function fcmFetch(perToken = () => json(200, {})) {
  const sent = [];
  const fetchFn = async (url, init) => {
    if (String(url).includes('oauth2.googleapis.com')) return json(200, { access_token: 'ya29.test' });
    assert.match(String(url), /\/v1\/projects\/demo-project\/messages:send$/);
    assert.equal(init.headers.Authorization, 'Bearer ya29.test');
    const token = JSON.parse(init.body).message.token;
    sent.push(token);
    return perToken(token);
  };
  return { fetchFn, sent };
}

const run = (store, fetchFn, extra = {}) =>
  push.notifyRatesUpdated({ store, serviceAccount, fetchFn, sleep: noSleep }, { rows: rows(), syncRunId: 42, trigger: 'scheduled_sync', ...extra });

test('a changed rate is sent to every active device and logged', async () => {
  const store = fakeStore();
  const { fetchFn, sent } = fcmFetch();
  const out = await run(store, fetchFn);
  assert.equal(out.outcome, 'sent');
  assert.deepEqual(sent.sort(), ['a', 'b', 'c']);
  assert.equal(store.log.claims[0].syncRunId, 42);
  assert.equal(store.log.claims[0].status, 'sending');
  assert.deepEqual(store.log.recorded.ok.sort(), ['a', 'b', 'c']);
  assert.equal(store.log.finished.status, 'sent');
});

test('the same sync run is never notified twice', async () => {
  const { fetchFn, sent } = fcmFetch();
  const out = await run(fakeStore({ duplicate: true }), fetchFn);
  assert.equal(out.outcome, 'duplicate');
  assert.equal(sent.length, 0);
});

test('unchanged prices are logged but not sent, unless forced', async () => {
  const same = { gold24k: 7210, gold22k: 6609.51, silver: 103 };
  const a = fcmFetch();
  const skipStore = fakeStore({ last: same });
  assert.equal((await run(skipStore, a.fetchFn)).outcome, 'skipped_unchanged');
  assert.equal(skipStore.log.claims[0].status, 'skipped_unchanged');
  assert.equal(a.sent.length, 0);

  const b = fcmFetch();
  assert.equal((await run(fakeStore({ last: same }), b.fetchFn, { force: true })).outcome, 'sent');
  assert.equal(b.sent.length, 3);
});

test('no registered devices is a clean no-op', async () => {
  const store = fakeStore({ tokens: [] });
  const { fetchFn, sent } = fcmFetch();
  assert.equal((await run(store, fetchFn)).outcome, 'no_devices');
  assert.equal(sent.length, 0);
  assert.equal(store.log.finished.status, 'no_devices');
});

test('uninstalled devices are pruned and the run is partial', async () => {
  const store = fakeStore();
  const { fetchFn } = fcmFetch((t) => (t === 'b' ? json(404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } }) : json(200, {})));
  const out = await run(store, fetchFn);
  assert.equal(out.outcome, 'partial');
  assert.deepEqual(store.log.recorded.gone, ['b']);
  assert.equal(out.pruned, 1);
  assert.equal(out.delivered, 2);
});

test('if nothing is delivered no device is penalised (systemic failure guard)', async () => {
  const store = fakeStore();
  const { fetchFn } = fcmFetch(() => json(400, { error: { status: 'INVALID_ARGUMENT' } }));
  const out = await run(store, fetchFn);
  assert.equal(out.outcome, 'failed');
  assert.deepEqual(store.log.recorded.failed, []);
});

test('a genuinely bad token is penalised when other devices succeed', async () => {
  const store = fakeStore();
  const { fetchFn } = fcmFetch((t) => (t === 'c' ? json(400, { error: { status: 'INVALID_ARGUMENT' } }) : json(200, {})));
  const out = await run(store, fetchFn);
  assert.equal(out.outcome, 'partial');
  assert.deepEqual(store.log.recorded.failed, ['c']);
});