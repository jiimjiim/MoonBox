import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import vm from 'node:vm';

// Evaluate the actual .ux entry script and its modules with only @system and timers stubbed.
export async function loadPage({ capsule = false, base, store = {}, request, clock, read, screen, model, buzz, scrollTo } = {}) {
  const runtime = vm.createContext({ console, setTimeout, clearTimeout, setInterval, clearInterval, ...clock });
  const system = {
    '@system.fetch': { fetch: request },
    '@system.device': { getInfo: args => args.success({ model }) },
    '@system.vibrator': { vibrate: buzz || (() => {}) },
    '@system.brightness': { setKeepScreenOn: screen || (() => {}) },
    '@system.prompt': { showToast() {} },
    '@system.storage': {
      get: read || (args => args.success(store[args.key])),
      set({ key, value }) { store[key] = value; }
    }
  };
  const modules = new Map();
  function resolve(specifier, importer) {
    const identifier = specifier.startsWith('.')
      ? path.join(path.dirname(importer.identifier), specifier) : specifier;
    if (modules.has(identifier)) return modules.get(identifier);
    let module;
    const options = { identifier, context: runtime };
    if (system[identifier]) {
      module = new vm.SyntheticModule(['default'], function () {
        this.setExport('default', system[identifier]);
      }, options);
    } else {
      let source = base ? execFileSync('git', ['show', base + ':' + identifier], { encoding: 'utf8' })
        : readFileSync(identifier, 'utf8');
      if (identifier.endsWith('.ux')) source = source.split('<script>')[1].split('</script>')[0];
      module = new vm.SourceTextModule(source, options);
    }
    modules.set(identifier, module);
    return module;
  }
  const entry = resolve((capsule ? 'src-capsule' : 'src') + '/pages/index/index.ux');
  await entry.link(resolve);
  await entry.evaluate();
  const script = entry.namespace.default;
  return { ...script, ...script.data, $element: () => ({ scrollTo }) };
}

export function fakeClock() {
  let now = 1800000000000;
  const jobs = new Map();
  let id = 0;
  function add(fn, ms, interval = false) {
    jobs.set(++id, { fn, due: now + ms, interval: interval && ms });
    return id;
  }
  const remove = key => jobs.delete(key);
  return {
    timers: {
      Date: class extends Date { static now() { return now; } },
      setTimeout: add,
      setInterval: (fn, ms) => add(fn, ms, true),
      clearTimeout: remove, clearInterval: remove
    },
    count: () => jobs.size,
    advance(ms) {
      const end = now + ms;
      while (jobs.size) {
        const [key, job] = [...jobs].sort((a, b) => a[1].due - b[1].due)[0];
        if (job.due > end) break;
        now = job.due;
        if (job.interval) job.due += job.interval;
        else remove(key);
        job.fn();
      }
      now = end;
    }
  };
}
