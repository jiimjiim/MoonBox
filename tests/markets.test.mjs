import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeClock, loadPage } from './runtime.mjs';

const key = 'moonbox_v10_final';
const event = index => ({ detail: { index } });
const stocks = ['hk01810', 'usAAPL', 'usMSFT', 'usNVDA', 'usGOOGL', 'usAMZN', 'usMETA', 'usTSLA', 'usSPCX', 'usANT'];
const indices = ['us.DJI', 'us.IXIC', 'us.INX', 'sh000001', 'sz399001', 'sz399006', 'hkHSI'];
const commodities = ['hf_XAU', 'hf_XAG', 'hf_CL'];
const crypto = ['BTC', 'ETH', 'BNB', 'XRP', 'SOL', 'TRX', 'HYPE', 'ZEC', 'LEO', 'DOGE'];

async function setup(capsule = true, saved = []) {
  const clock = fakeClock(), requests = [], store = { DEVICE_MODE: 'round', [key]: JSON.stringify(saved) };
  const page = await loadPage({ capsule, request: query => requests.push(query), clock: clock.timers, store });
  page.onInit();
  page.showManageModal();
  return { page, clock, requests, store };
}

function selectOnly(page, ids) {
  page.draft.forEach((row, i) => {
    if (row.selected !== ids.includes(row.id)) page.toggleSelect(event(i));
  });
  page.closeManage();
}

function session(id, price, date = '2026-12-24 15:38:12') {
  const f = Array(45).fill('');
  Object.assign(f, { 1: 'Test', 3: price, 4: 100, 30: date, 32: 1.25, 33: 105, 34: 95 });
  return 'v_' + id + '="' + f.join('~') + '";\n';
}

function metal(id) {
  return 'v_' + id + '="80.60,-0.85,80.62,80.63,81.43,80.24,02:44:59,81.29,81.18,0,1,4,2026-12-25,商品";\n';
}

for (const capsule of [true, false]) {
  test((capsule ? 'capsule' : 'adaptive') + ' exposes exactly 30 distinct, correctly grouped assets and local icons', async () => {
    const { page } = await setup(capsule);
    assert.equal(new Set(page.draft.map(row => row.id)).size, 30);
    assert.deepEqual(Array.from(page.choices, c => c.name), crypto);
    [stocks, indices, commodities].forEach((ids, index) => {
      page.selectTab(event(index + 1));
      assert.deepEqual(Array.from(page.choices, c => c.id), ids);
    });
    selectOnly(page, page.draft.map(c => c.id));
    for (const row of page.rows) {
      const bytes = readFileSync((capsule ? 'src-capsule' : 'src') + row.icon);
      assert.equal(bytes.readUInt32BE(16), 64);
      assert.equal(bytes.readUInt32BE(20), 64);
    }
  });
}

test('pinning unselected Xiaomi survives category changes and restart, retired IDs do not leak', async () => {
  const { page, store, requests } = await setup(true, [
    { id: 'ton_usdt', selected: true }, { id: 'hype_usdt', selected: true }, { id: 'ada_usdt', selected: true }
  ]);
  assert.equal(page.rows[0].name, 'HYPE');
  const initial = page.selectedCount;
  page.selectTab(event(1));
  page.moveToTop(event(page.choices[0].index));
  assert.ok(page.choices[0].pinned);
  page.selectTab(event(2));
  page.toggleSelect(event(page.choices.at(-1).index));
  page.selectTab(event(3));
  page.toggleSelect(event(page.choices[2].index));
  assert.equal(page.selectedCount, initial + 3);
  page.closeManage();
  assert.equal(page.rows[0].id, 'hk01810');
  assert.equal(requests.at(-1).url.split('q=')[1], 'hk01810,hkHSI,hf_CL');
  const reloaded = await setup(false, JSON.parse(store[key]));
  assert.deepEqual(Array.from(reloaded.page.rows, c => c.id), Array.from(page.rows, c => c.id));
  assert.equal(reloaded.page.draft.length, 30);
});

test('all 30 resolve in three requests, out of order, with price units and trading day timestamps', async () => {
  const { page, requests, clock } = await setup();
  requests.length = 0;
  selectOnly(page, page.draft.map(row => row.id));
  assert.equal(requests.length, 3);
  const [batch, sessions, leo] = requests;
  assert.equal(batch.responseType, undefined);
  assert.equal(leo.responseType, undefined);
  assert.equal(sessions.responseType, 'text');
  const symbols = JSON.parse(new URL(batch.url).searchParams.get('symbols'));
  assert.deepEqual(symbols, crypto.filter(c => c !== 'LEO').map(c => c + 'USDT'));
  assert.ok(leo.url.endsWith('/leo_usdt'));
  assert.deepEqual(sessions.url.split('q=')[1].split(','), [...stocks, ...indices, ...commodities]);
  const lookup = id => page.rows.find(row => row.id === id);
  leo.success({ data: { last: '8.921', low24hr: '8.5', high24hr: '9', percentChange: '0.13' } });
  assert.equal(lookup('leo_usdt').price, '$8.921');
  const text = [...stocks, ...indices].reverse().map((id, i) => session(id, 100 + i / 10,
    id.startsWith('hk') ? '2026/12/24 12:00:10' : '20261225151230')).join('') + commodities.map(metal).join('');
  sessions.success({ data: text });
  assert.equal(lookup('hk01810').price, 'HK$101.60');
  assert.equal(lookup('hk01810').asOf, '12-24 12:00');
  assert.equal(lookup('us.DJI').price, '100.60');
  assert.equal(lookup('sz399006').asOf, '12-25 15:12');
  assert.equal(lookup('usANT').price, '$100.70');
  assert.equal(lookup('usSPCX').amp, '10.00');
  assert.equal(lookup('hf_CL').trend, '↓ -0.85%');
  assert.equal(lookup('hf_CL').amp, '1.46');
  assert.equal(lookup('hf_XAG').asOf, '12-25 02:44');
  batch.success({ data: symbols.map(symbol => ({ symbol, openPrice: 10, lastPrice: 10, highPrice: 11, lowPrice: 9 })) });
  assert.equal(clock.count(), 1);
  assert.ok(page.rows.every(c => c.trend && c.price !== '离线'));
});

test('a broken quote does not contaminate another row, run remote code or overwrite a later selection', async () => {
  const { page, requests, clock } = await setup();
  selectOnly(page, ['hk01810', 'usANT', 'hf_XAU']);
  assert.equal(requests.length, 2);
  requests[1].success({ data: 'bad();v_usANT="broken";' + metal('hf_XAU') + session('usTSLA', 105) });
  assert.deepEqual(Array.from(page.rows, row => row.price), ['离线', '离线', '$80.60']);
  page.manualRefresh();
  page.showManageModal();
  selectOnly(page, ['hk01810']);
  requests[3].success({ data: session('hk01810', 99) });
  requests[2].success({ data: session('hk01810', 101) });
  assert.equal(page.rows[0].price, 'HK$99.00');
  assert.equal(clock.count(), 1);
});

test('a slow session quote cannot hold a successful crypto quote hostage', async () => {
  const { page, requests, clock } = await setup();
  selectOnly(page, ['leo_usdt', 'usSPCX']);
  const sole = requests.find(r => r.url.includes('gateapi'));
  sole.success({ data: { last: 9, low24hr: 8, high24hr: 10, percentChange: 1 } });
  clock.advance(12000);
  assert.equal(page.rows[0].price, '$9.000');
  assert.equal(page.rows[1].price, '离线');
  page.manualRefresh();
  assert.equal(requests.length, 5);
});
