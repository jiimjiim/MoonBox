import storage from '@system.storage';
import { DEFAULT_COINS } from './constants.js';
import { EMPTY } from './market.js';

const KEY = 'moonbox_v10_final';

export function restore(saved) {
  const available = {};
  const coins = [];
  DEFAULT_COINS.forEach(c => { available[c.id] = { ...c, ...EMPTY }; });
  if (Array.isArray(saved)) {
    saved.forEach(entry => {
      const coin = entry && available[entry.id];
      if (!coin || coin.id !== entry.id) return;
      if (typeof entry.selected === 'boolean') coin.selected = entry.selected;
      coins.push(coin);
      delete available[entry.id];
    });
  }
  // Keep the user's pinned order and append any newly supported coins.
  DEFAULT_COINS.forEach(c => {
    if (available[c.id]) coins.push(available[c.id]);
  });
  return coins;
}

export function load(callback) {
  storage.get({
    key: KEY,
    success(data) {
      let saved;
      try { saved = data && JSON.parse(data); } catch (e) { saved = null; }
      callback(restore(saved));
    },
    fail() { callback(restore(null)); }
  });
}

export function save(coins) {
  const state = coins.map(c => ({ id: c.id, selected: c.selected }));
  storage.set({ key: KEY, value: JSON.stringify(state) });
}
