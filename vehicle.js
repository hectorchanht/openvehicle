/* OpenVehicle core — the first reference slice.
 * Rules (test.js fails if any breaks):
 *  - A ref quotes one canon fact verbatim: id + value + source + resolve-back link + truth label.
 *  - Canon owns the fact. OpenVehicle keeps no private copy it trusts: on every page load the
 *    value is checked against the live canon page, and the result is shown (match / changed /
 *    missing / unreachable). A changed or missing fact is never shown as verified.
 *  - Every ref has one citable URL: https://openvehicle.dawnstudio.app/?ref=<id> (URL = state).
 * Plain script, no build, no dependencies. window.OpenVehicle in the browser, module.exports for node.
 */
(function (root) {
  'use strict';

  var HOME = 'https://openvehicle.dawnstudio.app/';
  var CANON_HOST = 'dawnstudio.app';
  var LABELS = { canon: { en: 'In canon', zh: '已入 canon' } };
  var ID_RE = /^dawn\.[a-z0-9-]+(\.[a-z0-9-]+)+$/;

  function validDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
  }

  function isCanonUrl(u) {
    var m = typeof u === 'string' && /^https:\/\/([a-z0-9.-]+)\//i.exec(u);
    return !!m && m[1].toLowerCase() === CANON_HOST;
  }

  // Problems with one ref; empty list = ref may be served.
  function refProblems(r) {
    var p = [];
    if (!r || typeof r !== 'object') return ['not an object'];
    if (!ID_RE.test(r.id || '')) p.push('id must look like dawn.<area>.<name>');
    if (!LABELS.hasOwnProperty(r.label)) p.push('label must be one of ' + Object.keys(LABELS).join(', '));
    if (typeof r.value !== 'string' || !r.value.trim()) p.push('value missing');
    if (!r.title || !r.title.en || !r.title.zh) p.push('title needs en and zh');
    if (!r.source || !isCanonUrl(r.source.url) || !r.source.section) p.push('source needs a dawnstudio.app url and a section');
    if (!isCanonUrl(r.resolve)) p.push('resolve must link back to canon on dawnstudio.app');
    if (r.source && r.resolve && String(r.resolve).split('#')[0] !== r.source.url) p.push('resolve must point at the source page');
    if (!validDate(r.taken)) p.push('taken must be YYYY-MM-DD');
    if (!Array.isArray(r.corrections)) p.push('corrections must be a list');
    return p;
  }

  function findRef(reg, id) {
    var refs = (reg && reg.refs) || [];
    for (var i = 0; i < refs.length; i++) if (refs[i].id === id) return refs[i];
    return null;
  }

  function citeUrl(id) { return HOME + '?ref=' + encodeURIComponent(id); }

  function decode(s) {
    return s.replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim();
  }

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // The canon's current text for a section: the first paragraph after its <h2>. null if absent.
  function canonSection(html, section) {
    if (typeof html !== 'string') return null;
    var re = new RegExp('<h2[^>]*>\\s*' + escRe(section) + '\\s*</h2>\\s*<p[^>]*>([\\s\\S]*?)</p>', 'i');
    var m = re.exec(html);
    return m ? decode(m[1]) : null;
  }

  // 'match' | 'changed' | 'missing'
  function checkAgainstCanon(ref, html) {
    var now = canonSection(html, ref.source.section);
    if (now === null) return { state: 'missing', canon: null };
    return { state: now === decode(ref.value) ? 'match' : 'changed', canon: now };
  }

  // Browser: fetch canon, check, report. Never throws; unreachable is a state, not silence.
  function liveCheck(ref, fetchFn) {
    var f = fetchFn || (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.resolve({ state: 'unreachable', canon: null });
    return f(ref.source.url, { cache: 'no-store' })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); })
      .then(function (html) { return checkAgainstCanon(ref, html); })
      .catch(function () { return { state: 'unreachable', canon: null }; });
  }

  var api = { HOME: HOME, LABELS: LABELS, refProblems: refProblems, findRef: findRef, citeUrl: citeUrl,
    canonSection: canonSection, checkAgainstCanon: checkAgainstCanon, liveCheck: liveCheck, decode: decode };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenVehicle = api;
})(typeof window !== 'undefined' ? window : this);
