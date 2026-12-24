/* Run with: node tests/ticket-extractor.test.js   Every expected value below was worked out by hand. */
const path = process.env.TX || '../js/ticket-extractor/';
const R = require(path + 'parse.js'), X = require(path + 'export.js'), assert = require('assert');
const today = '2027-01-14', P = (s) => R.parse(s, { today }), codes = (t) => R.check(t, { today }).map((c) => c.code + '@' + c.at);
let n = 0, bad = 0; const test = (name, f) => { n++; try { f(); } catch (e) { bad++; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 12).join('\n     ')); } };
const eq = (a, b) => assert.deepStrictEqual(a, b), fl = (f) => [f.airline + f.number, f.date, f.from, f.to, f.dep, f.arr, f.arrDay, f.cls, f.status];

test('Amadeus style, weekday digit gives the year', () => {
  const t = P('--- TST RLR ---\nRP/DACXX0100/DACXX0100            AA/SU  10JAN27/0630Z   K7M4QP\n  1.RAHIM/MD KARIM MR   2.BEGUM/SHIRIN MRS\n  3  XX 201 Y 14FEB 7 DACDXB HK2       0940 1315   *1A/E*\n  4  XX 202 Y 28FEB 7 DXBDAC HK2       2250 0525+1 *1A/E*\n  5 AP DAC 02 5550000\n  7 FA PAX 000-2400000001/ETXX/10JAN27/DACXX0100/42300000/S3-4/P1');
  eq(t.kind, 'gds'); eq(t.pnr, 'K7M4QP'); eq(t.passengers, ['RAHIM/MD KARIM MR', 'BEGUM/SHIRIN MRS']); eq(t.tickets, ['000 2400000001']);
  eq(t.flights.map(fl), [['XX201', '2027-02-14', 'DAC', 'DXB', '09:40', '13:15', 0, 'Y', 'HK'], ['XX202', '2027-02-28', 'DXB', 'DAC', '22:50', '05:25', 1, 'Y', 'HK']]); eq(codes(t), []);
});
test('Sabre style, joined class, A and P times, arrival date', () => {
  const t = P('K7M4QP\n 1.1RAHIM/MD KARIM MR\n 1 EK 585M 14FEB S DACDXB HK1   140A  455A  /DCEK*ABC123 /E\n 2 EK 584M 28FEB S DXBDAC HK1  1045P  525A  01MAR M /DCEK*ABC123 /E');
  eq(t.pnr, 'K7M4QP'); eq(t.passengers, ['RAHIM/MD KARIM MR']);
  eq(t.flights.map(fl), [['EK585', '2027-02-14', 'DAC', 'DXB', '01:40', '04:55', 0, 'M', 'HK'], ['EK584', '2027-02-28', 'DXB', 'DAC', '22:45', '05:25', 1, 'M', 'HK']]);
});
test('Galileo style, # and *1 for next day', () => {
  const t = P('K7M4QP/WS QSBYC\n 1.1RAHIM/MD KARIM MR\n 1. BG  147 Y  14FEB DACDXB HK1  1930 #2315 O        SU\n 2. BG  148 Y  20FEB DXBDAC HK1  2350  0745*1 O     SA');
  eq(t.pnr, 'K7M4QP'); eq(t.flights.map((f) => [f.arr, f.arrDay]), [['23:15', 1], ['07:45', 1]]); eq(codes(t).filter((c) => /guessed/.test(c)).length, 2);
});
test('times 12:05A, 1200N, 1155P', () => { eq([R.time('1205A'), R.time('1200N'), R.time('1155P'), R.time('1200M'), R.time('2460'), R.time('940'), R.time('9:40')], ['00:05', '12:00', '23:55', '00:00', '', '09:40', '09:40']); });
const RECEIPT = 'SAMPLE AIR                         E-TICKET RECEIPT\nPASSENGER NAME        BOOKING REFERENCE      TICKET NUMBER\nRAHIM/MD KARIM MR     K7M4QP                 000 2400000001\nFLIGHT   DATE         FROM         TO           DEPART   ARRIVE   CLASS     BAG    STATUS\nXX 201   14 Feb 2027  DHAKA (DAC)  DUBAI (DXB)  09:40    13:15    ECONOMY   30KG   CONFIRMED\nXX 202   28 Feb 2027  DUBAI (DXB)  DHAKA (DAC)  14:50    21:25    ECONOMY   30KG   CONFIRMED\nFARE    BDT 42,000\nTAXES   BDT 11,850\nTOTAL   BDT 53,850\nContact +880 1712 345678  8801712345678';
test('receipt table, labels above values', () => {
  const t = P(RECEIPT); eq(t.kind, 'receipt'); eq([t.pnr, t.passengers, t.tickets], ['K7M4QP', ['RAHIM/MD KARIM MR'], ['000 2400000001']]);
  eq(t.flights.map(fl), [['XX201', '2027-02-14', 'DAC', 'DXB', '09:40', '13:15', 0, 'Economy', 'OK'], ['XX202', '2027-02-28', 'DXB', 'DAC', '14:50', '21:25', 0, 'Economy', 'OK']]);
  eq(t.fare, { cur: 'BDT', base: 42000, tax: 11850, total: 53850 }); eq(t.flights[0].bag, '30 KG'); eq(codes(t), []);
});
test('narrow table with cells broken over lines', () => {
  const t = P('Flight  Date       From        To          Depart  Arrive  Class   Bag    Status\nXX      14 Feb     Dhaka       Dubai\n                                           09:40   13:15  Economy  30KG   Confirmed\n201     2027       (DAC)       (DXB)\nXX      28 Feb     Dubai       Dhaka\n                                           14:50   21:25  Economy  30KG   Confirmed\n202     2027       (DXB)       (DAC)\nFare   BDT 42,000\nTotal  BDT 53,850');
  eq(t.flights.map(fl), [['XX201', '2027-02-14', 'DAC', 'DXB', '09:40', '13:15', 0, 'Economy', 'OK'], ['XX202', '2027-02-28', 'DXB', 'DAC', '14:50', '21:25', 0, 'Economy', 'OK']]); eq(t.fare.total, 53850);
});
test('receipt list, label beside value, city names, itemised tax', () => {
  const t = P('Passenger: MR MD KARIM RAHIM\nAirline PNR: XX/K7M4QP\nE-Ticket No: 000-2400000001\nFlight: BS 341\nDate: Sunday, February 14, 2027\nDeparture: Dhaka 7:10 PM\nArrival: Dubai (DXB) and Dhaka\nCabin baggage 7KG\nChecked baggage: 2PC\nFARE BDT 40000\nTAX BDT 500BD 2000E5 1200UT\nTOTAL BDT 43700');
  eq([t.pnr, t.passengers, t.tickets], ['K7M4QP', ['MR MD KARIM RAHIM'], ['000 2400000001']]); eq([t.flights[0].airline + t.flights[0].number, t.flights[0].date, t.flights[0].dep, t.flights[0].bag], ['BS341', '2027-02-14', '19:10', '2 PC']); eq(t.fare, { cur: 'BDT', base: 40000, tax: 3700, total: 43700 });
});
test('details printed before the flight number', () => { const t = P('PNR: K7M4QP\nName: RAHIM/KARIM MR\nDAC 09:40 - DXB 13:15\n14 Feb 2027\nXX 201 Economy\nDXB 14:50 - DAC 21:25\n28 Feb 2027\nXX 202 Economy'); eq(t.flights.map((f) => fl(f).slice(0, 6)), [['XX201', '2027-02-14', 'DAC', 'DXB', '09:40', '13:15'], ['XX202', '2027-02-28', 'DXB', 'DAC', '14:50', '21:25']]); });
test('equivalent fare is used when the fare is in another currency', () => eq(P('FLIGHT XX 201 DAC DXB 14FEB27 0940 1315\nFARE USD 380.00\nEQUIV FARE PAID BDT 45600\nTAX BDT 11850\nTOTAL BDT 57450').fare, { cur: 'BDT', base: 45600, tax: 11850, total: 57450 }));
test('a mobile number is not a ticket number', () => { eq(P('XX 201 14FEB27 DAC DXB 0940 1315\nCall 8801712345678').tickets, []); eq(P('XX 201 14FEB27 DAC DXB\nTicket 880 1712345678').tickets, ['880 1712345678']); });
test('day first dates, swap flagged', () => { const t = P('XX 201 03/02/2027 DAC DXB 09:40 13:15'); eq(t.flights[0].date, '2027-02-03'); assert(codes(t).includes('swap@flights.0.date')); eq(P('XX 201 14/02/2027 DAC DXB 09:40 13:15').flights[0].swap, undefined); });
test('no year: December seen in January is this December; 29 February', () => { eq(P('XX 201 14DEC DAC DXB 0940 1315').flights[0].date, '2027-12-14'); eq(P('XX 201 05JAN DAC DXB 0940 1315').flights[0].date, '2028-01-05'); eq(P('XX 201 29FEB DAC DXB 0940 1315').flights[0].date, '2028-02-29'); eq(P('XX 201 31FEB27 DAC DXB 0940 1315').flights[0].date, ''); });
test('year change on arrival', () => eq(P(' 1 EK 585M 31DEC F DACDXB HK1  1045P  215A  01JAN S').flights[0].arrDay, 1));
const seg = (s) => P('K7M4QP\n1.RAHIM/KARIM MR\n' + s);
test('status codes', () => { const c = R.check(seg(' 1 XX 201 Y 14FEB 7 DACDXB HL1 0940 1315\n 2 XX 202 Y 28FEB 7 DXBDAC TK1 1450 2125\n 3 XX 203 Y 10MAR 3 DACDXB ZZ1 1450 2125'), { today }).filter((x) => x.code === 'status'); eq(c.map((x) => x.is), ['waitlist', 'changed', 'unknown']); });
test('route gap, overlap, short connection, next day', () => {
  eq(codes(seg(' 1 XX 201 Y 14FEB 7 DACDXB HK1 0940 1315\n 2 XX 202 Y 28FEB 7 AUHDAC HK1 1450 2125')), ['noTicket@tickets.0', 'gap@flights.1.from']);
  eq(codes(seg(' 1 XX 201 Y 14FEB 7 DACDXB HK1 0940 1315\n 2 XX 9 Y 14FEB 7 DXBLHR HK1 1300 1725')).slice(1), ['overlap@flights.1.dep']);
  const c = R.check(seg(' 1 XX 201 Y 14FEB 7 DACDXB HK1 0940 1315\n 2 XX 9 Y 14FEB 7 DXBLHR HK1 1355 1725'), { today })[1]; eq([c.code, c.v], ['short', 40]);
  eq(codes(seg(' 1 XX 201 Y 14FEB 7 DACDXB HK1 0940 1315\n 2 XX 9 Y 14FEB 7 DXBLHR HK1 1415 1725')).slice(1), []);
  eq(codes(seg(' 1 XX 201 Y 14FEB 7 DXBDAC HK1 2250 0525')).slice(1), ['nextDay@flights.0.arr']);
});
test('fare sum, tolerance of one', () => { const t = P(RECEIPT); t.fare.total = 53851; eq(codes(t), []); t.fare.total = 53852; eq(codes(t), ['sum@fare.total']); });
test('past flight, unknown airport, missing details', () => { eq(codes(P('PNR K7M4QP\nXX 201 13JAN27 DAC DXB 0940 1315')).filter((c) => /past/.test(c)), ['past@flights.0.date']); assert(codes(seg(' 1 XX 201 Y 14FEB 7 DACQQQ HK1 0940 1315')).includes('noAirport@flights.0.to')); assert(codes(P('BG 147 14FEB27')).includes('missing@flights.0.from')); });
test('empty, noise, passport, HTML, huge', () => {
  eq(P('').kind, 'none'); eq(P(null).kind, 'none'); eq(P('   \n ').kind, 'none'); eq(P('Hello, how are you today? Call me at 5.').kind, 'none'); eq(P('P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10').kind, 'passport');
  P('<img src=x onerror=alert(1)>'); const s = Date.now(); P('A'.repeat(200000)); P('XX 201 '.repeat(30000)); P('A/'.repeat(60000)); P('1 '.repeat(60000)); P(('X '.repeat(150) + '\n').repeat(400)); P((RECEIPT + '\n').repeat(120)); const ms = Date.now() - s; assert(ms < 4000, 'took ' + ms + 'ms');
});
test('Bangla digits in pasted text', () => eq(P('XX ২০১ ১৪ Feb ২০২৭ DAC DXB ০৯:৪০ ১৩:১৫').flights[0].dep, '09:40'));
const W = { title: 'T', name: 'N', pnr: 'P', ticket: 'K', flight: 'F', date: 'D', from: 'A', to: 'B', cls: 'C', bag: 'G', price: 'Price', licence: 'Lic', by: 'By', verify: 'V', day: 'day', st: 'Status', is: { waitlist: 'Waitlist' }, months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ') };
test('message', () => { const m = X.message(P(RECEIPT), W, { price: 55000, cur: 'BDT', agency: 'Meghna', licence: '[NUMBER]' }); assert(m.includes('B: Dubai (DXB), 13:15') && m.includes('D: 14 Feb 2027') && m.includes('Price: ৳55,000') && m.includes('By: Meghna, Lic [NUMBER]'), m); assert(!/undefined|null|NaN/.test(X.message(R.empty(), W, {}))); });
test('the message says so when a flight is not confirmed', () => { const m = (s) => X.message(seg(' 1 XX 201 Y 14FEB 7 DACDXB ' + s + '1 0940 1315'), W, {}); assert(m('HL').includes('Status: Waitlist (HL)')); assert(!m('HK').includes('Status')); });
test('CSV: two flights, no formulas', () => { const t = P(RECEIPT); t.passengers[0] = '=HYPERLINK("x")'; const c = X.csv(t).trim().split('\r\n'); eq(c.length, 3); assert(c[1].startsWith('"\'=HYPERLINK(""x"")"'), c[1]); eq(c[1].split(',').slice(-4), ['BDT', '42000', '11850', '53850']); eq(JSON.parse(X.json(t)).flights.length, 2); });
console.log(n - bad + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
