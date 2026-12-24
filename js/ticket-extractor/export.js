/* Ticket extractor: what goes out. No page code here.
   message(ticket, words, options) -> text for the client     csv(ticket)     json(ticket) */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./data.js')); else root.TicketExport = make(root.TicketData); })(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const digits = (s, w) => (w.digits ? String(s).replace(/\d/g, (d) => w.digits[d]) : String(s));
  const niceDate = (iso, w) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return w.ymd ? y + '年' + +m + '月' + +d + '日' : digits(+d, w) + ' ' + w.months[m - 1] + ' ' + digits(y, w); };
  const amount = (n, cur, w) => { const s = n.toLocaleString('en-US', { maximumFractionDigits: 2 }); return (cur === 'BDT' ? '৳' : cur + ' ') + digits(s, w); };
  const place = (c) => (D.airports[c] ? D.airports[c] + ' (' + c + ')' : c);
  function message(t, w, o) {
    const out = [], line = (k, v) => { if (v) out.push(k + ': ' + v); };
    out.push('*' + w.title + '*');
    line(w.name, t.passengers.filter(Boolean).join(', ')); line(w.pnr, t.pnr); line(w.ticket, t.tickets.filter(Boolean).join(', '));
    t.flights.forEach((f, i) => {
      const plus = f.arrDay ? ' (' + (f.arrDay > 0 ? '+' : '') + digits(f.arrDay, w) + ' ' + w.day + ')' : '';
      out.push('', '*' + w.flight + ' ' + digits(i + 1, w) + ': ' + ((f.airline ? (D.airlines[f.airline] ? D.airlines[f.airline] + ' ' : '') + f.airline + ' ' : '') + f.number).trim() + '*');
      line(w.date, niceDate(f.date, w)); line(w.from, [place(f.from), digits(f.dep, w)].filter(Boolean).join(', ')); line(w.to, f.to || f.arr ? [place(f.to), digits(f.arr, w) + plus].filter(Boolean).join(', ') : '');
      if (f.status && (D.status[f.status] || 'unknown') !== 'ok') line(w.st, w.is[D.status[f.status] || 'unknown'] + ' (' + f.status + ')');
      line(w.cls, f.cls); line(w.bag, f.bag);
    });
    if (o.price > 0) out.push('', w.price + ': ' + amount(o.price, o.cur || 'BDT', w));
    const by = [o.agency, o.licence && w.licence + ' ' + o.licence].filter(Boolean).join(', '); if (by) out.push('', w.by + ': ' + by);
    out.push('', w.verify); return out.join('\n');
  }
  /* A cell that starts like a formula gets an apostrophe, so a spreadsheet shows it as text. */
  const cell = (v) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const COLS = ['passengers', 'pnr', 'ticket_numbers', 'flight', 'date', 'from', 'to', 'departs', 'arrives', 'arrives_day', 'class', 'baggage', 'status', 'currency', 'base_fare', 'taxes', 'total'];
  function csv(t) {
    const rows = (t.flights.length ? t.flights : [null]).map((f) => { const g = f || {}; return [t.passengers.join('; '), t.pnr, t.tickets.join('; '), f ? (g.airline + ' ' + g.number).trim() : '', g.date, g.from, g.to, g.dep, g.arr, f ? g.arrDay : '', g.cls, g.bag, g.status, t.fare.cur, t.fare.base, t.fare.tax, t.fare.total]; });
    return '\ufeff' + [COLS].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }
  const json = (t) => JSON.stringify({ passengers: t.passengers, pnr: t.pnr, tickets: t.tickets, flights: t.flights.map((f) => ({ airline: f.airline, number: f.number, date: f.date, from: f.from, to: f.to, departs: f.dep, arrives: f.arr, arrivesDay: f.arrDay, class: f.cls, baggage: f.bag, status: f.status })), fare: { currency: t.fare.cur, base: t.fare.base, taxes: t.fare.tax, total: t.fare.total } }, null, 2);
  return { message, csv, json, niceDate, amount };
});
