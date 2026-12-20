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

test('first alert invites the reader to view prices and has string-only data', () => {
  const alert = alertLib.buildRateAlert({ gold24k: 7210, gold22k: 6609.51, silver: 103 }, null, new Date('2026-12-01T03:30:00Z'));
  assert.equal(alert.title, 'Latest rates per 10 g');
  assert.match(alert.body, /GOLD  ₹72,100\nSILVER  ₹1,030/);
  assert.doesNotMatch(alert.body, /▲|▼|Unchanged/);
  for (const [k, v] of Object.entries(alert.data)) assert.equal(typeof v, 'string', k);
  assert.equal(alert.data.type, 'rate_update');
  assert.equal(alert.data.url, '/personal');
  assert.equal(alert.data.gold22k, '6609.51');
  assert.equal(alert.data.v, '3');
  assert.equal(alert.data.silver10, '1030.00');
  assert.equal(alert.data.style, 'premium');
  assert.equal(alert.data.test, '0');
  assert.equal(alert.data.updated_ms, String(Date.parse('2026-12-01T03:30:00Z')));
  assert.deepEqual([alert.data.d24, alert.data.d22, alert.data.dsi, alert.data.dsi10], ['', '', '', '']);
});

test('market previews describe real movement with prices and no purity labels', () => {
  const before = { gold24k: 7000, gold22k: 6500, silver: 100 };
  for (const [gold, silver, expected] of [
    [1, 1, /higher/], [-1, -1, /lower/], [0, 0, /hold steady/],
    [-1, 1, /diverged/], [1, -1, /diverged/], [0, -1, /one held steady/],
  ]) {
    const now = { gold24k: 7000 + gold, gold22k: 6500 + gold, silver: 100 + silver };
    const alert = alertLib.buildRateAlert(now, before, new Date());
    assert.match(alert.title, expected);
    assert.match(alert.body, /GOLD .*\nSILVER .*\nPer 10 g/);
    assert.doesNotMatch(alert.title, /BREAKING/);
    assert.doesNotMatch(alert.title + alert.body, /\d+K\b|karat/i);
    assert.equal(fcm.buildFcmMessage('tok', alert).message.data.url, alert.data.url);
  }
});

test('breaking headline and price rows use changes per ten grams', () => {
  const alert = alertLib.buildRateAlert({ gold24k: 13097, gold22k: 12000, silver: 169.9 },
    { gold24k: 12972, gold22k: 11900, silver: 168.7 }, new Date());
  assert.equal(alert.title, '🔴 BREAKING | Gold surges, silver follows');
  assert.equal(alert.body, 'Gold gains ₹1,250 since the last update.\nGOLD  ₹1,30,970  ▲ ₹1,250\nSILVER  ₹1,699  ▲ ₹12\nPer 10 g · GST included');
  assert.equal(alert.data.hasPrevious, '1');
});

test('later alerts hint at mixed movement without purity labels', () => {
  const before = { gold24k: 7165, gold22k: 6609.51, silver: 103.5 };
  const now = { gold24k: 7210, gold22k: 6609.51, silver: 103 };
  const alert = alertLib.buildRateAlert(now, before, new Date());
  assert.equal(alert.title, 'Market update | Gold rates have shifted');
  assert.match(alert.body, /GOLD  ₹72,100  ▲ ₹450\nSILVER  ₹1,030  ▼ ₹5/);
  assert.deepEqual([alert.data.d24, alert.data.d22, alert.data.dsi, alert.data.dsi10], ['45.00', '', '-0.50', '-5.00']);
});

test('test alerts are marked, carry their style, and unknown styles fall back to premium', () => {
  const rates = { gold24k: 7210, gold22k: 6609.51, silver: 103 };
  const alert = alertLib.buildRateAlert(rates, null, new Date(), { titlePrefix: 'TEST \u00B7 ', style: 'royal' });
  assert.equal(alert.title, 'TEST \u00B7 Latest rates per 10 g');
  assert.equal(alert.data.test, '1');
  assert.equal(alert.data.style, 'royal');
  assert.equal(alertLib.parseAlertStyle('ivory'), 'ivory');
  assert.equal(alertLib.parseAlertStyle('neon'), 'premium');
  assert.equal(alertLib.parseAlertStyle(undefined), 'premium');
  assert.deepEqual([...alertLib.ALERT_STYLES], ['premium', 'royal', 'ivory']);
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

test('legacy payload is the classic system notification with channel, chime, vibration and high priority', () => {
  const alert = alertLib.buildRateAlert({ gold24k: 1, gold22k: 1, silver: 1 }, null, new Date());
  const { message } = fcm.buildFcmMessage('tok', alert);
  assert.equal(message.token, 'tok');
  assert.equal(message.data.type, 'rate_preview');
  assert.equal(message.data.gold24k, undefined);
  assert.equal(message.android.priority, 'HIGH');
  assert.equal(message.android.notification.channel_id, 'rate_alerts_v1');
  assert.equal(message.android.notification.sound, 'rate_chime');
  assert.equal(message.android.notification.default_sound, false);
  assert.equal(message.android.notification.default_vibrate_timings, false);
  assert.deepEqual(message.android.notification.vibrate_timings, ['0s', '0.35s', '0.15s', '0.35s', '0.15s', '0.6s']);
  assert.equal(message.android.notification.notification_priority, 'PRIORITY_HIGH');
  assert.equal(message.notification.title, alert.title);
});

test('rich payload is data-only (the app draws the card) and still high priority', () => {
  const alert = alertLib.buildRateAlert({ gold24k: 7210, gold22k: 6609.51, silver: 103 }, null, new Date(), { style: 'ivory' });
  const { message } = fcm.buildFcmMessage('tok', alert, 'rich');
  assert.equal(message.notification, undefined);
  assert.equal(message.android.priority, 'HIGH');
  assert.equal(message.android.notification, undefined);
  assert.equal(message.data.type, 'rate_update');
  assert.equal(message.data.style, 'ivory');
  assert.equal(message.data.title, alert.title);
  assert.equal(message.data.gold24k, '7210.00');
  for (const [k, v] of Object.entries(message.data)) assert.equal(typeof v, 'string', k);
});

test('only app versions 1.5 and newer get the rich card', () => {
  for (const v of ['1.5', '1.5.1', '2.0', '10.0.1']) assert.equal(fcm.isRichClient(v), true, v);
  for (const v of ['1.4', '1.1', '1.0', '1.0.9', '0.9', '', null, undefined, 'abc']) assert.equal(fcm.isRichClient(v), false, String(v));
});

test('each device gets the payload its app version can display', async () => {
  const alert = alertLib.buildRateAlert({ gold24k: 1, gold22k: 1, silver: 1 }, null, new Date());
  const seen = {};
  const fetchFn = async (_u, init) => { const m = JSON.parse(init.body).message; seen[m.token] = m; return json(200, {}); };
  await fcm.sendToDevices(['new', 'old'], alert, { projectId: 'p', accessToken: 'a', fetchFn, richTokens: new Set(['new']) });
  assert.equal(seen.new.notification, undefined);
  assert.equal(seen.old.notification.title, alert.title);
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

function fakeStore({ tokens = ['a', 'b', 'c'], versions = {}, last = null, duplicate = false } = {}) {
  const log = { claims: [], recorded: null, finished: null };
  return {
    log,
    async claimRun(i) { log.claims.push(i); return duplicate ? 'duplicate' : { id: 1 }; },
    async lastSentRates() { return last; },
    async listActiveDevices() { return tokens.map((token) => ({ token, appVersion: versions[token] ?? null })); },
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

const run = (store, fetchFn, extra = {}, deps = {}) =>
  push.notifyRatesUpdated({ store, serviceAccount, fetchFn, sleep: noSleep, ...deps }, { rows: rows(), syncRunId: 42, trigger: 'scheduled_sync', ...extra });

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

test('updated apps get the rich card in the chosen style, older apps the classic notification', async () => {
  const store = fakeStore({ tokens: ['new', 'old', 'unknown'], versions: { new: '1.5', old: '1.0' } });
  const bodies = {};
  const fetchFn = async (url, init) => {
    if (String(url).includes('oauth2.googleapis.com')) return json(200, { access_token: 'ya29.test' });
    const m = JSON.parse(init.body).message;
    bodies[m.token] = m;
    return json(200, {});
  };
  const out = await run(store, fetchFn, {}, { style: 'royal' });
  assert.equal(out.outcome, 'sent');
  assert.equal(bodies.new.notification, undefined);
  assert.equal(bodies.new.data.style, 'royal');
  assert.ok(bodies.old.notification);
  assert.ok(bodies.unknown.notification);
});
