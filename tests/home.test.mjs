import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeClock, loadPage } from './runtime.mjs';

const key = 'moonbox_v10_final';
const tick = symbol => ({ symbol, openPrice: '10', lastPrice: '11', highPrice: '12', lowPrice: '8' });
const gate = { last: '12', high24hr: '15', low24hr: '10', percentChange: '-1.23' };
const symbols = req => JSON.parse(new URL(req.url).searchParams.get('symbols'));
const result = req => req.success({ code: 200, data: JSON.stringify(symbols(req).map(tick).reverse()) });
const event = index => ({ detail: { index } });

async function setup(opts = {}) {
  const clock = fakeClock();
  const requests = [];
  const store = { DEVICE_MODE: 'pro', ...opts.store };
  const page = await loadPage({ request: req => requests.push(req), clock: clock.timers, ...opts, store });
  page.onInit();
  page.onShow();
  return { page, clock, requests, store };
}

for (const capsule of [true, false]) {
  test((capsule ? 'capsule' : 'adaptive') + ' uses one batch, stable rows, and the actual refresh interval', async () => {
    const { page, clock, requests } = await setup({ capsule });
    assert.equal(requests.length, 1);
    assert.deepEqual(symbols(requests[0]), ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT', 'DOGEUSDT']);
    const [btc] = page.rows;
    for (let i = 0; i < 12; i++) page.manualRefresh();
    assert.equal(requests.length, 1);
    result(requests[0]);
    assert.equal(page.rows.at(-1).price, '$11.0000');
    assert.equal(btc.trend, '↑ 10.00%');
    assert.equal(btc.amp, '50.00');
    page.switchMode();
    page.switchMode();
    clock.advance(14999);
    assert.equal(requests.length, 1);
    clock.advance(1);
    assert.equal(requests.length, 2);
    page.openDetail(btc);
    const quotes = symbols(requests[1]).map(tick);
    quotes[0].highPrice = '14';
    quotes[0].openPrice = '12';
    requests[1].success({ data: quotes });
    assert.equal(page.rows[0], btc);
    assert.equal(page.activeCoin.high, '14.00');
    assert.equal(btc.trend, '↓ -8.33%');
    assert.equal(clock.count(), 0);
    clock.advance(16000);
    assert.equal(requests.length, 2);
    page.closeDetail();
    assert.equal(requests.length, 3);
    page.onDestroy();
    assert.equal(clock.count(), 0);
  });
}

test('old saved order survives upgrades, HYPE is opt-in and saves immediately', async () => {
  const saved = [{ id: 'eth_usdt', selected: true }, { id: 'gone' }, { id: 'eth_usdt', selected: false }];
  let scrolled;
  const { page, store, requests } = await setup({ scrollTo: e => { scrolled = e.index; }, store: { [key]: JSON.stringify(saved) } });
  assert.equal(page.rows[0].name, 'ETH');
  const oldRows = page.rows;
  page.showManageModal();
  assert.equal(page.draft.length, 30);
  const hype = page.draft.findIndex(c => c.name === 'HYPE');
  assert.equal(page.draft[hype].selected, false);
  page.toggleSelect(event(hype));
  page.moveToTop(event(hype));
  assert.equal(page.rows, oldRows);
  page.closeManage();
  assert.equal(requests.length, 2);
  assert.equal(scrolled, 0);
  assert.equal(symbols(requests[1])[0], 'HYPEUSDT');
  assert.equal(page.rows[0].icon, '/common/hype.png');
  result(requests[1]);
  assert.equal(page.rows[0].price, '$11.00');
  requests[0].success({ data: [{ ...tick('ETHUSDT'), lastPrice: '4' }] });
  assert.equal(page.rows[1].price, '$11.00');
  assert.deepEqual(JSON.parse(store[key])[0], { id: 'hype_usdt', selected: true });
  const reloaded = await setup({ store, capsule: true });
  assert.equal(reloaded.page.rows[0].name, 'HYPE');
  for (const root of ['src', 'src-capsule']) {
    const icon = readFileSync(root + page.rows[0].icon);
    assert.equal(icon.readUInt32BE(16), 64);
    assert.equal(icon.readUInt32BE(20), 64);
  }
});

test('no refresh for unchanged, reordered, or empty watchlist', async () => {
  const { page, clock, requests } = await setup();
  result(requests[0]);
  page.showManageModal();
  page.closeManage();
  page.showManageModal();
  page.moveToTop(event(2));
  page.closeManage();
  assert.equal(page.rows[0].name, 'BNB');
  assert.equal(page.rows[0].price, '$11.00');
  page.showManageModal();
  page.draft.forEach((c, i) => { if (c.selected) page.toggleSelect(event(i)); });
  page.closeManage();
  assert.equal(page.rows.length, 0);
  page.manualRefresh();
  clock.advance(61000);
  assert.equal(requests.length, 1);
});

test('only missing or malformed tickers use Gate, at most two at a time', async () => {
  const { page, requests, clock } = await setup();
  requests[0].success({ data: [tick('BTCUSDT'), tick('BTCUSDT'), tick('OTHER'), null,
    { ...tick('ETHUSDT'), lowPrice: '0' }, { ...tick('SOLUSDT'), lastPrice: 'NaN' }] });
  assert.equal(requests.length, 3);
  assert.ok(requests[1].url.endsWith('eth_usdt'));
  assert.ok(requests[2].url.endsWith('bnb_usdt'));
  requests[1].success({ data: gate });
  assert.equal(requests.length, 4);
  requests[1].fail();
  assert.equal(requests.length, 4);
  for (let i = 2; i < 6; i++) requests[i].success({ data: JSON.stringify(gate) });
  assert.equal(requests.length, 6);
  assert.equal(page.rows[0].price, '$11.00');
  assert.equal(page.rows[1].trend, '↓ -1.23%');
  assert.equal(page.rows[5].price, '$12.0000');
  assert.equal(clock.count(), 1);
});

test('timeout ignores late data, bounds retries and eventually probes Binance again', async () => {
  const { page, clock, requests } = await setup();
  clock.advance(4000);
  assert.equal(requests.length, 3);
  result(requests[0]);
  assert.equal(page.rows[0].price, '---');
  clock.advance(8000);
  assert.ok(page.rows.every(c => c.price === '离线'));
  requests[1].success({ data: gate });
  assert.equal(page.rows[0].price, '离线');
  page.manualRefresh();
  assert.ok(requests[3].url.includes('gateapi'));
  page.onHide();
  assert.equal(clock.count(), 0);
  clock.advance(300000);
  page.onShow();
  assert.ok(requests.at(-1).url.includes('binance'));
  result(requests.at(-1));
  assert.equal(page.rows[0].price, '$11.00');
});

test('storage failure, layout picker and hide/show never duplicate timers or requests', async () => {
  const { page, requests, clock, store } = await setup({ read: args => args.fail() });
  assert.equal(page.showPicker, true);
  assert.equal(clock.count(), 0);
  page.handlePickerSelect({ detail: { mode: 'round' } });
  assert.equal(store.DEVICE_MODE, 'round');
  result(requests[0]);
  page.triggerPicker();
  page.handlePickerSelect({ detail: { mode: 'pro' } });
  page.onHide();
  page.onShow();
  page.onShow();
  assert.equal(requests.length, 1);
  assert.equal(clock.count(), 1);
  clock.advance(60000);
  assert.equal(requests.length, 2);
  page.onDestroy();
  result(requests[1]);
  assert.equal(clock.count(), 0);
});

test('malformed and failed responses do not leave stale price or 24h data', async () => {
  const { page, requests, clock } = await setup({ store: { [key]: 'bad json' } });
  result(requests[0]);
  page.manualRefresh();
  requests[1].success({ code: 429, data: 'busy' });
  requests[2].fail();
  requests[3].success({ data: '{' });
  requests[4].success({ data: { result: 'false' } });
  for (let i = 5; i < 8; i++) requests[i].fail();
  assert.ok(page.rows.every(c => c.price === '离线' && c.amp === '--' && !c.trend));
  assert.equal(clock.count(), 1);
});

test('only the Vela emulator suppresses hardware vibration', async () => {
  for (const model of ['Emulator-Vela', 'Watch']) {
    const vibrations = [], keep = [];
    const { page, requests, clock } = await setup({
      model, buzz: event => vibrations.push(event.mode), screen: event => keep.push(event.keepScreenOn)
    });
    result(requests[0]);
    page.switchMode();
    page.switchMode();
    page.onHide();
    page.onShow();
    page.onDestroy();
    assert.deepEqual(vibrations, model === 'Watch' ? ['short', 'long'] : []);
    assert.deepEqual(keep, [false, true, false, true, false]);
    assert.equal(clock.count(), 0);
  }
});

test('pending startup callbacks cannot restart a hidden or destroyed page', async () => {
  const reads = [];
  const { page, clock, requests } = await setup({ read: args => reads.push(args) });
  page.onHide();
  reads[1].success('');
  reads[0].success('round');
  assert.equal(requests.length, 0);
  assert.equal(clock.count(), 0);
  page.onShow();
  assert.equal(requests.length, 1);
  page.onDestroy();
  requests[0].fail();
  assert.equal(requests.length, 1);
  assert.equal(clock.count(), 0);

  const pending = await setup({ read: args => reads.push(args) });
  pending.page.onDestroy();
  reads[2].success('round');
  reads[3].fail();
  assert.equal(pending.clock.count(), 0);
  assert.equal(pending.requests.length, 0);
});

test('a backwards clock sync does not block refresh or keep the fallback active', async () => {
  const { page, clock, requests } = await setup();
  requests[0].fail();
  for (let i = 1; i <= 6; i++) requests[i].success({ data: gate });
  page.onHide();
  clock.advance(-3600000);
  page.onShow();
  assert.equal(page.countdown, 60);
  assert.equal(requests.length, 8);
  assert.ok(requests[7].url.includes('binance'));
  result(requests[7]);
  assert.equal(clock.count(), 1);
});

test('the 15-second mode restores its screen setting even inside a detail sheet', async () => {
  const keep = [];
  const { page, requests, clock } = await setup({ screen: e => keep.push(e.keepScreenOn) });
  result(requests[0]);
  page.switchMode();
  page.switchMode();
  page.openDetail(page.rows[0]);
  page.onHide();
  page.onShow();
  assert.deepEqual(keep, [false, true, false, true]);
  assert.equal(clock.count(), 0);
  page.onBackPress();
  assert.equal(clock.count(), 1);
});

test('reopening the same page definition ignores stale storage callbacks', async () => {
  const reads = [];
  const { page, requests } = await setup({ read: args => reads.push(args) });
  page.onDestroy();
  Object.assign(page, page.data);
  page.onInit();
  reads[0].success('round');
  reads[1].success('');
  assert.equal(requests.length, 0);
  reads[2].success('pro');
  reads[3].success('');
  assert.equal(page.deviceMode, 'pro');
  assert.equal(requests.length, 1);
});
