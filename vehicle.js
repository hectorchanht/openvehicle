/* OpenVehicle core — references to every canon section, with correction history.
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
  var CORRECTION_KINDS = { changed: 1, withdrawn: 1, restored: 1 };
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
    else r.corrections.forEach(function (c, i) {
      if (!c || !validDate(c.date) || typeof c.old !== 'string' || !c.note || !CORRECTION_KINDS.hasOwnProperty(c.kind))
        p.push('correction ' + i + ' needs date, kind, old, note');
    });
    if (r.withdrawn !== undefined && !validDate(r.withdrawn)) p.push('withdrawn must be YYYY-MM-DD');
    if (r.gloss && r.gloss.of !== fingerprint(r.value)) p.push('gloss translates a different text (fingerprint mismatch)');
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

  // One block of canon text: a <p>, or a <div> of <p>s (paragraphs kept apart by "\n").
  function blockText(tag, inner) {
    if (tag === 'p') return decode(inner);
    var ps = [], re = /<p[^>]*>([\s\S]*?)<\/p>/gi, m;
    while ((m = re.exec(inner))) { var t = decode(m[1]); if (t) ps.push(t); }
    return ps.length ? ps.join('\n') : decode(inner);
  }

  var SECTION_RE = '<h2[^>]*>\\s*(SECTION)\\s*</h2>\\s*(?:<p[^>]*>([\\s\\S]*?)</p>|<div[^>]*>([\\s\\S]*?)</div>)';

  // Every <h2> section of the canon page, in page order: [{section, text}]. The text is the
  // first block after the heading. This is the generator's only reading of canon.
  function canonSections(html) {
    if (typeof html !== 'string') return [];
    var out = [], re = new RegExp(SECTION_RE.replace('SECTION', '[^<]+?'), 'gi'), m;
    while ((m = re.exec(html))) out.push({ section: decode(m[1]), text: m[2] != null ? blockText('p', m[2]) : blockText('div', m[3]) });
    return out;
  }

  // The canon's current text for one section. null if absent.
  function canonSection(html, section) {
    if (typeof html !== 'string') return null;
    var m = new RegExp(SECTION_RE.replace('SECTION', escRe(section)), 'i').exec(html);
    return m ? (m[2] != null ? blockText('p', m[2]) : blockText('div', m[3])) : null;
  }

  function same(a, b) { return decode(String(a)) === decode(String(b)); }

  // 'match' | 'changed' | 'missing'
  function checkAgainstCanon(ref, html) {
    var now = canonSection(html, ref.source.section);
    if (now === null) return { state: 'missing', canon: null };
    return { state: same(now, ref.value) ? 'match' : 'changed', canon: now };
  }

  // Short stable fingerprint of a text (FNV-1a 32-bit, hex). A gloss carries the fingerprint of
  // the canon text it translates, so a translation of an old text is never served beside a new one.
  function fingerprint(s) {
    var h = 0x811c9dc5, t = decode(String(s));
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Correction history as HTML, newest first. Same markup on the static page (build-refs.js)
  // and in the browser. words: {none, changed, withdrawn, restored, pending, earlier}.
  // pending (optional): {date, old} — canon changed since the registry was refreshed.
  function correctionsHtml(ref, words, pending) {
    var list = (ref.corrections || []).slice().reverse();
    if (pending) list.unshift({ date: pending.date, kind: 'pending', old: pending.old });
    if (!list.length) return esc(words.none);
    return '<ol class="corr">' + list.map(function (c) {
      return '<li data-kind="' + esc(c.kind) + '"><time>' + esc(c.date) + '</time> ' + esc(words[c.kind] || c.note) +
        '<details><summary>' + esc(words.earlier) + '</summary><del lang="zh-Hant">' + esc(c.old) + '</del></details></li>';
    }).join('') + '</ol>';
  }

  var CANON_URL = 'https://dawnstudio.app/canon';
  var CANON_OWNER = '天光 Canon · Canon of Canons (dawnstudio.app/canon)';

  function resolveUrl(section) {
    return CANON_URL + '#:~:text=' + encodeURIComponent(section).replace(/[-!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); });
  }

  // The generator, pure: previous refs + canon sections + OpenVehicle's own naming (meta) -> new refs.
  //  - every canon section becomes a ref; value, zh title and section come from canon only
  //  - canon text changed  -> value = new text, taken = date, corrections += {date, old, note, kind:'changed'}
  //  - section gone        -> ref kept (citations must not break), withdrawn = date, corrections += {kind:'withdrawn'}
  //  - section back        -> withdrawn cleared, corrections += {kind:'restored'} if text differs it is also 'changed'
  //  - a section with no id in meta -> error (naming a new fact needs a person; never guessed)
  // Returns {refs, changes, errors}. Same input twice -> no new corrections (idempotent).
  function applyCanon(prevRefs, sections, meta, date) {
    var errors = [], changes = [], refs = [], seen = {};
    var bySection = {};
    (prevRefs || []).forEach(function (r) { bySection[r.source.section] = r; });
    sections.forEach(function (s) {
      var m = meta[s.section];
      if (!m || !m.id) { errors.push('canon section "' + s.section + '" has no id in sections.json'); return; }
      if (seen[s.section]) { errors.push('canon section "' + s.section + '" appears twice'); return; }
      seen[s.section] = 1;
      var prev = bySection[s.section];
      var r = prev ? JSON.parse(JSON.stringify(prev)) : {
        id: m.id, label: 'canon', title: {}, value: s.text, valueLang: 'zh-Hant', source: {},
        resolve: '', taken: date, corrections: [] };
      r.id = m.id;
      r.title = { en: m.en || s.section, zh: s.section };
      r.source = { url: CANON_URL, section: s.section, owner: CANON_OWNER };
      r.resolve = resolveUrl(s.section);
      if (!prev) changes.push('new ' + m.id);
      if (prev && prev.withdrawn) {
        delete r.withdrawn;
        r.corrections.push({ date: date, kind: 'restored', old: prev.value, note: 'Section is back on the canon page.' });
        changes.push('restored ' + m.id);
      }
      if (prev && !same(prev.value, s.text)) {
        r.corrections.push({ date: date, kind: 'changed', old: prev.value, note: 'Canon changed this text; the reference now quotes the new text.' });
        r.value = s.text; r.taken = date;
        changes.push('changed ' + m.id);
      }
      if (m.gloss && m.gloss.en && m.gloss.of === fingerprint(r.value)) r.gloss = { en: m.gloss.en, of: m.gloss.of };
      else delete r.gloss;
      refs.push(r);
    });
    (prevRefs || []).forEach(function (p) {
      if (seen[p.source.section]) return;
      var r = JSON.parse(JSON.stringify(p));
      if (!r.withdrawn) {
        r.withdrawn = date;
        r.corrections.push({ date: date, kind: 'withdrawn', old: p.value, note: 'Section no longer on the canon page; last quoted text kept so citations still resolve.' });
        changes.push('withdrawn ' + r.id);
      }
      refs.push(r);
    });
    var ids = {};
    refs.forEach(function (r) { if (ids[r.id]) errors.push('duplicate id ' + r.id); ids[r.id] = 1; });
    return { refs: refs, changes: changes, errors: errors };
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
    canonSection: canonSection, canonSections: canonSections, checkAgainstCanon: checkAgainstCanon,
    liveCheck: liveCheck, decode: decode, fingerprint: fingerprint, applyCanon: applyCanon, resolveUrl: resolveUrl,
    CANON_URL: CANON_URL, esc: esc, correctionsHtml: correctionsHtml };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenVehicle = api;
})(typeof window !== 'undefined' ? window : this);
