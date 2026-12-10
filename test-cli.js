// CLI tests (coverage burn 2026-12-08): build-refs.js main() — the daily refresh gate. Runs the real
// script as a child process in a throwaway copy of the repo files, against a fixture canon page
// (--canon), so nothing here touches the network or the working tree. Covers: --check exit codes,
// "no canon changes" vs recorded correction, --date, writes only what changed, idempotent re-run,
// a broken canon page / missing --canon file fails without writing.
// Run through test.js (`node test.js`); exported as (ok) => void so it shares the counters.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const V = require('./vehicle.js');

module.exports = function cliTests(ok) {
  const here = __dirname;
  const FILES = ['build-refs.js', 'vehicle.js', 'refs.json', 'sections.json', 'index.html'];
  const tmps = [];
  const sandbox = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-cli-'));
    tmps.push(d);
    FILES.forEach(f => fs.copyFileSync(path.join(here, f), path.join(d, f)));
    return d;
  };
  const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
  const run = (d, args) => spawnSync(process.execPath, ['build-refs.js'].concat(args), { cwd: d, encoding: 'utf8', timeout: 30000 });
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const block = (v) => /\n/.test(v) ? '<div>' + v.split('\n').map(p => '<p>' + esc(p) + '</p>').join('') + '</div>' : '<p>' + esc(v) + '</p>';
  const registry = JSON.parse(fs.readFileSync(path.join(here, 'refs.json'), 'utf8'));
  const live = registry.refs.filter(r => !r.withdrawn);
  // A canon page that says exactly what refs.json says today; edit(r) may change one section's text.
  const canon = (edit) => '<!DOCTYPE html><html><body><main>' + live.map(r =>
    '<h2>' + esc(r.source.section) + '</h2>\n' + block(edit ? edit(r) : r.value)).join('\n') + '</main></body></html>';
  const target = live[0];
  const edited = (r) => r === target ? r.value + '（已改）' : r.value;

  try {
    // 1. Canon unchanged: --check passes, says so, writes nothing.
    let d = sandbox();
    fs.writeFileSync(path.join(d, 'canon.html'), canon());
    let r = run(d, ['--canon', 'canon.html', '--check', '--date', '2030-01-01']);
    ok(r.status === 0, 'CLI --check on an unchanged canon exits 0 (' + (r.stderr || '').trim().slice(0, 200) + ')');
    ok(/no canon changes/.test(r.stdout) && new RegExp(live.length + ' canon sections → ' + registry.refs.length + ' refs').test(r.stdout),
      'CLI reports section/ref counts and "no canon changes"');
    ok(read(d, 'refs.json') === read(here, 'refs.json') && read(d, 'index.html') === read(here, 'index.html'), 'CLI --check never writes files');
    // Write mode on an unchanged canon: up to date, nothing written.
    r = run(d, ['--canon', 'canon.html', '--date', '2030-01-01']);
    ok(r.status === 0 && /up to date/.test(r.stdout), 'CLI write mode on an unchanged canon says "up to date"');
    ok(read(d, 'refs.json') === read(here, 'refs.json'), 'CLI write mode on an unchanged canon leaves refs.json byte-identical');

    // 2. Canon text changed: --check fails red (the CI gate), names the stale file, writes nothing.
    d = sandbox();
    fs.writeFileSync(path.join(d, 'canon.html'), canon(edited));
    r = run(d, ['--canon', 'canon.html', '--check', '--date', '2030-01-02']);
    ok(r.status === 1, 'CLI --check on a changed canon exits 1');
    ok(/FAIL out of date: .*refs/.test(r.stderr) && /run node build-refs\.js/.test(r.stderr), 'CLI --check names refs as out of date and says how to fix');
    ok(read(d, 'refs.json') === read(here, 'refs.json'), 'CLI --check on a changed canon still writes nothing');

    // 3. Write mode records the change as a correction dated by --date; re-run is idempotent.
    r = run(d, ['--canon', 'canon.html', '--date', '2030-01-02']);
    ok(r.status === 0 && /wrote .*refs/.test(r.stdout), 'CLI write mode on a changed canon writes refs.json');
    const out = JSON.parse(read(d, 'refs.json'));
    const t = out.refs.find(x => x.id === target.id);
    const last = t.corrections[t.corrections.length - 1];
    ok(t.value === target.value + '（已改）', 'written ref carries the new canon text');
    ok(last && last.kind === 'changed' && last.date === '2030-01-02' && last.old === target.value, 'written correction: kind changed, --date, old text kept');
    ok(out.updated === '2030-01-02', 'written registry `updated` moves to --date');
    ok(out.refs.every(x => V.refProblems(x).length === 0), 'every written ref passes refProblems');
    ok(/\n$/.test(read(d, 'refs.json')) && read(d, 'refs.json') === JSON.stringify(out, null, 2) + '\n', 'refs.json written as 2-space JSON with trailing newline');
    const once = read(d, 'refs.json');
    r = run(d, ['--canon', 'canon.html', '--check', '--date', '2030-01-03']);
    ok(r.status === 0, 'CLI --check passes right after a write (generator output is stable)');
    r = run(d, ['--canon', 'canon.html', '--date', '2030-01-03']);
    ok(r.status === 0 && /up to date/.test(r.stdout) && read(d, 'refs.json') === once, 'CLI re-run on the same canon adds no correction (idempotent)');

    // 4. Broken canon page: red, nothing written.
    d = sandbox();
    fs.writeFileSync(path.join(d, 'canon.html'), '<html><body><p>maintenance</p></body></html>');
    r = run(d, ['--canon', 'canon.html', '--date', '2030-01-04']);
    ok(r.status === 1 && /FAIL canon page has no <h2> sections/.test(r.stderr), 'CLI on a canon page with no sections exits 1 with the reason');
    ok(read(d, 'refs.json') === read(here, 'refs.json') && read(d, 'index.html') === read(here, 'index.html'), 'CLI on a broken canon writes nothing');

    // 5. A new canon section with no id in sections.json stops the refresh (naming needs a person).
    fs.writeFileSync(path.join(d, 'canon.html'), canon().replace('</main>', '<h2>全新一節</h2>\n<p>新內容。</p></main>'));
    r = run(d, ['--canon', 'canon.html', '--date', '2030-01-04']);
    ok(r.status === 1 && /全新一節" has no id in sections\.json/.test(r.stderr), 'CLI on an unnamed new canon section exits 1 and names it');
    ok(read(d, 'refs.json') === read(here, 'refs.json'), 'CLI on an unnamed new section writes nothing');

    // 6. --canon pointing at a missing file: red with a FAIL line, not an unhandled crash.
    r = run(d, ['--canon', 'nope.html']);
    ok(r.status === 1 && /^FAIL /m.test(r.stderr) && /ENOENT/.test(r.stderr), 'CLI with a missing --canon file exits 1 with a FAIL line');
  } finally {
    tmps.forEach(d => fs.rmSync(d, { recursive: true, force: true }));
  }
};
