/* Ticket extractor: the page. Reading is in parse.js, files in readers.js, messages and exports in export.js,
   words in words.js, reference data in data.js. All text goes in as text, never as HTML. */
window.TicketExtractor = (function () {
  'use strict';
  const D = window.TicketData, R = window.TicketReader, X = window.TicketExport, F = window.TicketFiles, ALL = window.TicketWords;
  const lang = (document.documentElement.lang || 'en').slice(0, 2), W = ALL[lang] || ALL.en;
  const RULE_URL = 'https://today.thefinancialexpress.com.bd/trade-market/travel-agencies-must-mention-agency-name-licence-number-price-in-air-tickets-1755884819';
  const NAMES = { en: 'English', bn: 'বাংলা', ar: 'العربية', ur: 'اردو', hi: 'हिन्दी', zh: '简体中文' };
  let root, view = 'start', ticket = null, source = '', sample = false, photo = false, hidden = new Set(), pasted = '', job = 0, stop = null, live;
  let out = { lang, price: '', agency: '', licence: '' };
  try { const k = JSON.parse(localStorage.getItem('tiketo-ticket-agency') || '{}'); out.agency = String(k.agency || ''); out.licence = String(k.licence || ''); } catch (e) {}

  /* ---------- Helpers ---------- */
  const local = (s) => (W.m.digits ? String(s).replace(/\d/g, (d) => W.m.digits[d]) : String(s));
  const fill = (s, v) => s.replace(/\{(\w)\}/g, (_, k) => (v[k] === undefined ? '' : v[k]));
  function el(tag, at, ...kids) {
    const n = document.createElement(tag);
    Object.entries(at || {}).forEach(([k, v]) => { if (v === false || v === null || v === undefined) return; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); });
    n.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false)); return n;
  }
  const button = (text, kind, onclick, more) => el('button', Object.assign({ type: 'button', class: 'btn ' + kind, onclick }, more), text);
  const get = (path) => path.split('.').reduce((o, k) => o[k], ticket);
  function set(path, v) { const p = path.split('.'), last = p.pop(); p.reduce((o, k) => o[k], ticket)[last] = v; }
  const say = (t) => { if (live) { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 30); } };
  function copy(text) {
    const done = () => window.Tiketo.toast(W.copied);
    const old = () => { const t = el('textarea', { style: 'position:fixed;opacity:0', value: text }); document.body.append(t); t.select(); try { document.execCommand('copy'); } catch (e) {} t.remove(); done(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, old); else old();
  }
  function save(text, name, type) {
    const u = URL.createObjectURL(new Blob([text], { type })); el('a', { href: u, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(u), 4000); window.Tiketo.toast(W.saved);
  }
  const number = (s) => { const v = String(s).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s৳]/g, ''); return /^\d{1,12}(\.\d{0,2})?$/.test(v) ? +v : null; };

  /* ---------- Samples: dates move with today, so they never go stale ---------- */
  const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
  function ahead(n) { const d = new Date(); d.setDate(d.getDate() + n); return { d: String(d.getDate()).padStart(2, '0'), m: MON[d.getMonth()], y: d.getFullYear(), w: d.getDay() || 7 }; }
  const SAMPLES = {
    ticket() { const a = ahead(45), b = ahead(59); return ['SAMPLE AIR                                E-TICKET RECEIPT', '', 'PASSENGER NAME         BOOKING REFERENCE     TICKET NUMBER', 'RAHIM/MD KARIM MR      K7M4QP                000 2400000001', '', 'FLIGHT   DATE          FROM          TO            DEPART   ARRIVE   CLASS     BAG    STATUS',
      `XX 201   ${a.d} ${a.m} ${a.y}   DHAKA (DAC)   DUBAI (DXB)   09:40    13:15    ECONOMY   30KG   CONFIRMED`, `XX 202   ${b.d} ${b.m} ${b.y}   DUBAI (DXB)   DHAKA (DAC)   22:50    05:25    ECONOMY   30KG   CONFIRMED`, '', 'FARE     BDT 42,000', 'TAXES    BDT 11,850', 'TOTAL    BDT 53,850'].join('\n'); },
    gds() { const a = ahead(45), b = ahead(59); return ['--- RLR ---', 'RP/DACXX0100/DACXX0100            AA/SU            K7M4QP', '  1.RAHIM/MD KARIM MR   2.BEGUM/SHIRIN MRS', `  3  XX 201 Y ${a.d}${a.m} ${a.w} DACDXB HK2       0940 1315   *1A/E*`, `  4  XX 202 Y ${b.d}${b.m} ${b.w} DXBDAC HL2       2250 0525+1 *1A/E*`].join('\n'); }
  };

  /* ---------- Moving between states ---------- */
  function show(name, build) { view = name; root.replaceChildren(build()); }
  function focus(n) { if (n) { n.focus({ preventScroll: true }); const r = n.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight - 90) n.scrollIntoView({ block: 'center' }); } }
  function reset() { job++; if (stop) stop(); stop = null; ticket = null; source = ''; sample = false; hidden = new Set(); out.price = ''; show('start', start); focus(root.querySelector('h2')); scrollTo(0, 0); }
  function use(t, text, isSample) { ticket = t; source = text; sample = !!isSample; hidden = new Set(); show('result', result); focus(root.querySelector('h2')); scrollTo(0, 0); }
  function readText(text, isSample, isPhoto) {
    photo = !!isPhoto;
    const t = R.parse(text); if (t.kind === 'none') return error('nothing', text); if (t.kind === 'passport') return error('passport'); use(t, String(text).slice(0, R.MAX), isSample);
  }
  function typeIt() { photo = false; const t = R.empty('typed'); t.passengers = ['']; t.tickets = ['']; t.flights = [R.newFlight()]; use(t, '', false); focus(root.querySelector('#f-passengers-0')); }
  async function readFile(file) {
    if (!file) return; if (stop) stop(); stop = null; const me = ++job; let bar, line, scanned = false;
    const loading = () => { line = el('p', { class: 'tx-step' }, W.open); bar = el('div', { class: 'tx-bar', role: 'progressbar', 'aria-label': W.open, 'aria-valuemin': 0, 'aria-valuemax': 100 }, el('i')); return el('section', { class: 'tx-card tx-mid' }, el('h2', { tabindex: -1 }, file.name), line, bar, button(W.cancel, 'btn-line', reset)); };
    const progress = (n) => { bar.classList.toggle('on', n !== null); if (n === null) bar.removeAttribute('aria-valuenow'); else { bar.setAttribute('aria-valuenow', n); bar.firstChild.style.inlineSize = n + '%'; } };
    const wait = () => { show('loading', loading); progress(null); };
    wait(); focus(root.querySelector('h2')); say(W.open);
    try {
      const text = await F.read(file, {
        step(what, a, b) { if (me !== job) return; if (what === 'photo') scanned = true; const t = what === 'page' ? fill(W.page, { n: local(a), m: local(b) }) : what === 'load' ? W.load : what === 'photo' ? fill(W.scan, { n: local(a) }) : W.open; if (line.textContent !== t) { line.textContent = t; if (what !== 'photo' || a % 25 === 0) say(t); } progress(what === 'photo' ? a : what === 'page' ? Math.round(a / b * 100) : null); },
        stop(f) { if (me === job) stop = f; },
        password(give, wrong) { if (me === job) show('password', () => password(file, wrong, (v) => { wait(); give(v); })); focus(root.querySelector('input')); if (wrong) say(W.wrong); }
      });
      if (me !== job) return; stop = null; readText(text, false, scanned);
    } catch (e) { if (me !== job || e.code === 'cancel') return; stop = null; error(e.code || 'badPdf'); }
  }

  /* ---------- Start ---------- */
  function chooser(camera) {
    const i = el('input', { type: 'file', accept: camera ? 'image/*' : 'application/pdf,image/*,text/plain,.pdf,.txt', capture: camera && 'environment', hidden: true, tabindex: -1, 'aria-hidden': 'true', onchange: () => readFile(i.files[0]) }); return i;
  }
  function start() {
    const file = chooser(false), cam = chooser(true), pick = button(W.choose, 'btn-main', () => file.click());
    const go = button(W.read, 'btn-line', () => (box.value.trim() ? readText(box.value) : box.focus()));
    const swap = () => { const on = !!box.value.trim(); pasted = box.value; go.className = 'btn ' + (on ? 'btn-main' : 'btn-line'); pick.className = 'btn ' + (on ? 'btn-line' : 'btn-main'); };
    const box = el('textarea', { id: 'tx-paste', class: 'tx-code', dir: 'auto', rows: 7, spellcheck: 'false', autocomplete: 'off', placeholder: W.hint, value: pasted, oninput: swap }); swap();
    return el('div', { class: 'tx-stack' },
      el('div', { class: 'tx-two' },
        el('section', { class: 'tx-drop' }, el('h2', { tabindex: -1 }, W.drop), el('p', { class: 'tx-dim' }, W.types), el('div', { class: 'tx-acts' }, pick, el('span', { class: 'tx-touch' }, button(W.photo, 'btn-line', () => cam.click()))), file, cam),
        el('section', { class: 'tx-card' }, el('label', { class: 'tx-h', for: 'tx-paste' }, W.paste), box, el('div', { class: 'tx-acts' }, go))),
      el('section', { class: 'tx-try' }, el('span', { class: 'tx-dim' }, W.noTicket), button(W.s1, 'btn-line', () => readText(SAMPLES.ticket(), true)), button(W.s2, 'btn-line', () => readText(SAMPLES.gds(), true)), button(W.type, 'btn-line', typeIt)));
  }
  function password(file, wrong, give) {
    const i = el('input', { id: 'tx-pass', type: 'password', autocomplete: 'off', dir: 'ltr', required: true, 'aria-invalid': wrong && 'true', 'aria-describedby': wrong && 'tx-wrong' });
    return el('section', { class: 'tx-card tx-mid' }, el('h2', { tabindex: -1 }, W.lock), el('p', { class: 'tx-dim' }, W.lockSub),
      el('form', { onsubmit: (e) => { e.preventDefault(); if (i.value) give(i.value); } }, el('label', { for: 'tx-pass' }, W.pass), i, wrong && el('p', { id: 'tx-wrong', class: 'tx-bad' }, W.wrong), el('div', { class: 'tx-acts' }, el('button', { type: 'submit', class: 'btn btn-main' }, W.unlock), button(W.cancel, 'btn-line', reset))));
  }
  function error(code, text) {
    const e = W.e[code] || W.e.badPdf; if (text) pasted = text.slice(0, R.MAX);
    show('error', () => el('section', { class: 'tx-card tx-mid' }, el('h2', { tabindex: -1 }, e[0]), el('p', { class: 'tx-dim' }, e[1]),
      text && el('details', null, el('summary', null, W.source), el('pre', { class: 'tx-code', dir: 'ltr', tabindex: 0 }, text.slice(0, 5000))),
      el('div', { class: 'tx-acts' }, code === 'passport' ? button(W.passportGo, 'btn-main', () => window.Tiketo.go('passport')) : null, button(W.again, code === 'passport' ? 'btn-line' : 'btn-main', reset), button(W.type, 'btn-line', typeIt))));
    focus(root.querySelector('h2')); say(e[0]);
  }

  /* ---------- Result ---------- */
  const idOf = (path) => 'f-' + path.replace(/\./g, '-');
  const FIELD = { number: 'num', date: 'date', from: 'from', to: 'to', dep: 'dep', arr: 'arr' };
  const keyOf = (c) => { let v = ''; try { v = JSON.stringify(get(c.at)); } catch (e) {} return c.code + c.at + v; };
  function words(c) {
    const v = typeof c.v === 'number' ? (c.code === 'sum' ? X.amount(c.v, ticket.fare.cur || 'BDT', W.m) : local(c.v)) : c.v;
    return fill(W.c[c.code], { n: local(c.n || ''), f: c.field && W[FIELD[c.field]], v, w: c.w, s: c.is && W.is[c.is] });
  }
  let checksBox, msgBox;
  function refresh() {
    const list = R.check(ticket).filter((c) => !hidden.has(keyOf(c)));
    root.querySelectorAll('[data-flag]').forEach((n) => { n.removeAttribute('data-flag'); n.removeAttribute('aria-describedby'); });
    list.forEach((c, i) => { const n = root.querySelector('#' + idOf(c.at)); if (n && n.matches('input,select')) { n.setAttribute('data-flag', ''); n.setAttribute('aria-describedby', 'tx-c' + i); } });
    checksBox.className = 'tx-card tx-checks' + (list.length ? '' : ' ok');
    checksBox.replaceChildren(...[el('h3', { tabindex: -1 }, list.length ? (list.length === 1 ? W.check1 : fill(W.checkN, { n: local(list.length) })) : W.ok), photo && el('p', null, W.fromPhoto), ...(list.length ? [el('ul', null, list.map((c, i) => el('li', null, el('span', { id: 'tx-c' + i }, words(c)), el('span', { class: 'tx-acts' },
      c.code !== 'noFlight' && button(W.show, 'tx-small', () => focus(root.querySelector('#' + idOf(c.at))), { 'aria-label': W.show + ': ' + words(c) }),
      !/^(noFlight|missing|noName)$/.test(c.code) && button(W.right, 'tx-small', () => { hidden.add(keyOf(c)); refresh(); focus(checksBox.firstChild); }, { 'aria-label': W.right + ': ' + words(c) })))))] : [el('p', { class: 'tx-dim' }, W.okSub)])].filter(Boolean));
    const m = ALL[out.lang].m; msgBox.value = X.message(ticket, m, { price: number(out.price) || 0, cur: 'BDT', agency: out.agency.trim(), licence: out.licence.trim() });
    msgBox.dir = /ar|ur/.test(out.lang) ? 'rtl' : 'ltr'; msgBox.lang = out.lang; msgBox.style.height = 'auto'; msgBox.style.height = msgBox.scrollHeight + 2 + 'px';
  }
  function edit(path, v) {
    set(path, v); const m = /^flights\.(\d+)\.date$/.exec(path); if (m) { delete ticket.flights[m[1]].guessed; delete ticket.flights[m[1]].swap; } refresh();
  }
  function redraw(id) { const y = scrollY; show('result', result); scrollTo(0, y); focus(root.querySelector('#' + id)); }
  function field(label, path, more, hint) {
    const o = more || {}, note = hint && el('small', { class: 'tx-dim' });
    const paint = () => { if (note) note.textContent = hint(get(path)) || '\u00a0'; };
    const i = el('input', Object.assign({ id: idOf(path), type: 'text', dir: 'ltr', autocomplete: 'off', spellcheck: 'false', value: get(path) === null ? '' : get(path) }, o.at, {
      oninput: () => { let v = i.value; if (o.code) { const s = i.selectionStart; i.value = v = v.toUpperCase(); i.setSelectionRange(s, s); } edit(path, o.read ? o.read(v) : v.trim()); paint(); },
      onchange: () => { if (o.city) { const c = D.cities[i.value.trim()]; if (c) { i.value = c; edit(path, c); paint(); } } }
    })); paint();
    return el('div', { class: 'tx-field ' + (o.cls || '') }, el('label', { for: i.id }, label), i, note);
  }
  function choice(label, path, options, read, cls) {
    const now = String(get(path)), s = el('select', { id: idOf(path), onchange: () => edit(path, read ? read(s.value) : s.value) }, options.map(([v, t]) => { const o = el('option', { value: v }, t); if (String(v) === now) o.selected = true; return o; }));
    return el('div', { class: 'tx-field ' + (cls || '') }, el('label', { for: s.id }, label), s);
  }
  const copyBtn = (what, path) => button(W.copy1.replace('{v}', what), 'tx-small', () => copy(String(get(path))));
  function many(label, key, add) { /* passengers and ticket numbers */
    const list = ticket[key]; if (!list.length) list.push('');
    return [list.map((_, i) => el('div', { class: 'tx-line' }, field(label + (list.length > 1 ? ' ' + local(i + 1) : ''), key + '.' + i, { code: key === 'passengers', at: key === 'tickets' ? { inputmode: 'numeric' } : null }), el('span', { class: 'tx-acts' }, copyBtn(label, key + '.' + i), list.length > 1 && button(W.remove, 'tx-small', () => { list.splice(i, 1); redraw(idOf(key + '.0')); }, { 'aria-label': W.remove + ': ' + label + ' ' + local(i + 1) })))), add && button(add, 'tx-small', () => { list.push(''); redraw(idOf(key + '.' + (list.length - 1))); })];
  }
  function flight(f, i) {
    const p = 'flights.' + i + '.', title = W.flight + ' ' + local(i + 1), port = (c) => D.airports[c], st = [...new Set(['', 'HK', 'OK', 'KK', 'RR', 'HL', 'TK', 'NN', 'UN', 'UC', 'NO', 'HX', 'XX', f.status])];
    const days = [...new Set([-1, 0, 1, 2, 3, f.arrDay])].sort((a, b) => a - b);
    return el('fieldset', { class: 'tx-card' }, el('legend', null, title),
      el('div', { class: 'tx-grid' },
        field(W.air, p + 'airline', { code: true, at: { maxlength: 2 } }, (v) => D.airlines[v]), field(W.num, p + 'number', { at: { inputmode: 'numeric', maxlength: 4 } }, () => ''),
        field(W.from, p + 'from', { code: true, city: true }, port), field(W.to, p + 'to', { code: true, city: true }, port),
        field(W.date, p + 'date', { at: { type: 'date' }, cls: 'wide' }, (v) => X.niceDate(v, W.m)),
        field(W.dep, p + 'dep', { at: { type: 'time' } }), field(W.arr, p + 'arr', { at: { type: 'time' } }),
        choice(W.land, p + 'arrDay', days.map((d) => [d, d === 0 ? W.same : fill(d > 0 ? W.plus : W.less, { n: local(Math.abs(d)) })]), Number, 'wide'),
        choice(W.st, p + 'status', st.map((s) => [s, s ? W.is[D.status[s] || 'unknown'] + ' (' + s + ')' : W.none]), null, 'wide'),
        field(W.cls, p + 'cls', { cls: 'half' }), field(W.bag, p + 'bag', { cls: 'half' })),
      ticket.flights.length > 1 && button(W.remove, 'tx-small', () => { ticket.flights.splice(i, 1); redraw(idOf('flights.0.airline')); }, { 'aria-label': W.remove + ': ' + title }));
  }
  function send() {
    const langs = [...new Set(['en', 'bn', lang])], keepAgency = () => { try { localStorage.setItem('tiketo-ticket-agency', JSON.stringify({ agency: out.agency, licence: out.licence })); } catch (e) {} };
    const own = (label, key, at) => { const i = el('input', Object.assign({ id: 'tx-' + key, type: 'text', value: out[key], oninput: () => { out[key] = i.value; if (key !== 'price') keepAgency(); refresh(); } }, at)); return el('div', { class: 'tx-field' }, el('label', { for: i.id }, label), i); };
    const price = own(W.price + ' (BDT)', 'price', { inputmode: 'decimal', dir: 'ltr', autocomplete: 'off' });
    if (ticket.fare.total && ticket.fare.cur === 'BDT') price.append(button(W.useTotal, 'tx-small', () => { if (ticket.fare.total === null) return; out.price = String(ticket.fare.total); price.querySelector('input').value = out.price; refresh(); }));
    msgBox = el('textarea', { id: 'tx-msg', readonly: true, class: 'tx-msg' });
    const rule = el('a', { href: RULE_URL, target: '_blank', rel: 'noopener noreferrer', onclick: (e) => e.stopPropagation() }, W.ruleSrc);
    return el('section', { class: 'tx-card tx-send' }, el('h3', { tabindex: -1 }, W.send),
      el('div', { class: 'tx-langs', role: 'radiogroup', 'aria-label': W.lang }, langs.map((l) => { const r = el('input', { type: 'radio', name: 'tx-lang', value: l, onchange: () => { out.lang = l; refresh(); } }); r.checked = l === out.lang; return el('label', null, r, el('span', { lang: l }, NAMES[l])); })),
      price, own(W.agency, 'agency', { autocomplete: 'organization', maxlength: 80 }), own(W.lic, 'licence', { autocomplete: 'off', maxlength: 40 }),
      el('p', { class: 'tx-dim tx-note' }, W.rule + ' ', rule),
      el('div', { class: 'tx-field' }, el('label', { for: 'tx-msg' }, W.msg), msgBox),
      el('div', { class: 'tx-acts' }, button(W.copy, 'btn-main', () => copy(msgBox.value)), button(W.wa, 'btn-line', () => window.open('https://wa.me/?text=' + encodeURIComponent(msgBox.value), '_blank', 'noopener'))),
      el('div', { class: 'tx-acts' }, button(W.csv, 'tx-small', () => save(X.csv(ticket), 'ticket.csv', 'text/csv;charset=utf-8')), button(W.json, 'tx-small', () => save(X.json(ticket), 'ticket.json', 'application/json'))),
      el('div', { class: 'tx-next' }, button(W.next, 'tx-small', () => window.Tiketo.go('ticket-maker')), el('span', { class: 'tx-chip' }, W.demo), el('small', { class: 'tx-dim' }, W.demoSub)));
  }
  function result() {
    checksBox = el('section', { 'aria-live': 'polite' });
    const money = (label, k) => field(label, 'fare.' + k, { at: { inputmode: 'decimal' }, read: number }), cur = ticket.fare.cur;
    const page = el('div', { class: 'tx-stack' },
      el('div', { class: 'tx-top' }, el('h2', { tabindex: -1 }, W.result), sample && el('span', { class: 'tx-chip' }, W.sample), el('span', { class: 'tx-acts' }, el('span', { class: 'tx-jump' }, button(W.send, 'btn-line', () => { const h = root.querySelector('.tx-send h3'); h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start' }); })), button(W.again, 'btn-line', reset))), checksBox,
      el('div', { class: 'tx-cols' },
        el('div', { class: 'tx-stack' },
          el('fieldset', { class: 'tx-card' }, el('legend', null, W.booking), many(W.name, 'passengers', W.addName), el('div', { class: 'tx-line' }, field(W.pnr, 'pnr', { code: true, at: { maxlength: 8 } }), el('span', { class: 'tx-acts' }, copyBtn(W.pnr, 'pnr'))), many(W.tno, 'tickets')),
          ticket.flights.map(flight), el('div', null, button(W.addFlight, 'btn-line', () => { ticket.flights.push(R.newFlight()); redraw(idOf('flights.' + (ticket.flights.length - 1) + '.airline')); }, { id: 'f-flights' })),
          el('fieldset', { class: 'tx-card' }, el('legend', null, W.fare), el('div', { class: 'tx-grid' }, choice(W.cur, 'fare.cur', [...new Set(D.currencies.concat(cur))].map((c) => [c, c])), money(W.base, 'base'), money(W.tax, 'tax'), money(W.total, 'total'))),
          source && el('details', { class: 'tx-card' }, el('summary', null, W.source), el('pre', { class: 'tx-code', dir: 'ltr', tabindex: 0 }, source.slice(0, 20000)))),
        send()));
    queueMicrotask(refresh); return page;
  }

  function begin(place) {
    root = el('div', { class: 'tx-body' }); live = el('div', { class: 'tx-live', role: 'status', 'aria-live': 'polite' });
    place.replaceChildren(el('div', { class: 'tx-head' }, el('h1', null, W.h), el('p', null, W.lead), el('p', { class: 'tx-dim' }, W.safe)), root, live);
    if (/[?&]sample=ticket\b/.test(location.search)) readText(SAMPLES.ticket(), true); else show('start', start);
    /* A file can be dropped anywhere on the page, and a screenshot can be pasted. */
    const has = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); root.classList.add('over'); } }, true);
    addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('over'); }, true);
    addEventListener('drop', (e) => { if (!has(e)) return; e.preventDefault(); e.stopImmediatePropagation(); root.classList.remove('over'); readFile(e.dataTransfer.files[0]); }, true);
    addEventListener('paste', (e) => { const f = e.clipboardData && e.clipboardData.files[0]; if (f && view !== 'result') { e.preventDefault(); readFile(f); } });
  }
  return { start: begin };
})();
