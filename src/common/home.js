import storage from '@system.storage';
import brightness from '@system.brightness';
import device from '@system.device';
import vibrator from '@system.vibrator';
import prompt from '@system.prompt';
import createFeed from './api.js';
import { load, save } from './config.js';
import { APP_MODES, GROUPS } from './constants.js';
import { EMPTY } from './market.js';

export default function createHome(adaptive) {
  let feed = createFeed();
  let coins;
  let timer = null;
  let hidden = false;
  let destroyed = false;
  let nextRefresh = 0;
  let lastMinute = -1;

  let haptics = false;

  function vibrate(mode) {
    if (haptics) vibrator.vibrate({ mode });
  }

  function stopClock() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  return {
    data: {
      deviceMode: adaptive ? '' : 'capsule',
      statusMsg: '--:--',
      countdown: APP_MODES[0].value,
      currentModeIndex: 0,
      showPicker: false,
      showDetail: false,
      showManage: false,
      activeCoin: {},
      groups: GROUPS,
      activeTab: 0,
      choices: [],
      selectedCount: 0,
      draft: [],
      rows: []
    },

    onInit() {
      if (destroyed) {
        feed = createFeed();
        coins = null;
        hidden = destroyed = false;
        lastMinute = -1;
        nextRefresh = 0;
      }
      const session = feed;
      // Calling the native vibrator in Vela 4.0's emulator aborts the process.
      device.getInfo({
        success(info) { haptics = info.model !== 'Emulator-Vela' && info.product !== 'Emulator-Vela'; },
        fail() { haptics = true; }
      });
      // Layout and watchlist are independent storage reads.
      if (adaptive) {
        const setLayout = mode => {
          if (destroyed || feed !== session) return;
          if (mode === 'pro' || mode === 'round') this.deviceMode = mode;
          else this.showPicker = true;
          this.resume();
        };
        storage.get({ key: 'DEVICE_MODE', success: setLayout, fail: () => setLayout('') });
      }
      load(list => {
        if (destroyed || feed !== session) return;
        coins = list;
        this.rows = coins.filter(c => c.selected);
        this.resume();
      });
    },

    onShow() {
      if (destroyed) return;
      if (hidden && this.currentModeIndex === 2) brightness.setKeepScreenOn({ keepScreenOn: true });
      hidden = false;
      this.resume();
    },

    onHide() {
      hidden = true;
      stopClock();
      if (feed.busy()) nextRefresh = 0;
      feed.cancel();
      if (this.currentModeIndex === 2) brightness.setKeepScreenOn({ keepScreenOn: false });
    },

    onDestroy() {
      destroyed = true;
      if (!hidden) this.onHide();
    },

    resume() {
      if (hidden || destroyed || !coins || !this.deviceMode || this.showManage ||
          this.showPicker || this.showDetail || timer !== null) return;
      this.tick();
      timer = setInterval(() => this.tick(), 1000);
    },

    tick() {
      const now = Date.now();
      const minute = Math.floor(now / 60000);
      if (minute !== lastMinute) {
        lastMinute = minute;
        const time = new Date(now);
        const h = time.getHours();
        const m = time.getMinutes();
        this.statusMsg = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
      }
      // A watch can resync its wall clock backwards after reconnecting.
      const left = Math.ceil((nextRefresh - now) / 1000);
      if (left <= 0 || left > APP_MODES[this.currentModeIndex].value) this.refreshAll();
      else this.countdown = left;
    },

    resetCountdown() {
      this.countdown = APP_MODES[this.currentModeIndex].value;
      nextRefresh = Date.now() + this.countdown * 1000;
    },

    refreshAll() {
      if (hidden || destroyed || !coins || this.showManage || this.showPicker || this.showDetail) return;
      this.resetCountdown();
      feed.refresh(this.rows);
    },

    manualRefresh() {
      if (feed.busy() || this.showManage) return;
      vibrate('short');
      this.refreshAll();
    },

    switchMode() {
      this.currentModeIndex = (this.currentModeIndex + 1) % APP_MODES.length;
      this.resetCountdown();
      const keep = this.currentModeIndex === 2;
      vibrate(keep ? 'long' : 'short');
      brightness.setKeepScreenOn({ keepScreenOn: keep });
      if (keep) prompt.showToast({ message: '常亮模式！' });
    },

    triggerPicker() {
      stopClock();
      vibrate('long');
      this.showPicker = true;
    },

    handlePickerSelect(e) {
      vibrate('short');
      this.deviceMode = e.detail.mode;
      this.showPicker = false;
      storage.set({ key: 'DEVICE_MODE', value: this.deviceMode });
      this.resume();
    },

    openDetail(item) {
      stopClock();
      this.activeCoin = item;
      this.showDetail = true;
      vibrate('short');
    },

    closeDetail() {
      vibrate('short');
      this.showDetail = false;
      this.resume();
    },

    showManageModal() {
      if (!coins || this.showManage || this.showDetail || this.showPicker) return;
      stopClock();
      vibrate('short');
      // Editing does not mutate the live rows or trigger a network request.
      this.draft = coins.map(c => ({ id: c.id, name: c.name, group: c.group, selected: c.selected }));
      this.updateChoices();
      this.showManage = true;
    },

    updateChoices() {
      const visible = [];
      let count = 0;
      this.draft.forEach((item, index) => {
        const pinned = item.selected && count === 0;
        if (item.selected) count++;
        if (item.group === this.activeTab) visible.push({ ...item, index, pinned });
      });
      this.choices = visible;
      this.selectedCount = count;
    },

    selectTab(e) {
      this.activeTab = e.detail.index;
      this.updateChoices();
    },

    toggleSelect(e) {
      const item = this.draft[e.detail.index];
      item.selected = !item.selected;
      this.updateChoices();
      vibrate('short');
    },

    moveToTop(e) {
      const index = e.detail.index;
      const list = this.draft.slice();
      const item = list.splice(index, 1)[0];
      item.selected = true;
      list.unshift(item);
      this.draft = list;
      this.updateChoices();
      vibrate('long');
    },

    closeManage() {
      const changed = this.draft.some((c, i) => c.id !== coins[i].id || c.selected !== coins[i].selected);
      if (changed) {
        const byId = {};
        coins.forEach(c => { byId[c.id] = c; });
        let selectionChanged = false;
        coins = this.draft.map(c => {
          const coin = byId[c.id];
          if (coin.selected !== c.selected) {
            selectionChanged = true;
            coin.selected = c.selected;
            if (c.selected) return { ...coin, ...EMPTY };
          }
          return coin;
        });
        if (selectionChanged) {
          feed.cancel();
          nextRefresh = 0;
        }
        this.rows = coins.filter(c => c.selected);
        save(coins);
        const list = this.$element('watchlist');
        if (list && list.scrollTo) list.scrollTo({ index: 0, behavior: 'instant' });
      }
      this.showManage = false;
      this.draft = [];
      this.choices = [];
      vibrate('short');
      this.resume();
    },

    onBackPress() {
      if (this.showDetail) this.closeDetail();
      else if (this.showManage) this.closeManage();
      else if (this.showPicker && this.deviceMode) {
        this.showPicker = false;
        this.resume();
      } else return false;
      return true;
    }
  };
}
