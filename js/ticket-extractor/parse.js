/* Ticket extractor: reading and checking. No page code here, so it can move to Laravel or Flutter.
   parse(text, { today }) -> ticket     check(ticket, { today }) -> list of { code, at, ... }
   Dates are 'YYYY-MM-DD', times are 'HH:MM', money is a number. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./data.js')); else root.TicketReader = make(root.TicketData); })(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const MAX = 100000, MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '), M = '(' + MON.join('|') + ')';
  const pad = (n) => String(n).padStart(2, '0');
  const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? y + '-' + pad(m) + '-' + pad(d) : ''; };
  const weekday = (s) => ((day(s) + 3) % 7) + 1; /* 1 Monday to 7 Sunday */
  const localToday = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };

  /* ---------- Small readers ---------- */
  function time(s) {
    const x = /^(\d{1,2}):?(\d{2})\s*([APNM])?M?$/i.exec(String(s).trim()); if (!x) return '';
    let h = +x[1]; const m = +x[2], z = (x[3] || '').toUpperCase();
    if (m > 59 || h > 23 || (z && (h > 12 || h < 1))) return '';
    if (z === 'P' && h < 12) h += 12; if ((z === 'A' || z === 'M') && h === 12) h = 0; /* N is noon */
    return pad(h) + ':' + pad(m);
  }
  /* A date with no year: the weekday decides if we have one, else the next such date. */
  function guessYear(m, d, today, wd) {
    const y0 = +today.slice(0, 4), all = [y0, y0 + 1].map((y) => iso(y, m, d)).filter(Boolean);
    const next = all.filter((s) => day(s) >= day(today) - 1);
    if (wd) { const hit = next.concat(iso(y0, m, d), iso(y0 - 1, m, d)).filter((s) => s && weekday(s) === wd)[0]; if (hit) return hit; }
    return next[0] || iso(y0 + 2, m, d) || iso(y0 + 3, m, d) || iso(y0 + 4, m, d) || '';
  }
  const year = (y) => (y.length === 2 ? 2000 + +y : +y);
  function dates(s, today) {
    const out = []; let m;
    const add = (at, len, date, more) => { if (date && !out.some((o) => at < o.at + o.len && o.at < at + len)) out.push(Object.assign({ at, len, date }, more)); };
    const run = (re, f) => { re.lastIndex = 0; while ((m = re.exec(s))) f(m); };
    run(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (x) => add(x.index, x[0].length, iso(+x[1], +x[2], +x[3])));
    run(new RegExp('\\b(\\d{1,2})(?:ST|ND|RD|TH)?[\\s\\-./]?' + M + '[A-Z]*(?:[\\s\\-./,\']*(20\\d\\d|(?:1[5-9]|2\\d|3\\d)(?![\\d:])))?(?![A-Z])', 'g'), (x) => { const mm = MON.indexOf(x[2]) + 1; x[3] ? add(x.index, x[0].length, iso(year(x[3]), mm, +x[1])) : add(x.index, x[0].length, guessYear(mm, +x[1], today), { guessed: true }); });
    run(new RegExp('\\b' + M + '[A-Z]*\\.?\\s+(\\d{1,2}),?\\s+(20\\d\\d)\\b', 'g'), (x) => add(x.index, x[0].length, iso(+x[3], MON.indexOf(x[1]) + 1, +x[2])));
    run(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)\b/g, (x) => { const a = +x[1], b = +x[2]; b > 12 ? add(x.index, x[0].length, iso(+x[3], a, b)) : add(x.index, x[0].length, iso(+x[3], b, a), a <= 12 && a !== b ? { swap: true } : null); });
    return out.sort((a, b) => a.at - b.at);
  }
  const blank = (s, list) => { list.forEach((x) => { s = s.slice(0, x.at) + ' '.repeat(x.len) + s.slice(x.at + x.len); }); return s; };
  const dayGap = (a, b) => { const n = a && b ? day(b) - day(a) : 0; return n >= -1 && n <= 3 ? n : 0; };
  const newFlight = (o) => Object.assign({ airline: '', number: '', date: '', from: '', to: '', dep: '', arr: '', arrDay: 0, cls: '', bag: '', status: '' }, o);

  /* ---------- GDS bookings ---------- */
  const SEG = new RegExp('^\\s*(?:(\\d{1,2})[.\\s]\\s*)?([A-Z][A-Z0-9]|\\d[A-Z])\\s*\\*?\\s*(\\d{1,4})\\s*([A-Z])?\\s+(\\d{1,2})' + M + '(\\d{2})?\\*?\\s*(?:([1-7]|SU|MO|TU|WE|TH|FR|SA|[SMTWQFJ])\\*?\\s+)?\\*?([A-Z]{3})\\s?([A-Z]{3})\\*?\\s*([A-Z]{2})(\\d{1,2})\\b\\*?(.*)$');
  const WD = { M: 1, T: 2, W: 3, Q: 4, F: 5, J: 6, S: 7, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 };
  function segment(line, today) {
    const x = SEG.exec(line); if (!x) return null;
    const mm = MON.indexOf(x[6]) + 1, wd = x[8] ? +x[8] || WD[x[8]] : 0;
    const date = x[7] ? iso(year(x[7]), mm, +x[5]) : guessYear(mm, +x[5], today, wd);
    const f = newFlight({ airline: x[2], number: String(+x[3]), date, from: x[9], to: x[10], cls: x[4] || '', status: x[11] });
    if (!x[7] && !(wd && date && weekday(date) === wd)) f.guessed = true;
    let next = 0; const words = x[13].trim().split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      const w = words[i], t = /^([#*]?)(\d{3,4}[APNM]?)(?:([+*#>-])(\d)?)?$/.exec(w), v = t && (t[2].length > 3 || /[APNM]$/.test(t[2])) ? time(t[2]) : '';
      if (v && !f.dep) { f.dep = v; continue; }
      if (v && !f.arr) { f.arr = v; f.arrDay = t[1] || next ? 1 : t[3] ? (t[3] === '-' ? -1 : 1) * (t[4] ? +t[4] : 1) : 0; continue; }
      if (f.dep && !f.arr && /^[#*]$/.test(w)) { next = 1; continue; }
      if (f.arr) {
        const p = /^[+*](\d)$/.exec(w); if (p) { f.arrDay = +p[1]; break; }
        const d = new RegExp('^(\\d{1,2})' + M + '(\\d{2})?$').exec(w);
        if (d && date) { const m2 = MON.indexOf(d[2]) + 1; let e = iso(+date.slice(0, 4), m2, +d[1]); if (e && day(e) < day(date) - 1) e = iso(+date.slice(0, 4) + 1, m2, +d[1]); f.arrDay = dayGap(date, e); }
        break;
      }
    }
    return f;
  }
  const TITLE = '(?:MR|MRS|MS|MISS|MSTR|MASTER|DR|CHD|INF)';
  function gds(lines, today) {
    const t = empty('gds'); t.flights = lines.map((l) => segment(l, today)).filter(Boolean); if (!t.flights.length) return null;
    lines.forEach((l, i) => {
      if (/^\s*(RP|--- )/.test(l)) { const p = /\b([A-Z0-9]{6})\s*$/.exec(l); if (p && /^\s*RP\//.test(l)) t.pnr = p[1]; return; }
      if (!t.pnr) { const p = /^\s*([A-Z0-9]{6})(?:\s*$|\/[A-Z0-9]{2}\b)/.exec(l); if (p && !WORDS.test(p[1]) && i < 6) { t.pnr = p[1]; return; } }
      if (/\b(SSR|OSI|FA|FB|FE|FV|RM|OPW|TKT?\/|T-)\b/.test(l)) return;
      if (SEG.test(l)) return;
      const re = /(?:^|\s)\d{1,2}\.\s?(?:I\/)?\d?\s?([A-Z][A-Z' -]*\/[A-Z][A-Z' ]*?)(?=\s{2,}|\s+\d{1,2}\.|\s*\(|\s*\*|\s*$)/g; let n;
      while ((n = re.exec(l))) t.passengers.push(n[1].trim().replace(/\s+/g, ' '));
    });
    return t;
  }

  /* ---------- Receipts ---------- */
  const WORDS = /^(TICKET|STATUS|NUMBER|FLIGHT|BOOKED|ISSUED|AGENCY|TRAVEL|PLEASE|ONLINE|RETURN|DEPART|ARRIVE|AIRWAY|DETAIL|AMOUNT|PERSON|MOBILE|SECTOR|ADULTS?|PNRNO|CLASS|RECORD|COUPON)$/;
  const L = {
    pnr: /^(?:AIRLINE |AIRLINES |GDS |RESERVATION |ELECTRONIC )?(?:PNR|BOOKING REF(?:ERENCE)?|RESERVATION CODE|RESERVATION NUMBER|RECORD LOCATOR|CONFIRMATION (?:CODE|NUMBER|NO)|BOOKING (?:CODE|NUMBER|NO|ID)|AIRLINE REF(?:ERENCE)?)(?: ?(?:NO|NUMBER|CODE|REF))?\.?/,
    name: /^(?:PASSENGER(?:'S)?(?: NAME)?(?:S|\(S\))?|NAME(?: OF PASSENGER)?|TRAVELL?ER(?: NAME)?S?|PREPARED FOR|GUEST(?: NAME)?S?)/,
    ticket: /^(?:E-?)?(?:TICKET|TKT|ETKT)(?: ?(?:NO|NUMBER|NUMBERS|NBR))?\.?/,
    base: /^(?:EQUIV(?:ALENT)?\.? (?:FARE|AMT|AMOUNT)(?: PAID)?|BASE FARE|BASIC FARE|AIR ?FARE|FARE)(?! ?(?:CALC|BASIS|RULE|DETAIL|TYPE|FAMILY|BRAND))/,
    tax: /^(?:TOTAL )?TAX(?:ES)?(?:[ ,/&]*(?:AND |& )?(?:FEES?|CHARGES?|SURCHARGES?|CARRIER)[A-Z ,/&]*)?/,
    total: /^(?:GRAND TOTAL|TOTAL(?! ?TAX)(?: (?:FARE|AMOUNT|PRICE|PAID|PAYABLE))?)/,
    other: /^(?:FROM|TO|DATE|CLASS|STATUS|BAGGAGE|BAG|DEPARTS?|DEPARTURE|ARRIVES?|ARRIVAL|ISSUED|ISSUE DATE|ISSUING|FLIGHTS?|SECTOR|OPERATED|TERMINAL|SEAT|AIRLINE|PHONE|MOBILE|EMAIL|FARE BASIS|FARE CALC)/
  };
  const isLabel = (s) => Object.values(L).some((re) => { const x = re.exec(s); return x && /^\s*[:#-]?\s*$/.test(s.slice(x[0].length)); });
  const cells = (line) => { const out = [], re = /\S+(?:\s\S+)*/g; let m; while ((m = re.exec(line))) out.push({ s: m[0], at: m.index, end: m.index + m[0].length }); return out; };
  /* The value beside a label, or under it. good(text) returns the value or ''. */
  function near(grid, label, good, last) {
    let found = '';
    for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c], x = label.exec(cell.s); if (!x) continue;
      const rest = cell.s.slice(x[0].length); if (/^[A-Z0-9]/.test(rest)) continue;
      const own = rest.replace(/^[\s:#.-]+/, ''); let v = own && good(own);
      if (!v && !own) {
        const side = grid[r][c + 1]; if (side && !isLabel(side.s)) v = good(side.s.replace(/^[:#\s]+/, ''));
        for (let k = 1; !v && k <= 2 && grid[r + k]; k++) {
          const under = grid[r + k].filter((o) => o.at < cell.end + 4 && o.end > cell.at - 4 && !isLabel(o.s)).sort((a, b) => Math.abs(a.at - cell.at) - Math.abs(b.at - cell.at))[0];
          if (under) v = good(under.s);
        }
      }
      if (v) { if (!last) return v; found = v; }
    }
    return found;
  }
  const NAME = new RegExp("([A-Z][A-Z' .-]{0,40}\\/ ?[A-Z][A-Z' .]{0,50}|" + TITLE + "\\.? [A-Z][A-Z' .-]{2,60})");
  const cleanName = (s) => { const x = NAME.exec(s); return x ? x[1].replace(/\s*\/\s*/, '/').replace(/\s+/g, ' ').replace(/[ .-]+$/, '') : ''; };
  const pnrOf = (s) => { const x = /^(?:[A-Z0-9]{2}\/)?([A-Z0-9]{6})(?![A-Z0-9])/.exec(s); return x && !WORDS.test(x[1]) ? x[1] : ''; };
  const CUR = new RegExp('\\b(' + D.currencies.join('|') + ')\\b');
  function money(s) {
    const x = /(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?(?![\d,])/.exec(s); if (!x) return null;
    const cur = CUR.exec(s); return { n: +(x[1].replace(/,/g, '') + (x[2] || '')), cur: cur ? cur[1] : /৳|\bTK\b|\bTAKA\b/.test(s) ? 'BDT' : '' };
  }
  const goodMoney = (s) => { const v = money(s); return v && (v.cur || v.n >= 10) ? v : ''; };
  function taxLine(lines) { /* TAX 500BD 2000E5 1200UT */
    for (let i = 0; i < lines.length; i++) {
      if (!/^\s*TAX/.test(lines[i])) continue; const all = []; let k = i;
      do { const re = /(\d[\d,]*(?:\.\d+)?)\s?([A-Z][A-Z0-9])\b/g; let m; while ((m = re.exec(lines[k]))) all.push(+m[1].replace(/,/g, '')); k++; } while (lines[k] && /^\s+(?:[A-Z]{3}\s*)?\d[\d,.]*\s?[A-Z][A-Z0-9]\b/.test(lines[k]) && !/TOTAL/.test(lines[k]));
      if (all.length > 1) return { n: Math.round(all.reduce((a, b) => a + b, 0) * 100) / 100, cur: (CUR.exec(lines[i]) || [])[1] || '' };
    }
    return null;
  }
  const NOTPORT = /^(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|SUN|MON|TUE|WED|THU|FRI|SAT|BDT|USD|EUR|GBP|AED|SAR|BAG|TAX|PNR|MRS|ARR|DEP|THE|FOR|AND|NVB|NVA|ADT|CHD|INF|AIR|VIA|REF|NOT|YOU|ARE|OUT|SEE|PER|ALL|ANY|CAN|MAY|NEW|OUR|HAS|WAS|PCS|KGS|ETK|TKT|FLT|HRS|MIN|WAY|ONE|TWO|DAY|END|AGE|SEX|DOB|BUS|CAR)$/;
  function ports(s) {
    let out = [], m; const hit = (c) => c in D.airports && !NOTPORT.test(c);
    const inBrackets = [...s.matchAll(/[([]([A-Z]{3})[)\]]/g)].filter((x) => x[1] in D.airports).map((x) => x[1]); if (inBrackets.length > 1) return inBrackets;
    const re = /\b([A-Z]{3})([A-Z]{3})?\b/g; while ((m = re.exec(s))) { if (m[2]) { if (hit(m[1]) && hit(m[2])) out.push(m[1], m[2]); } else if (hit(m[1])) out.push(m[1]); }
    if (out.length < 2) { const c = []; Object.keys(D.cities).forEach((n) => { let i = -1; while ((i = s.indexOf(n, i + 1)) >= 0) if (!/[A-Z]/.test((s[i - 1] || ' ') + (s[i + n.length] || ' '))) c.push([i, D.cities[n]]); }); const u = c.sort((a, b) => a[0] - b[0]).map((x) => x[1]).filter((x, i, a) => x !== a[i - 1]); if (u.length > 1) out = u; }
    return out;
  }
  function clock(s) {
    const out = []; let m; const re = /\b(\d{1,2}):(\d{2})\s*(AM|PM|[AP])?(?![\d:])|\b([01]\d|2[0-3])([0-5]\d)(?=\s?(?:HRS?|H)?\b)(?!\s?(?:KG|BDT))/g;
    while ((m = re.exec(s))) { const v = m[1] ? time(m[1] + ':' + m[2] + (m[3] ? m[3][0] : '')) : m[4] + ':' + m[5]; if (v) { const p = /^\s*(?:HRS?|H)?\s*\(?\+\s?(\d)/.exec(s.slice(m.index + m[0].length)); out.push({ v, plus: p ? +p[1] : 0 }); } }
    return out;
  }
  const CLS = (s) => { const w = /\b(PREMIUM ECONOMY|ECONOMY|BUSINESS|FIRST)\b/.exec(s), c = /\bCLASS\s*[:-]?\s*([A-Z])\b/.exec(s); return w ? w[1][0] + w[1].slice(1).toLowerCase() : c ? c[1] : ''; };
  function bagOf(s) {
    const re = /\b(\d{1,2})\s?(KGS?|K|PCS?|PIECES?|P)\b/g; let m;
    while ((m = re.exec(s))) { if (/(CABIN|HAND|CARRY)[A-Z :-]*$/.test(s.slice(Math.max(0, m.index - 24), m.index)) || /^\s*(CABIN|HAND|CARRY)/.test(s.slice(m.index + m[0].length))) continue; if (+m[1]) return +m[1] + (m[2][0] === 'K' ? ' KG' : ' PC'); }
    return '';
  }
  const statusOf = (s) => { const c = /\b(HK|HL|UN|UC|HX|TK|KK|RR|NN)\d{1,2}\b/.exec(s); return c ? c[1] : /\bWAIT-?LIST/.test(s) ? 'HL' : /\bCANCELL?ED\b/.test(s) ? 'HX' : /\b(CONFIRMED|OK)\b/.test(s) ? 'OK' : ''; };
  function flightAt(line) {
    if (/\b(FARE|TAX|TOTAL|AMOUNT|PRICE|PHONE|TEL|MOBILE)\b/.test(line)) return null;
    const re = /(?:^|[^A-Z0-9])([A-Z][A-Z0-9]|\d[A-Z])[\s-]?(\d{1,4})(?![\d,.:]|\s?KG|[A-Z]{3})/g; let m;
    while ((m = re.exec(line))) {
      const known = m[1] in D.airlines && m[2].length > 1, sure = /\bFLIGHT\b/.test(line) || ports(line).length > 1;
      if (known || (sure && m[2].length > 2 && !MON.some((x) => x.startsWith(m[1])))) return { airline: m[1], number: String(+m[2]), at: m.index, len: m[0].length };
    }
    return null;
  }
  function readBlock(lines, f, today) {
    const s = lines.join('\n'), k = s.indexOf(f.line); let u = k < 0 ? s : blank(s, [{ at: k + f.at, len: f.len }]);
    const ds = dates(u, today); u = blank(u, ds); const p = ports(u), t = clock(u), d0 = ds[0];
    const out = newFlight({ airline: f.airline, number: f.number, date: d0 ? d0.date : '', from: p[0] || '', to: p.find((x) => x !== p[0]) || '', dep: t[0] ? t[0].v : '', arr: t[1] ? t[1].v : '', arrDay: t[1] ? t[1].plus : 0, cls: CLS(u), bag: bagOf(u), status: statusOf(u) });
    if (d0 && d0.guessed) out.guessed = true; if (d0 && d0.swap) out.swap = true;
    if (!out.arrDay && ds[1]) out.arrDay = Math.max(0, dayGap(out.date, ds[1].date));
    out.score = (out.date ? 1 : 0) + p.slice(0, 2).length + t.slice(0, 2).length; return out;
  }
  /* Narrow tables break a cell over two or three lines ("XX" above "201"). Put each flight back on one line. */
  function unwrap(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const head = cells(lines[i]), first = head.findIndex((c) => /^(FLIGHT|FLT)\b/.test(c.s)); out.push(lines[i]);
      if (first < 0 || head.length < 4 || !head.some((c) => /^(DATE|FROM|DEPART|TO$)/.test(c.s))) continue;
      const rows = []; let k = i + 1;
      for (; k < lines.length && k < i + 40; k++) {
        const list = cells(lines[k]); if (/^(BASE |BASIC |AIR ?)?(FARE|TAX|TOTAL|EQUIV|PAYMENT|NOTE)/.test(list[0].s)) break;
        const put = list.map((c) => [head.reduce((b, h, n) => (Math.abs(h.at - c.at) < Math.abs(head[b].at - c.at) ? n : b), 0), c.s]), mine = put.find((x) => x[0] === first);
        if (mine && /^([A-Z][A-Z0-9]|\d[A-Z])\b/.test(mine[1])) rows.push({ n: 0, col: head.map(() => []) }); else if (!rows.length || rows[rows.length - 1].n > 2) break;
        const r = rows[rows.length - 1]; r.n++; put.forEach(([n, s]) => r.col[n].push(s));
      }
      if (!rows.some((r) => r.n > 1)) continue;
      rows.forEach((r) => out.push(r.col.map((c) => c.join(' ')).filter(Boolean).join('  '))); i = k - 1;
    }
    return out;
  }
  function receipt(lines, today) {
    lines = unwrap(lines);
    const t = empty('receipt'), grid = lines.map(cells);
    t.pnr = near(grid, L.pnr, pnrOf);
    /* Ticket numbers. A Bangladeshi mobile number has the same length, so it needs the word "ticket" near it. */
    const said = [], loose = [];
    lines.forEach((l, i) => { const re = /(\+?)\b(\d{3})[ -]?(\d{10})\b/g; let m; while ((m = re.exec(l))) { const v = m[2] + ' ' + m[3], about = /\b(E-?TICKET|TICKET|TKT|ETKT)\b/; if (m[1]) continue; if (about.test(l) || about.test(lines[i - 1] || '')) said.push(v); else if (!(m[2] === '880' && /^1[3-9]/.test(m[3]))) loose.push(v); } });
    t.tickets = [...new Set(said.length ? said : loose)].slice(0, 9);
    /* Names: every SURNAME/GIVEN on a line, else the value of a name label */
    const names = []; const first = near(grid, L.name, cleanName); if (first) names.push(first);
    grid.forEach((row) => row.forEach((c) => { const x = new RegExp("^(?:\\d{1,2}[.)]\\s*)?([A-Z][A-Z' -]*\\/ ?[A-Z][A-Z' ]*? " + TITLE + ')\\b').exec(c.s); if (x) names.push(cleanName(x[1])); }));
    t.passengers = [...new Set(names)].slice(0, 9);
    /* Flights: details stand after the flight number on most receipts, before it on some. Take the way that fits better. */
    const hits = []; lines.forEach((l, i) => { const f = flightAt(l); if (f) hits.push(Object.assign(f, { i, line: l })); });
    const way = (from, to) => hits.map((h, n) => readBlock(lines.slice(from(h, n), to(h, n)), h, today)), sum = (a) => a.reduce((x, f) => x + f.score, 0);
    const after = way((h) => h.i, (h, n) => Math.min(hits[n + 1] ? hits[n + 1].i : lines.length, h.i + 14)), before = way((h, n) => Math.max(n ? hits[n - 1].i + 1 : 0, h.i - 8), (h) => h.i + 1);
    const seen = {}; (sum(before) > sum(after) ? before : after).forEach((f) => { const k = f.airline + f.number, old = seen[k] && (seen[k].find((o) => !o.date || !f.date || o.date === f.date)); if (old) { Object.keys(f).forEach((x) => { if (!old[x] && f[x]) old[x] = f[x]; }); return; } if (f.score < 1) return; (seen[k] = seen[k] || []).push(f); t.flights.push(f); });
    t.flights.forEach((f) => { delete f.score; });
    const all = lines.join('\n'), cls = CLS(all), bag = bagOf(all); t.flights.forEach((f) => { f.cls = f.cls || cls; f.bag = f.bag || bag; });
    const total = near(grid, L.total, goodMoney, true), base = near(grid, L.base, goodMoney), tax = taxLine(lines) || near(grid, L.tax, goodMoney);
    t.fare = { cur: (total && total.cur) || (base && base.cur) || (tax && tax.cur) || '', base: base ? base.n : null, tax: tax ? tax.n : null, total: total ? total.n : null };
    const eq = near(grid, /^EQUIV(?:ALENT)?\.? (?:FARE|AMT|AMOUNT)(?: PAID)?/, goodMoney); if (eq) t.fare.base = eq.n;
    return t;
  }

  /* ---------- Whole ticket ---------- */
  function empty(kind) { return { kind: kind || 'typed', passengers: [], pnr: '', tickets: [], flights: [], fare: { cur: 'BDT', base: null, tax: null, total: null } }; }
  function clean(text) {
    return String(text || '').slice(0, MAX).replace(/\r\n?/g, '\n').replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/\t/g, '    ').replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '')
      .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u2192\u27a4\u2708]/g, ' - ').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).toUpperCase();
  }
  function parse(text, opt) {
    const today = (opt && opt.today) || localToday(), up = clean(text), lines = up.split('\n').map((l) => l.slice(0, 400).replace(/\s+$/, '')).filter((l) => l.trim()).slice(0, 3000);
    if (!lines.length) return empty('none');
    if (lines.some((l) => /^P[<A-Z][A-Z]{3}[A-Z<]{20,}/.test(l.replace(/ /g, '')) && /<</.test(l))) return empty('passport');
    const g = gds(lines, today), r = receipt(g ? lines.filter((l) => !SEG.test(l)) : lines, today);
    if (g) { g.pnr = g.pnr || r.pnr; g.passengers = g.passengers.length ? [...new Set(g.passengers)].slice(0, 9) : r.passengers; g.tickets = r.tickets; g.fare = r.fare; const bag = bagOf(lines.join('\n')); g.flights.forEach((f) => { f.bag = f.bag || bag; }); }
    const t = g || r; t.fare.cur = t.fare.cur || 'BDT';
    if (!t.flights.length && !t.tickets.length && !(t.pnr && t.passengers.length)) t.kind = 'none';
    return t;
  }

  /* ---------- Checks ---------- */
  const minutes = (f, end) => day(f.date) * 1440 + (end ? f.arrDay * 1440 : 0) + +(end ? f.arr : f.dep).slice(0, 2) * 60 + +(end ? f.arr : f.dep).slice(3);
  function check(t, opt) {
    const today = (opt && opt.today) || localToday(), out = [], add = (code, at, more) => out.push(Object.assign({ code, at }, more));
    if (!t.passengers.some(Boolean)) add('noName', 'passengers.0');
    if (!t.pnr) add('noPnr', 'pnr'); else if (!/^[A-Z0-9]{6}$/.test(t.pnr)) add('oddPnr', 'pnr');
    if (!t.tickets.some(Boolean)) add('noTicket', 'tickets.0');
    t.tickets.forEach((n, i) => { if (n && n.replace(/[\s-]/g, '').length !== 13) add('oddTicket', 'tickets.' + i); });
    if (!t.flights.length) add('noFlight', 'flights');
    t.flights.forEach((f, i) => {
      const at = 'flights.' + i + '.', n = i + 1;
      [['number', f.airline && f.number], ['date', f.date], ['from', f.from], ['to', f.to], ['dep', f.dep], ['arr', f.arr]].forEach(([k, v]) => { if (!v) add('missing', at + k, { n, field: k }); });
      ['from', 'to'].forEach((k) => { if (f[k] && !(f[k] in D.airports)) add('noAirport', at + k, { n, v: f[k] }); });
      if (f.date && day(f.date) < day(today)) add('past', at + 'date', { n }); else if (f.guessed) add('guessed', at + 'date', { n });
      if (f.swap) add('swap', at + 'date', { n });
      const st = f.status && (D.status[f.status] || 'unknown'); if (st && st !== 'ok') add('status', at + 'status', { n, v: f.status, is: st });
      if (f.dep && f.arr && !f.arrDay && f.arr < f.dep) add('nextDay', at + 'arr', { n });
      const p = t.flights[i - 1]; if (!p) return;
      if (p.to && f.from && p.to !== f.from) add('gap', at + 'from', { n, v: p.to, w: f.from });
      else if (p.to && p.date && p.arr && f.date && f.dep) { const d = minutes(f) - minutes(p, true); if (d <= 0) add('overlap', at + 'dep', { n }); else if (d < 60) add('short', at + 'dep', { n, v: d }); }
    });
    const m = t.fare; if (m.base !== null && m.tax !== null && m.total !== null && Math.abs(m.base + m.tax - m.total) > 1) add('sum', 'fare.total', { v: Math.round((m.base + m.tax) * 100) / 100 });
    return out;
  }
  return { parse, check, empty, newFlight, time, MAX };
});
