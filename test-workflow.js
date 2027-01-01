// Workflow tests (coverage burn 2026-12-21, second pass): the shell inside .github/workflows/test.yml,
// run as GitHub runs it (`bash -e`), taken from the file itself so the test cannot drift from it.
//  - smoke step: which deployment a branch is checked against;
//  - refresh job: the bot commit that writes corrections to main (against a local bare origin).
// No network. Run through test.js (`node test.js`); exported as (ok) => Promise.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const yml = fs.readFileSync(path.join(__dirname, '.github', 'workflows', 'test.yml'), 'utf8');
// The `run: |` block of a named step, unindented.
function script(step) {
  const lines = yml.split('\n');
  const i = lines.findIndex(l => l.trim() === '- name: ' + step);
  if (i === -1 || lines[i + 1].trim() !== 'run: |') return '';
  const body = [], pad = lines[i + 1].search(/\S/) + 2;
  for (let j = i + 2; j < lines.length && (!lines[j].trim() || lines[j].search(/\S/) >= pad); j++) body.push(lines[j].slice(pad));
  return body.join('\n');
}

module.exports = async function workflowTests(ok) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-workflow-'));
  // Git reads no user or system config here, and no GIT_* variable of the caller leaks in.
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const run = (cmd, args, cwd, env) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 30000,
    env: Object.assign(clean, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }, env) });
  try {
    // --- smoke step: branch → URL ------------------------------------------------------------------
    const smoke = script('smoke the deployed endpoint');
    ok(/node smoke\.js/.test(smoke), 'workflow: the smoke step is found in test.yml');
    const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'node'), '#!/bin/sh\necho "$@"\nexit ${STUB_EXIT:-0}\n', { mode: 0o755 });
    const handed = path.join(tmp, 'github-env'); // GitHub reads this file into the env of the steps that follow
    const target = (branch, exit) => run('bash', ['-e', '-c', smoke], tmp, { PATH: bin + ':' + process.env.PATH, GITHUB_REF_NAME: branch, GITHUB_SHA: 'abc123', GITHUB_ENV: handed, STUB_EXIT: String(exit || 0) });
    [['main', 'https://openvehicle.dawnstudio.app'],
      ['dawn-chrome', 'https://dawn-chrome.openvehicle.pages.dev'],
      ['Feature/New_Card', 'https://feature-new-card.openvehicle.pages.dev'],
      ['-x-', 'https://x.openvehicle.pages.dev'],
      ['main-fix', 'https://main-fix.openvehicle.pages.dev'],
      ['worktree-coverage-burn-2026-12-21', 'https://worktree-coverage-burn-2026.openvehicle.pages.dev']
    ].forEach(([branch, url]) => {
      fs.writeFileSync(handed, '');
      const r = target(branch);
      ok(r.status === 0 && r.stdout.trim() === 'smoke.js ' + url + ' abc123', 'workflow: branch ' + branch + ' is smoked at ' + url + ' for this commit → ' + (r.stdout + r.stderr).trim());
      ok(fs.readFileSync(handed, 'utf8') === 'BASE=' + url + '\n', 'workflow: the SDK check of branch ' + branch + ' gets the same URL');
    });
    ok(/node smoke-mcp\.mjs "\$BASE" "\$GITHUB_SHA"/.test(script('the official MCP SDK clients get the same answers from /mcp')), 'workflow: the SDK clients check that URL for this commit');
    ok(target('main', 1).status === 1, 'workflow: a red smoke makes the step red');

    // --- refresh job: order, then the commit step -----------------------------------------------------
    const job = yml.slice(yml.indexOf('\n  refresh:'));
    const at = ['- run: node build-refs.js', '- run: node test.js', '- name: commit corrections, if any'].map(s => job.indexOf(s));
    ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2] && !/continue-on-error/.test(job), 'workflow: refresh regenerates, then the full suite gates, then commits');
    const commit = script('commit corrections, if any');
    ok(/git push/.test(commit), 'workflow: the commit step is found in test.yml');
    const origin = path.join(tmp, 'origin.git'), work = path.join(tmp, 'work');
    const git = (...args) => run('git', args, work);
    run('git', ['init', '-q', '--bare', '-b', 'main', origin], tmp);
    run('git', ['clone', '-q', origin, work], tmp);
    git('checkout', '-q', '-B', 'main');
    ['refs.json', 'index.html', 'vehicle.js'].forEach(f => fs.writeFileSync(path.join(work, f), 'old\n'));
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'seed');
    git('push', '-q', '-u', 'origin', 'main');
    const head = () => run('git', ['rev-parse', 'main'], origin).stdout.trim();
    const step = () => run('bash', ['-e', '-c', commit], work);

    const seed = head();
    let r = step();
    ok(/^[0-9a-f]{40}$/.test(seed) && r.status === 0 && /canon unchanged/.test(r.stdout) && head() === seed, 'workflow: canon unchanged → no commit, green → ' + r.stderr.trim());
    fs.writeFileSync(path.join(work, 'refs.json'), 'new\n');
    fs.writeFileSync(path.join(work, 'index.html'), 'new\n');
    fs.writeFileSync(path.join(work, 'vehicle.js'), 'stray\n');
    r = step();
    const show = run('git', ['show', '--name-only', '--format=%an|%s', 'main'], origin).stdout.trim().split('\n').filter(Boolean);
    ok(r.status === 0 && head() !== seed && /^openvehicle-refresh\[bot\]\|refs: canon changed — corrections recorded \(\d{4}-\d{2}-\d{2}\)$/.test(show[0]), 'workflow: canon changed → one bot commit pushed to main → ' + show[0] + r.stderr.trim().slice(0, 200));
    ok(show.slice(1).sort().join() === 'index.html,refs.json', 'workflow: the bot commits only refs.json + index.html, never a stray edit → ' + show.slice(1).join());
    // Someone pushed to main while the refresh ran: the step must be red and must not overwrite them.
    const other = path.join(tmp, 'other');
    run('git', ['clone', '-q', origin, other], tmp);
    run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'meanwhile'], other);
    run('git', ['push', '-q', 'origin', 'main'], other);
    const theirs = head();
    fs.writeFileSync(path.join(work, 'refs.json'), 'newer\n');
    r = step();
    ok(r.status !== 0 && head() === theirs, 'workflow: main moved during the refresh → red, the other commit is not overwritten');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
