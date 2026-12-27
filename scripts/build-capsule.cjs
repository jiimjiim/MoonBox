const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// AIoT 2.0.5 injects the manifest only for an entry named src/app.ux.
// Stage a real src tree without renaming or overwriting the adaptive project.
const root = path.resolve(__dirname, '..');
const stage = fs.mkdtempSync(path.join(root, '.capsule-'));
try {
  fs.copyFileSync(path.join(root, 'package.json'), path.join(stage, 'package.json'));
  fs.cpSync(path.join(root, 'src-capsule'), path.join(stage, 'src'), { recursive: true });
  const common = path.join(root, 'src/common');
  for (const file of fs.readdirSync(common)) {
    if (file.endsWith('.js')) fs.copyFileSync(path.join(common, file), path.join(stage, 'src/common', file));
  }
  execFileSync(process.execPath, [require.resolve('aiot-toolkit/lib/bin.js'), 'build'], {
    cwd: stage, stdio: 'inherit', windowsHide: true
  });
  const app = fs.readFileSync(path.join(stage, 'build/app.js'), 'utf8');
  if (!app.includes('$app_exports$.default.manifest')) throw Error('Missing Vela app entry');
  const manifest = require('../src-capsule/manifest.json');
  const file = manifest.package + '.debug.' + manifest.versionName + '.rpk';
  fs.mkdirSync(path.join(root, 'dist-capsule'), { recursive: true });
  fs.copyFileSync(path.join(stage, 'dist', file), path.join(root, 'dist-capsule', file));
  console.log('Built dist-capsule/' + file);
} finally {
  const real = fs.realpathSync(stage);
  if (path.dirname(real) !== fs.realpathSync(root) || !/^\.capsule-[a-zA-Z0-9]{6}$/.test(path.basename(real))) {
    throw Error('Unexpected build directory');
  }
  fs.rmSync(real, { recursive: true, force: true, maxRetries: 3 });
}
