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

  // ---------------------------------------------------------------- claim check
  // Paste a claim -> which canon references speak to it, and exactly which words matched.
  // No model, no network, no guess: plain word overlap, weighted by how rare a word is across
  // the references, so the reason for every match can be shown and tested.
  //  - Chinese text is cut into overlapping two-character pieces (no word list needed for
  //    Cantonese); a piece made only of function characters (嘅 係 唔 …) is ignored.
  //  - English text is cut into words; common words and the names every ref shares are ignored.
  //  - A reference matches when it shares at least CLAIM_MIN_TERMS informative pieces with the
  //    claim and they cover at least CLAIM_MIN_COVER of the claim's weight (or CLAIM_STRONG_TERMS
  //    pieces regardless of cover). Anything less is an honest 未有收錄, never the nearest guess.
  // It finds what canon says about a claim; it does not rule the claim true or false.
  var CLAIM_MAX = 500, CLAIM_MIN_TERMS = 2, CLAIM_MIN_COVER = 0.3, CLAIM_STRONG_TERMS = 4, CLAIM_MAX_HITS = 3;
  var ZH_FUNCTION = '嘅係唔咗嘢呢個一嗰就都會要先好咩佢我你哋喺同有冇啲咁嚟去得的了是在和與及或也但而之其以於為着住返埋晒緊過咪啦呀喎囉吖啊嗎吓';
  var EN_STOP = ('a an and are as at be been but by can could did do does for from had has have he her his how i if in into ' +
    'is it its me my no not of on or our she so than that the their them then there these they this those to too us ' +
    'was we were what when where which who whom why will with would you your yours about all any also just only own same ' +
    'such very more most other some each every dawn canon openvehicle say says said').split(' ');
  var EN_STOP_SET = {}; EN_STOP.forEach(function (w) { EN_STOP_SET[w] = 1; });
  var CJK = '\\u3400-\\u9fff\\uf900-\\ufaff';

  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (/(ss|us|is)$/.test(w)) return w;
    if (w.length > 3 && /s$/.test(w)) return w.slice(0, -1);
    return w;
  }

  // Terms of a text, each with where it sits in the text: {text, terms: [{term, start, end}]}.
  function claimTerms(text) {
    var t = String(text == null ? '' : text);
    if (t.normalize) t = t.normalize('NFKC');
    var out = [], m;
    var zh = new RegExp('[' + CJK + ']+', 'g');
    while ((m = zh.exec(t))) {
      var run = m[0];
      for (var i = 0; i + 1 < run.length; i++) {
        var bg = run.substr(i, 2);
        if (ZH_FUNCTION.indexOf(bg[0]) !== -1 && ZH_FUNCTION.indexOf(bg[1]) !== -1) continue;
        out.push({ term: bg, start: m.index + i, end: m.index + i + 2 });
      }
    }
    var en = /[A-Za-z][A-Za-z0-9']*|[0-9]+/g;
    while ((m = en.exec(t))) {
      var w = m[0].toLowerCase().replace(/'s$/, '');
      if (w.length < 3 || EN_STOP_SET[w]) continue;
      out.push({ term: stem(w), start: m.index, end: m.index + m[0].length });
    }
    return { text: t, terms: out };
  }

  // Everything a ref may be matched on, by field: canon's own words first, then OpenVehicle's
  // naming (en title, gloss). The id's shared prefix (dawn.canon) is not matched on.
  function refFields(r) {
    var name = String(r.id || '').split('.').slice(2).join(' ').replace(/-/g, ' ');
    return [
      { field: 'section', text: (r.source && r.source.section) || '' },
      { field: 'canon', text: r.value || '' },
      { field: 'title', text: ((r.title && r.title.en) || '') + ' ' + name },
      { field: 'gloss', text: (r.gloss && r.gloss.en) || '' }
    ];
  }

  function termSet(text) {
    var s = {};
    claimTerms(text).terms.forEach(function (x) { s[x.term] = 1; });
    return s;
  }

  // Join matched pieces back into the claim's own words for display: overlapping Chinese
  // pieces merge into one phrase ("過閘入冊"), English words stay words.
  function phrases(text, spans) {
    spans = spans.slice().sort(function (a, b) { return a.start - b.start; });
    var out = [], cur = null;
    spans.forEach(function (s) {
      if (cur && s.start < cur.end) { cur.end = Math.max(cur.end, s.end); return; }
      if (cur) out.push(cur);
      cur = { start: s.start, end: s.end };
    });
    if (cur) out.push(cur);
    var seen = {};
    return out.map(function (s) { return text.slice(s.start, s.end); })
      .filter(function (p) { var k = p.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
  }

  // reg: the refs.json registry; claim: free text. Returns
  //  { claim, state: 'found' | 'none' | 'empty' | 'too-long', terms, hits: [{id, ref, score, cover, terms,
  //    words, fields: {section|canon|title|gloss: [phrases]}}], near: {id, words} | null }
  // `near` only explains a 未有收錄 (what little overlapped); it is never served as an answer.
  function claimCheck(reg, claim) {
    var raw = String(claim == null ? '' : claim).trim();
    var res = { claim: raw, state: 'empty', terms: [], hits: [], near: null };
    if (!raw) return res;
    if (raw.length > CLAIM_MAX) { res.state = 'too-long'; return res; }
    var c = claimTerms(raw), uniq = {};
    c.terms.forEach(function (x) { (uniq[x.term] = uniq[x.term] || []).push(x); });
    var terms = Object.keys(uniq);
    res.terms = terms;
    res.state = 'none';
    var refs = ((reg && reg.refs) || []).filter(function (r) { return !r.withdrawn && refProblems(r).length === 0; });
    if (!terms.length || !refs.length) return res;
    var docs = refs.map(function (r) {
      var f = {};
      refFields(r).forEach(function (x) { f[x.field] = termSet(x.text); });
      return { ref: r, fields: f };
    });
    var n = docs.length, weight = {};
    terms.forEach(function (t) {
      var df = docs.filter(function (d) { for (var k in d.fields) if (d.fields[k][t]) return true; return false; }).length;
      weight[t] = Math.log(1 + n / (df || 1)); // a word no ref has still counts against cover
    });
    var total = terms.reduce(function (s, t) { return s + weight[t]; }, 0);
    var scored = docs.map(function (d) {
      var got = [], fields = {}, w = 0, spans = [];
      terms.forEach(function (t) {
        var where = [];
        for (var k in d.fields) if (d.fields[k][t]) where.push(k);
        if (!where.length) return;
        got.push(t); w += weight[t]; spans = spans.concat(uniq[t]);
        where.forEach(function (k) { (fields[k] = fields[k] || []).push(t); });
      });
      var fw = {};
      Object.keys(fields).forEach(function (k) {
        var sp = []; fields[k].forEach(function (t) { sp = sp.concat(uniq[t]); });
        fw[k] = phrases(c.text, sp);
      });
      return { id: d.ref.id, ref: d.ref, score: Math.round(w * 1000) / 1000, cover: total ? Math.round(w / total * 1000) / 1000 : 0,
        terms: got, words: phrases(c.text, spans), fields: fw };
    }).sort(function (a, b) { return b.score - a.score || (a.id < b.id ? -1 : 1); });
    var pass = scored.filter(function (s) {
      return s.terms.length >= CLAIM_STRONG_TERMS || (s.terms.length >= CLAIM_MIN_TERMS && s.cover >= CLAIM_MIN_COVER);
    });
    if (pass.length) {
      var best = pass[0].score;
      res.hits = pass.filter(function (s) { return s.score >= best * 0.5; }).slice(0, CLAIM_MAX_HITS);
      res.state = 'found';
    } else if (scored[0] && scored[0].terms.length) {
      res.near = { id: scored[0].id, words: scored[0].words };
    }
    return res;
  }

  // The 未有收錄 gap as an ingest seed. OpenVehicle stores nothing: the seed is a prefilled
  // GitHub issue the visitor files under their own account (issue form .github/ISSUE_TEMPLATE/
  // ingest-seed.yml), plus the same seed as JSON for AIs. A seed is a question for canon, not a
  // fact: it enters canon only through canon's own gate.
  var SEED_REPO = 'https://github.com/hectorchanht/openvehicle';
  function claimUrl(claim) { return HOME + '?claim=' + encodeURIComponent(claim); }
  function ingestSeed(reg, result, date) {
    return { kind: 'ingest-seed', claim: result.claim, state: result.state, checked: date,
      registry: { url: HOME + 'refs.json', updated: (reg && reg.updated) || null,
        refs: ((reg && reg.refs) || []).filter(function (r) { return !r.withdrawn; }).length },
      near: result.near, cite: claimUrl(result.claim) };
  }
  function seedIssueUrl(seed) {
    var title = '[ingest seed] ' + (seed.claim.length > 80 ? seed.claim.slice(0, 79) + '…' : seed.claim);
    return SEED_REPO + '/issues/new?template=ingest-seed.yml&title=' + encodeURIComponent(title) +
      '&claim=' + encodeURIComponent(seed.claim) + '&seed=' + encodeURIComponent(JSON.stringify(seed, null, 2));
  }

  var api = { HOME: HOME, claimCheck: claimCheck, claimTerms: claimTerms, ingestSeed: ingestSeed, seedIssueUrl: seedIssueUrl,
    claimUrl: claimUrl, CLAIM_MAX: CLAIM_MAX, SEED_REPO: SEED_REPO, LABELS: LABELS, refProblems: refProblems, findRef: findRef, citeUrl: citeUrl,
    canonSection: canonSection, canonSections: canonSections, checkAgainstCanon: checkAgainstCanon,
    liveCheck: liveCheck, decode: decode, fingerprint: fingerprint, applyCanon: applyCanon, resolveUrl: resolveUrl,
    CANON_URL: CANON_URL, esc: esc, correctionsHtml: correctionsHtml };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpenVehicle = api;
})(typeof window !== 'undefined' ? window : this);
