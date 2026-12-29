// Page-state tests (coverage burn 2026-12-28): what the visitor sees when the page moves from one state
// to another — language switch, back/forward, a late canon answer, a missing registry, a changed hit.
// test-page.js covers each state on its own; a mutation sweep showed the moves between them untested.
// Same fake page as test-page.js. Offline, fixtures only.
// Run through test.js (`node test.js`); exported as (ok) => Promise so it shares the counters.
'use strict';
const V = require('./vehicle.js');
const { page, El, flush, canonOf, REG, ACTIVE } = require('./test-page.js');

module.exports = async function pageStateTests(ok) {
  const A = ACTIVE.find(r => r.id === 'dawn.canon.open-school'), B = ACTIVE.find(r => r.id !== A.id && r.gloss);
  const HIT = '學校係完全免費、冇廣告';
  const url = (o) => '?' + new URLSearchParams(o);
  const pillOf = (p) => p.q('pill').getAttribute('data-state');
  const linkOf = (p, id) => p.list.items.find(li => li.link.getAttribute('data-ref-link') === id).link;
  let p;

  // --- language switch ------------------------------------------------------------------------------
  const word = new El({ 'data-i18n': 'refTaken' }), odd = new El({ 'data-i18n': 'no_such_key' }), ph = new El({ 'data-i18n-ph': 'refId' }), aria = new El({ 'data-i18n-aria': 'refCopy' });
  odd.innerHTML = 'kept';
  const en = new El({ 'data-lang': 'en' }), zh = new El({ 'data-lang': 'zh' });
  p = page({ search: url({ ref: A.id, claim: HIT }), all: { '[data-i18n]': [new El({ 'data-i18n': 'refId' }), word, odd], '[data-i18n-ph]': [ph], '[data-i18n-aria]': [aria], '.lang-switch button': [en, zh] } });
  const T = p.I18N, root = p.ctx.document.documentElement;
  ok(root.lang === 'en' && word.innerHTML === T.en.refTaken && en.getAttribute('aria-pressed') === 'true' && zh.getAttribute('aria-pressed') === 'false', 'page lang: starts in English, the EN button pressed');
  await flush();
  zh.fire('click');
  ok(root.lang === 'zh-Hant' && word.innerHTML === T.zh.refTaken && ph.getAttribute('placeholder') === T.zh.refId && aria.getAttribute('aria-label') === T.zh.refCopy, 'page lang: 繁中 → <html lang>, text, placeholder and aria-label all switch');
  ok(en.getAttribute('aria-pressed') === 'false' && zh.getAttribute('aria-pressed') === 'true', 'page lang: aria-pressed follows the chosen language');
  ok(odd.innerHTML === 'kept', 'page lang: an element whose key has no translation keeps its text');
  ok(p.q('label').textContent === V.LABELS.canon.zh && p.q('gloss').textContent === T.zh.refGloss + A.gloss.en, 'page lang: truth label and gloss note follow the language');
  ok(p.out.innerHTML.includes(V.esc(T.zh.chkYour)) && p.out.innerHTML.includes(V.esc(A.title.zh)) && p.out.innerHTML.includes(V.esc(T.zh.st_match)), 'page lang: a shown claim result repaints in zh (echo, title, pill)');
  en.fire('click');
  ok(root.lang === 'en' && p.out.innerHTML.includes(V.esc(T.en.chkYour)) && p.q('label').textContent === V.LABELS.canon.en, 'page lang: and back to English');

  // --- unknown reference after a good one ---------------------------------------------------------------
  p = page({ search: url({ ref: A.id }) });
  await flush();
  ok(p.q('source').textContent === A.source.owner && p.q('resolve').textContent === 'dawnstudio.app/canon#' + A.source.section && p.q('value').getAttribute('lang') === 'zh-Hant', 'page ref: source owner, canon section link text and the language of the quote are shown');
  ok(linkOf(p, A.id).getAttribute('aria-current') === 'true', 'page ref: the shown reference\'s link is aria-current');
  const go = async (q) => { p.location.search = q; p.popstate(); await flush(); };
  const NO = 'dawn.canon.no-such-ref';
  await go(url({ ref: NO }));
  ok(p.q('id').textContent === NO && p.q('cite').textContent === V.citeUrl(NO) && p.q('gloss').textContent === '' && p.q('value').textContent === '—', 'page ref: good → unknown clears the earlier reference\'s id, citation, gloss and value');
  ok(linkOf(p, A.id).getAttribute('aria-current') === null, 'page ref: good → unknown leaves no list link aria-current');
  p.ctx.lang = 'zh'; p.ctx.apply();
  ok(p.q('value').textContent === '—' && p.q('title').textContent === NO, 'page ref: a language switch on an unknown reference does not bring the earlier one back');
  await go(url({ ref: B.id }));
  ok(!p.card.classList.contains('is-unknown') && p.q('id').textContent === B.id && pillOf(p) === 'match', 'page ref: unknown → good shows the full card again');

  // --- a late canon answer ------------------------------------------------------------------------------
  let settle;
  const late = () => new Promise(r => { settle = r; });
  p = page({ search: url({ ref: A.id }), canon: late });
  await flush();
  ok(pillOf(p) === 'checking', 'page ref: canon not answered yet → checking, not verified');
  await go(url({ ref: NO }));
  settle(canonOf(REG.refs)); await flush();
  ok(pillOf(p) === 'unknown', 'page ref: a late canon answer for the earlier reference never marks an unknown one "match"');

  const changedText = 'Canon 已改寫呢節。', changed = canonOf(REG.refs, r => r.id === A.id ? changedText : r.value);
  p = page({ search: url({ ref: A.id }), canon: changed });
  await flush();
  p.list.fire('click', { target: linkOf(p, B.id) });
  ok(pillOf(p) === 'checking' && p.q('value').textContent === B.value, 'page ref: leaving a changed reference → the next one is checking with its own words');
  await flush();
  ok(pillOf(p) === 'match' && p.q('value').textContent === B.value, 'page ref: … then match');

  // --- list click details -----------------------------------------------------------------------------------
  const n = p.log.pushed.length;
  const left = ['ctrlKey', 'shiftKey', 'button'].filter(k => p.list.fire('click', { target: linkOf(p, A.id), [k]: 1 }).prevented);
  ok(left.length === 0 && !p.list.fire('click', { target: new El() }).prevented && p.log.pushed.length === n, 'page ref: ctrl / shift / middle click and a click beside a link are left to the browser');
  const scrollAt = (top) => { p.card.getBoundingClientRect = () => ({ top }); const s = p.card.scrolled; p.list.fire('click', { target: linkOf(p, A.id) }); return p.card.scrolled - s; };
  ok(scrollAt(-1) === 1 && scrollAt(700) === 1 && scrollAt(0) === 0 && scrollAt(480) === 0, 'page ref: a list click scrolls to the card only when it is out of view');
  await flush();
  p.q('copy').fire('click'); await flush();
  ok(p.log.clip.join() === V.citeUrl(A.id) && p.q('copy').textContent === p.I18N.en.refCopied, 'page ref: copy puts the shown reference\'s citation URL on the clipboard and says so');

  // --- claim box ---------------------------------------------------------------------------------------
  p = page({ search: url({ claim: HIT }), canon: changed });
  await flush();
  const quote = (/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/.exec(p.out.innerHTML) || [])[1];
  ok(/data-state="changed"/.test(p.out.innerHTML) && quote === changedText && !/class="gloss"/.test(p.out.innerHTML), 'page claim: a hit whose canon text changed quotes canon\'s new words, without the old gloss');
  ok(p.out.innerHTML.includes(V.esc(p.I18N.en.chkFound1)), 'page claim: one hit → the singular verdict');
  ok(['學校', '完全免費', '冇廣告'].every(w => p.out.innerHTML.includes(V.esc(p.I18N.en.f_canon) + ': ') && p.out.innerHTML.split('class="why"')[1].includes('<mark>' + w + '</mark>')), 'page claim: the hit says where and on which words it matched');

  await go('?claim=' + encodeURIComponent('免費'));
  const near = V.claimCheck(REG, '免費').near;
  ok(near && near.id === A.id && p.input.value === '免費' && /data-verdict="none"/.test(p.out.innerHTML), 'page claim: back/forward runs the claim in the URL');
  ok(p.out.innerHTML.includes('“免費”') && p.out.innerHTML.includes(V.esc(A.title.en)) && p.out.innerHTML.includes('<mark>免費</mark>'), 'page claim: one shared word → named as the only overlap, never a hit');
  await go('?claim=' + encodeURIComponent('the of and'));
  ok(p.out.innerHTML.includes(V.esc(p.I18N.en.chkNoTerms)) && !p.out.innerHTML.includes(V.esc(p.I18N.en.chkGapBody)), 'page claim: only filler words → asks for words that carry the claim');
  const tracked = p.log.track.length;
  await go('');
  ok(p.input.value === '' && p.out.innerHTML === '' && p.log.track.length === tracked, 'page claim: back to no ?claim= empties the box and result, nothing sent to analytics');
  ok(p.count.textContent === '0 / ' + V.CLAIM_MAX && p.count.getAttribute('data-over') === 'false', 'page claim: and resets the counter');
  p.input.value = 'x'.repeat(V.CLAIM_MAX); p.input.fire('input');
  ok(p.count.getAttribute('data-over') === 'false', 'page claim: exactly the maximum length is not flagged as over');

  await go('?claim=' + 'x'.repeat(V.CLAIM_MAX + 1));
  ok(p.count.getAttribute('data-over') === 'true', 'page claim: an over-long claim from the URL is flagged on the counter');

  const twin = (id, title) => ({ id, label: 'canon', title: { en: title, zh: title }, value: 'solar kettle boils quietly', valueLang: 'en',
    source: { url: V.CANON_URL, section: title, owner: 'fixture' }, resolve: V.resolveUrl(title), taken: '2026-12-06', corrections: [] });
  const two = { updated: REG.updated, refs: [twin('dawn.canon.one', 'One'), twin('dawn.canon.two', 'Two')] };
  p = page({ refs: two, search: '?claim=solar+kettle+boils+quietly' });
  await flush();
  ok((p.out.innerHTML.match(/data-hit=/g) || []).length === 2 && p.out.innerHTML.includes(V.esc(p.I18N.en.chkFoundN.replace('{n}', '2'))), 'page claim: two hits → the plural verdict with the count');
  ok(/<blockquote lang="en">/.test(p.out.innerHTML) && !/class="gloss"/.test(p.out.innerHTML), 'page claim: a hit keeps its own quote language; no gloss → no gloss line');

  p = page({ refs: 500 });
  await flush();
  p.input.value = HIT; p.form.fire('submit'); await flush();
  ok(p.out.innerHTML.includes(V.esc(p.I18N.en.chkUnreach)) && p.log.track.length === 0, 'page claim: registry down → a submitted claim says so, never "no reference"');
  p = page({ refs: 'pending' });
  p.input.value = HIT; p.input.fire('keydown', { key: 'Enter', shiftKey: false, isComposing: false });
  ok(p.location.search === '?claim=' + encodeURIComponent(HIT) && /aria-busy="true"/.test(p.out.innerHTML), 'page claim: Enter submits; before the registry answers → skeleton');
  ok(!p.input.fire('keydown', { key: 'Enter', shiftKey: true, isComposing: false }).prevented && !p.input.fire('keydown', { key: 'a' }).prevented, 'page claim: Shift+Enter and ordinary keys keep typing');

  // --- registry line --------------------------------------------------------------------------------------
  p = page({ withReg: true });
  await flush();
  const oc = (k) => p.box.querySelector('[data-oc="' + k + '"]');
  ok(oc('pill').textContent === p.I18N.en.oc_unreach && oc('retry').textContent === p.I18N.en.oc_retry, 'page registry: unreachable → the pill says so and the retry button is labelled');
};
