// Cross-shell deploy script (PowerShell, cmd, Git Bash).
// Runs the CLIs directly through Node without a shell, so no shell
// (notably Git Bash / MSYS) can rewrite "/Sparta/" into a Windows path.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ngBin = path.join(root, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');
const ghpagesBin = path.join(root, 'node_modules', 'angular-cli-ghpages', 'angular-cli-ghpages');

function run(script, args) {
  console.log(`\n> ${path.basename(script)} ${args.join(' ')}`);
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(ngBin, ['build', '--base-href=/Sparta/']);
run(ghpagesBin, ['--dir=dist/sparta/browser']);
