/* Tiketo prototype. Plain JavaScript: no framework, no build step, no internet needed.
   1. Screen   a small base class: change the state and the page follows
   2. Actions  what each button does (go to a page, open a dialog, show a menu, show a message)
   3. Shell    sidebar, search, notifications, language, theme */
window.Tiketo = { screens: {}, dialogs: {}, pages: [], languages: [], current: null };

(function (T) {
  'use strict';
  const root = document.documentElement, body = document.body, page = body.dataset.page, kind = body.dataset.kind;
  const atRoot = page === 'index';
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const isPhone = () => innerWidth < 768;

  /* ---------- 1. Screen ---------- */
  const HOLE = /\{\{ *(\w+) *\}\}/g;
  class Screen {
    constructor() { this.state = {}; }
    setState(change, done) {
      const p = typeof change === 'function' ? change(this.state) : change;
      this.state = Object.assign({}, this.state, p);
      this.update(); if (done) done.call(this);
    }
    renderVals() { return {}; }
    mount(content, place) {
      const box = document.importNode(content, true); this.holes = []; this.values = {};
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const n = walk.currentNode;
        if (n.nodeType === 3) { if (n.data.includes('{{')) this.holes.push({ n, t: n.data }); continue; }
        for (const a of [...n.attributes]) {
          if (a.name.startsWith('data-on-')) {
            const ev = a.name.slice(8), fn = a.value;
            const name = ev === 'change' && n.tagName !== 'SELECT' && !/checkbox|radio/.test(n.type) ? 'input' : ev;
            n.addEventListener(name, (e) => { const f = this.values[fn]; if (typeof f === 'function') f(e); });
          } else if (a.value.includes('{{')) this.holes.push({ n, a: a.name, t: a.value });
        }
      }
      this.update(); place.replaceChildren(box);
      if (this.componentDidMount) this.componentDidMount();
    }
    update() {
      if (!this.holes) return;
      const v = this.values = this.renderVals();
      const late = [];
      for (const h of this.holes) {
        const s = h.t.replace(HOLE, (_, k) => (v[k] === undefined || v[k] === null ? '' : v[k]));
        if (s === h.last) { if (h.a === 'value' && h.n.value !== s) late.push([h, s]); continue; }
        h.last = s;
        if (!h.a) h.n.data = s;
        else if (h.a === 'value') late.push([h, s]);
        else h.n.setAttribute(h.a, s);
      }
      late.forEach(([h, s]) => { if (h.n.value !== s) h.n.value = s; });
    }
    unmount() { if (this.componentWillUnmount) this.componentWillUnmount(); }
  }
  window.Screen_ = Screen; T.Screen = Screen;

  let shown = '';
  function draw() {
    const phone = isPhone() && T.screens.phone, want = phone ? 'phone' : 'desktop';
    const place = $('#screen');
    body.classList.toggle('is-phone', !!phone);
    if (want !== shown) {
      if (T.current) T.current.unmount();
      shown = want; const S = T.screens[want]; T.current = new S();
      const kept = keep(); if (kept) Object.assign(T.current.state, kept);
      T.current.mount($('#' + want).content, place);
      place.querySelectorAll('[data-layer]').forEach((l) => { l.hidden = true; });
      paintTheme();
    }
    shell();
  }
  /* The template picked in the gallery opens in the editor. */
  function keep() {
    if (page === 'settings-display') return { h: ['light', 'dark', 'system'].indexOf(window.tiketoTheme) };
    if (page !== 'ticket-editor') return null;
    const m = /[?&]template=(\d)/.exec(location.search); return m ? { tpl: +m[1] } : null;
  }

  /* ---------- 2. Actions ---------- */
  const url = (name) => (name === 'index' ? (atRoot ? 'index.html' : '../index.html') : (atRoot ? 'pages/' : '') + name + '.html');
  function open(href) {
    if (/^(#|mailto:|tel:|https?:)/.test(href)) { location.href = href; return; }
    const q = [];
    if (window.tiketoTheme !== 'light') q.push('theme=' + window.tiketoTheme);
    if (/ticket-editor/.test(href) && T.current && page === 'ticket-maker') q.push('template=' + (T.current.state.k || 0));
    location.href = href + (q.length && !href.includes('?') ? '?' + q.join('&') : '');
  }
  T.go = (name) => open(url(name));
  const known = (name) => T.pages.some((p) => p.n === name);

  function toast(text) {
    let box = $('#toast'); if (!box) { box = make('<div id="toast" role="status" aria-live="polite"></div>'); body.append(box); }
    box.textContent = text; box.classList.remove('on'); void box.offsetWidth; box.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => box.classList.remove('on'), 3200);
  }
  T.toast = toast;

  let menu = null, menuFrom = null;
  function closeMenu(focus) { if (!menu) return; menu.remove(); menu = null; if (menuFrom) { menuFrom.removeAttribute('aria-expanded'); if (focus) menuFrom.focus(); } }
  function showMenu(from, items, title) {
    const same = menu && menuFrom === from; closeMenu(); if (same) return;
    menuFrom = from; from.setAttribute('aria-expanded', 'true');
    menu = make('<div class="menu" role="menu"></div>');
    if (title) { const h = make('<div class="menu-title"></div>'); h.textContent = title; menu.append(h); }
    items.forEach((it) => {
      if (it === '-') { menu.append(make('<div class="menu-line"></div>')); return; }
      const b = make('<button type="button" role="menuitem"></button>'); b.textContent = it[0];
      if (it[2]) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => { const f = menuFrom; closeMenu(true); typeof it[1] === 'function' ? it[1]() : run(it[1], f); }); menu.append(b);
    });
    body.append(menu);
    const r = from.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    const rtl = root.dir === 'rtl', left = rtl ? r.left : r.right - w < 8 ? r.left : r.width > w ? r.left : r.right - w;
    menu.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px';
    menu.style.top = Math.max(8, r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8) + 'px';
    const first = $('button', menu); if (first) first.focus({ preventScroll: true });
  }

  const COUNTRIES = ['Bangladesh', 'United Arab Emirates', 'Saudi Arabia', 'Malaysia', 'Qatar', 'India', 'Singapore', 'Thailand'];
  function setLabel(el, text) { const s = $$('span', el).filter((x) => x.textContent.trim() && !x.children.length)[0]; if (s) s.textContent = text; else { const n = [...el.childNodes].find((x) => x.nodeType === 3 && x.data.trim()); if (n) n.data = text; } }
  const getLabel = (el) => el.textContent.trim().replace(/\s+/g, ' ');
  function pick(el, list) { const now = getLabel(el); showMenu(el, list.map((x) => [x, () => setLabel(el, x), x === now])); }

  function rowMenu() {
    const M = {
      files: [['Open', 'file'], ['Share', 'menu:share'], ['Keep longer', 'toast:We will keep this file for 30 more days'], ['Delete', 'soon']],
      clients: [['Open', 'client'], ['Add due', 'due-add'], ['New ticket', 'ticket-read']],
      client: [['Open', 'file'], ['Share', 'menu:share']],
      dues: [['Got paid', 'payment-record'], ['Send reminder', 'open:reminder'], ['See client', 'client']],
      'settings-team': [['Change role', 'soon'], ['Remove from agency', 'soon']],
      library: [['Open', 'creative-editor'], ['Write a caption', 'caption'], ['Delete', 'soon']],
      'admin-agencies': [['Open', 'admin-agency'], ['See payments', 'admin-payments']]
    };
    return M[page] || [['Open', 'soon'], ['Edit', 'soon'], ['Delete', 'soon']];
  }
  const MENUS = {
    row: rowMenu,
    admin: () => T.pages.filter((p) => p.s === 'Admin panel' && !/admin-(agency|access|tool-add)$/.test(p.n)).map((p) => [p.t, p.n, p.n === page]).concat(['-', ['Theme', 'menu:theme'], ['Agency side', 'home'], ['View site', 'index'], ['All preview screens', 'screens']]),
    me: () => [['Your profile', 'settings-profile'], ['Settings', 'settings-agency'], ['Language', 'open:language'], ['Theme', 'menu:theme'], '-', kind === 'admin' ? ['Agency side', 'home'] : ['Admin panel', 'admin'], ['View site', 'index'], ['All preview screens', 'screens'], '-', ['Log out', 'login']],
    agency: () => [['Meghna Sky Travels', 'home', true], ['Agency profile', 'settings-agency'], ['Team and roles', 'settings-team'], ['Brand kit', 'brand-kit']],
    theme: () => ['light', 'dark', 'system'].map((t) => [t[0].toUpperCase() + t.slice(1), () => setTheme(t), window.tiketoTheme === t]),
    'new': () => [['Read a ticket', 'ticket-read'], ['Make a ticket', 'ticket-maker'], ['Work out a refund', 'calc-refund'], ['Check a passport', 'passport'], ['Add a due', 'due-add']],
    more: () => [['Clients', 'clients'], ['Dues', 'dues'], ['Settings', 'settings-agency'], ['Language', 'open:language'], ['Theme', 'menu:theme'], '-', ['View site', 'index'], ['All preview screens', 'screens'], ['Log out', 'login']],
    site: () => [['Tools', 'tools'], ['Pricing', 'pricing'], ['Help', 'help'], ['Contact', 'contact'], '-', ['Log in', 'login'], ['Start free', 'signup'], '-', ['All preview screens', 'screens']],
    share: () => [['Send on WhatsApp', 'toast:This is a preview, so nothing is sent.'], ['Copy link', 'copylink'], ['Send by email', 'toast:This is a preview, so nothing is sent.']],
    ticketshare: () => [['See what the passenger sees', 'ticket-shared'], ['Send on WhatsApp', 'toast:This is a preview, so nothing is sent.'], ['Copy link', 'copylink'], ['Save PDF', 'toast:This is a preview, so no file is saved.']],
    addclient: () => [['Read a ticket and add the client', 'ticket-read'], ['Type the details', 'soon'], ['Import Excel', 'soon']],
    options: () => [['Include fare', 'soon'], ['Add many tickets', 'tickets-add'], ['Read files with a password', 'ticket-password']],
    changes: () => [['Baggage changed by Nadia Rahman', 'soon'], ['Read from ticket-rahim.pdf', 'file']]
  };

  function copyFrom(el) {
    let row = el.parentElement, text = '';
    for (let i = 0; i < 3 && row && !text; i++, row = row.parentElement) { const c = row.cloneNode(true); $$('button,svg', c).forEach((x) => x.remove()); const parts = [...c.querySelectorAll('*')].filter((x) => !x.children.length && x.textContent.trim()); text = parts.length ? parts[parts.length - 1].textContent.trim() : c.textContent.trim(); }
    write(text, 'Copied');
  }
  function write(text, say) {
    const ok = () => toast(say);
    const old = () => { const t = make('<textarea style="position:fixed;opacity:0"></textarea>'); t.value = text; body.append(t); t.select(); try { document.execCommand('copy'); } catch (e) {} t.remove(); ok(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, old); else old();
  }
  function pickDate(el) {
    const i = make('<input type="date" value="2027-02-14" tabindex="-1" aria-hidden="true" style="position:absolute;opacity:0;width:1px;height:1px;pointer-events:none">');
    el.style.position = 'relative'; el.after(i); const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
    const d0 = new Date(getLabel(el)); if (!isNaN(d0)) i.value = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
    i.addEventListener('change', () => { const [y, m, d] = i.value.split('-'); if (y) setLabel(el, +d + ' ' + months[m - 1] + ' ' + y); i.remove(); });
    try { i.showPicker(); } catch (e) { i.focus(); }
  }
  function flip(el) {
    const on = el.getAttribute('aria-checked') !== 'true', track = el.lastElementChild;
    if (el.getAttribute('role') !== 'switch' || !track) { el.style.color = el.dataset.on ? '' : 'var(--primary)'; el.dataset.on = el.dataset.on ? '' : '1'; return; }
    el.setAttribute('aria-checked', on);
    track.style.justifyContent = on ? 'flex-end' : 'flex-start'; track.style.background = on ? 'var(--primary)' : 'var(--surface)'; track.style.borderColor = on ? 'var(--primary)' : 'var(--field-line)';
    if (track.firstElementChild) track.firstElementChild.style.background = on ? 'var(--on-primary)' : 'var(--field-line)';
  }
  function removeRow(el) {
    let row = el; while (row.parentElement && row.parentElement.id !== 'screen' && $$('button[aria-label^="Remove "]', row.parentElement).length < 2) row = row.parentElement;
    if (row.parentElement && row.parentElement.id !== 'screen') row.remove(); toast('Removed');
  }

  function run(act, el) {
    if (known(act)) { T.go(act); return; }
    const i = act.indexOf(':'), verb = i < 0 ? act : act.slice(0, i), rest = i < 0 ? '' : act.slice(i + 1);
    switch (verb) {
      case 'toast': toast(rest); break;
      case 'open': { const [name, who] = rest.split(':'); dialog(name, who, el); break; }
      case 'menu': { const m = MENUS[rest]; if (m) showMenu(el && el.isConnected ? el : body, m()); break; }
      case 'pick': pick(el, rest.split('|')); break;
      case 'countries': pick(el, COUNTRIES); break;
      case 'layer': $$('[data-layer]').forEach((l) => { l.hidden = rest === 'close' || l.dataset.layer !== rest; }); break;
      case 'close': { const l = el.closest('[data-layer]'); if (l) l.hidden = true; else closeDialog(); break; }
      case 'close!': closeDialog(); break;
      case 'back': if (history.length > 1) history.back(); else T.go(kind === 'app' ? 'home' : 'index'); break;
      case 'screens': open(atRoot ? 'all-screens.html' : '../all-screens.html'); break;
      case 'sidebar': foldSidebar(); break;
      case 'copy': copyFrom(el); break;
      case 'copylink': write('[DOMAIN]', 'Link copied'); break;
      case 'print': print(); break;
      case 'date': pickDate(el); break;
      case 'toggle': flip(el); break;
      case 'removerow': removeRow(el); break;
      case 'eye': { const f = $('input', el.parentElement); if (f) f.type = f.type === 'password' ? 'text' : 'password'; break; }
      case 'sec': { const h = $$('h2,h3').find((x) => x.textContent.trim() === getLabel(el)); if (h) h.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); break; }
      default:
        if (verb.startsWith('close!')) { closeDialog(); toast(act.slice(6)); } else toast('This part works in the finished app');
    }
  }
  T.run = run;

  document.addEventListener('click', (e) => {
    const el = e.target.closest('a,button,[role=link]'); if (menu && !menu.contains(e.target) && el !== menuFrom) closeMenu();
    if (!el) { const l = e.target.closest('.logo-light,.logo-dark,img[alt="Tiketo"]'); if (l && kind !== 'client') T.go(kind === 'app' ? 'home' : kind === 'admin' ? 'admin' : 'index'); const b = e.target.matches && e.target.matches('[data-layer]') && e.target; if (b) b.hidden = true; return; }
    if (el.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; }
    if (page === 'settings-display' && el.dataset.onClick && /^(Light|Dark|System)$/.test(getLabel(el))) { setTheme(getLabel(el).toLowerCase()); return; }
    if (page === 'passport-many' && getLabel(el) === 'Open') { const t = el.closest('tr').textContent; T.go(/Not ready/.test(t) ? 'passport-not-ready' : /Check/.test(t) ? 'passport-check' : 'passport-ready'); return; }
    if (el.dataset.go) { open(el.dataset.go); return; }
    if (el.dataset.do) { e.preventDefault(); run(el.dataset.do, el); return; }
    const h = el.getAttribute('href');
    if (h && h !== '#' && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); open(h); } else if (h === '#') e.preventDefault();
  });

  /* ---------- 3. Shell ---------- */
  const PEOPLE = { 'Jamal Hossain': ['Jamal', '৳71,900', '৳৭১,৯০০', 'জামাল'], 'Shirin Begum': ['Shirin', '৳12,650', '৳১২,৬৫০', 'শিরিন'], 'Kabir Ahmed': ['Kabir', '৳24,000', '৳২৪,০০০', 'কবির'], 'Tania Islam': ['Tania', '৳6,500', '৳৬,৫০০', 'তানিয়া'], 'Farid Uddin': ['Farid', '৳18,000', '৳১৮,০০০', 'ফরিদ'], 'Arif Khan': ['Arif', '৳14,300', '৳১৪,৩০০', 'আরিফ'], 'Hasina Sultana': ['Hasina', '৳38,200', '৳৩৮,২০০', 'হাসিনা'], 'Salma Rahim': ['Salma', '৳45,000', '৳৪৫,০০০', 'সালমা'] };
  let dlg = null, dlgFrom = null, dlgScreen = null;
  function closeDialog() { if (!dlg) return; if (dlgScreen) dlgScreen.unmount(); dlg.remove(); dlg = dlgScreen = null; root.classList.remove('locked'); if (dlgFrom && dlgFrom.isConnected) dlgFrom.focus({ preventScroll: true }); }
  function sheet(name, from, light) {
    closeMenu(); closeDialog(); dlgFrom = from || document.activeElement;
    dlg = make('<div class="sheet' + (light ? ' sheet-light' : '') + '" data-dialog="' + name + '"><div class="sheet-in"></div></div>');
    dlg.addEventListener('pointerdown', (e) => { if (e.target === dlg || e.target === dlg.firstElementChild) closeDialog(); });
    body.append(dlg); if (!light) root.classList.add('locked'); return dlg.firstElementChild;
  }
  function dialog(name, who, from) {
    if (name === 'search') return search(from);
    if (name === 'language') return language(from);
    const d = T.dialogs[name]; if (!d) return;
    const box = sheet(name, from, name === 'notifications'), t = document.createElement('template'); t.innerHTML = d.html;
    dlgScreen = new d.Screen(); dlgScreen.mount(t.content, box);
    const p = PEOPLE[who];
    if (name === 'reminder' && p && who !== 'Jamal Hossain') {
      const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const n = w.currentNode; n.data = n.data.replace('Jamal Hossain', who).replace(/Jamal/g, p[0]).replace('জামাল', p[3]).replace('৳71,900 for DAC to JED was due on 8 January 2027', p[1] + ' is due').replace('DAC থেকে JED টিকেটের ৳৭১,৯০০ বকেয়া আছে। পরিশোধের তারিখ ছিল ৮ জানুয়ারি ২০২৭।', 'আপনার ' + p[2] + ' বকেয়া আছে।').replace('Last reminder: 11 Jan 2027, read', who === 'Shirin Begum' ? 'Last reminder: 13 Jan 2027, delivered' : 'You always see the message before it is sent'); }
    }
    const f = $('button,input', box); if (f && !isPhone()) f.focus({ preventScroll: true });
  }

  const ACTIONS = [['Work out a refund', 'calc-refund'], ['Read a ticket', 'ticket-read'], ['Send a reminder', 'dues'], ['Record a payment', 'payment-record'], ['Add a due', 'due-add'], ['Change language', 'open:language']];
  const FILES = [['ticket-rahim.pdf', 'file'], ['refund-hasina.pdf', 'file'], ['passport-jamal.jpg', 'file']];
  const CLIENTS = Object.keys(PEOPLE).concat('Karim Rahim').map((n) => [n, 'client']);
  const TOOLS = [['Ticket extractor', 'ticket-read'], ['Ticket maker', 'ticket-maker'], ['Brand kit', 'brand-kit'], ['Refund calculator', 'calc-refund'], ['Reissue calculator', 'calc-reissue'], ['Net and commission', 'calc-net'], ['Gross fare', 'calc-gross'], ['Group fare', 'calc-group'], ['Custom calculator', 'calc-custom'], ['Passport checker', 'passport'], ['Visa scanner', 'visa'], ['PDF editor', 'pdf-editor'], ['Merge PDF', 'pdf-merge'], ['Signature', 'signature'], ['Metadata cleaner', 'metadata-clean'], ['Creative maker', 'creative'], ['Caption writer', 'caption'], ['Content library', 'library'], ['Reminders', 'reminders']];
  const ADMIN = () => T.pages.filter((p) => p.s === 'Admin panel').map((p) => [p.t, p.n]);
  function search(from) {
    const box = sheet('search', from);
    box.append(make('<div role="dialog" aria-label="Search" class="palette"><div class="palette-top"><input type="text" aria-label="Search" placeholder="' + (kind === 'admin' ? 'Search agencies, tools and texts' : 'Search tools, files and clients') + '" autocomplete="off"><button type="button" class="plain" data-do="close!">Close</button></div><div class="palette-list" role="listbox"></div></div>'));
    const inp = $('input', box), list = $('.palette-list', box); let at = 0, rows = [];
    const fill = () => {
      const q = inp.value.trim().toLowerCase(), groups = kind === 'admin' ? [['Admin', ADMIN()]] : [['Tools', TOOLS], ['Files', FILES], ['Clients', CLIENTS], ['Do something', ACTIONS]];
      list.replaceChildren(); rows = [];
      groups.forEach(([g, items]) => {
        const hit = items.filter((x) => !q || x[0].toLowerCase().includes(q)).slice(0, q || kind === 'admin' ? 12 : 4); if (!hit.length) return;
        const h = make('<div class="menu-title"></div>'); h.textContent = g; list.append(h);
        hit.forEach((x) => { const b = make('<button type="button" role="option"></button>'); b.textContent = x[0]; b.addEventListener('click', () => { closeDialog(); run(x[1], dlgFrom); }); list.append(b); rows.push(b); });
      });
      if (!rows.length) { const p = make('<p class="palette-none"></p>'); p.textContent = 'Nothing found. Try another word.'; list.append(p); }
      at = 0; mark();
    };
    const mark = () => rows.forEach((r, i) => { r.setAttribute('aria-selected', i === at); if (i === at) r.scrollIntoView({ block: 'nearest' }); });
    inp.addEventListener('input', fill);
    inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % (rows.length || 1); mark(); } if (e.key === 'Enter' && rows[at]) rows[at].click(); });
    fill(); inp.focus();
  }

  /* Pages that exist in more than one language */
  const TWINS = [{ en: 'index', bn: 'landing-bn', ar: 'landing-ar' }, { en: 'home', bn: 'home-bn', ar: 'home-ar', ur: 'home-ur' }, { en: 'calc-refund', bn: 'calc-refund-bn', hi: 'calc-refund-hi' }, { en: 'ticket-review', ar: 'ticket-review-ar', 'zh-Hans': 'ticket-review-zh' }];
  function language(from) {
    const box = sheet('language', from), now = root.lang || 'en';
    box.append(make('<div role="dialog" aria-label="Language" class="palette"><div class="palette-top"><input type="text" aria-label="Search languages" placeholder="Search languages" autocomplete="off"><button type="button" class="plain" data-do="close!">Close</button></div><div class="palette-list langs"></div></div>'));
    const inp = $('input', box), list = $('.palette-list', box), twin = TWINS.find((t) => Object.values(t).includes(page));
    const fill = () => {
      const q = inp.value.trim().toLowerCase(); list.replaceChildren();
      T.languages.filter((l) => !q || (l[0] + ' ' + l[1]).toLowerCase().includes(q)).forEach((l) => {
        const b = make('<button type="button"><b></b><span></span></button>'); b.firstChild.textContent = l[0]; b.firstChild.lang = l[3]; b.firstChild.style.fontFamily = "'" + l[2] + "','Figtree',sans-serif"; b.lastChild.textContent = l[1];
        if (l[3] === now) b.setAttribute('aria-current', 'true');
        b.addEventListener('click', () => {
          closeDialog(); if (l[3] === now) return;
          if (twin && twin[l[3]]) { T.go(twin[l[3]]); return; }
          const t = TWINS.find((x) => x[l[3]] && (kind === 'site' ? x.en === 'index' : x.en !== 'index'));
          if (t) T.go(t[l[3]]); else toast(l[1] + ' is ready in the finished app');
        }); list.append(b);
      });
      if (!list.children.length) { const p = make('<p class="palette-none"></p>'); p.textContent = 'No language found. Try another word.'; list.append(p); }
    };
    inp.addEventListener('input', fill); fill(); if (!isPhone()) inp.focus();
  }

  const SUN = '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>', MOON = '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>';
  function paintTheme() {
    const t = window.tiketoTheme, dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    $$('[data-do="menu:theme"]').forEach((b) => { const s = $('svg', b); if (s && !b.textContent.trim()) s.innerHTML = dark ? MOON : SUN; else if (!b.closest('.menu')) setLabel(b, t[0].toUpperCase() + t.slice(1)); });
  }
  function setTheme(t) { window.tiketoTheme = t; try { localStorage.setItem('tiketo-theme', t); } catch (e) {} paintTheme(); }
  T.setTheme = setTheme;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintTheme);

  let folded = null;
  const side = () => $$('#screen nav').find((n) => /width:(248|7\d|8\d)px/.test(n.getAttribute('style')) && n.parentElement.matches('#screen > div > div, #screen > div > div > div'));
  function foldSidebar() { const n = side(); if (!n) return; folded = !n.classList.contains('folded'); try { sessionStorage.setItem('tiketo-side', folded ? '1' : '0'); } catch (e) {} shell(); }
  /* Which tab of the bottom bar is lit */
  const TAB = /^home/.test(page) ? 0 : /^files?$/.test(page) ? 3 : /^(client|due|payment|reminder|settings|plans|checkout)/.test(page) ? 4 : 1;
  const part = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
  const word = (el) => [...el.childNodes].find((x) => x.nodeType === 3 && x.data.trim());
  function shell() {
    const small = isPhone() && !body.classList.contains('is-phone') && kind !== 'phone'; body.classList.toggle('small', small);
    if (body.classList.contains('is-phone')) return;
    $$('#screen main nav').forEach((n) => { n.dataset.sub = ''; });
    if (small) { fit(); const on = $('nav[data-sub] [aria-current]'); if (on) on.parentElement.scrollLeft = on.offsetLeft - 24; }
    const nav = side(); if (!nav) return;
    const frame = nav.parentElement; nav.classList.add('sidebar'); frame.classList.add('frame');
    if (folded === null) { try { const s = sessionStorage.getItem('tiketo-side'); if (s) folded = s === '1'; } catch (e) {} }
    if (/width:248px/.test(nav.getAttribute('style'))) nav.classList.toggle('folded', folded === null ? innerWidth < 1100 || 'folded' in nav.dataset : folded);
    $$('a', nav).forEach((a) => { if (!a.title && getLabel(a)) a.title = getLabel(a); });
    /* Screens drawn only for a computer get the phone header and the bottom bar on a small window. */
    if (!small || $('.phone-head')) return;
    const h = part(T.phoneHeader); h.classList.add('phone-head');
    const main = $('main', frame), col = main ? main.parentElement : frame; col.prepend(h);
    if (kind === 'admin') { $('span', h).textContent = 'Tiketo admin'; $('div', h).append(make('<button type="button" class="plain" data-do="menu:admin">Menu</button>')); return; }
    const f = part(T.phoneNav), tabs = $$('a,button', f); f.classList.add('phone-foot'); f.setAttribute('aria-label', 'Bottom bar');
    tabs.forEach((a, i) => { if (i !== 2) { a.style.color = i === TAB ? 'var(--primary)' : 'var(--muted)'; a.style.fontWeight = i === TAB ? 600 : 400; } });
    if (root.lang !== 'en') { /* the sidebar already holds the translated names */
      const names = $$('a', nav).map((a) => a.getAttribute('aria-label') || getLabel(a));
      [0, 1, null, 8, 11].forEach((from, i) => { const w = tabs[i] && word(tabs[i]); if (w && from !== null && names[from]) w.data = names[from]; else if (w) { w.data = ''; tabs[i].setAttribute('aria-label', 'New'); } });
    }
    col.append(f);
  }
  /* Previews drawn at a fixed width shrink to the room they have. */
  function fit() {
    $$('#screen main [style*="width:"], [data-page=creative-editor] #screen [style*="width:"]').forEach((el) => {
      const st = el.getAttribute('style'), m = /(?:^|;)width:(\d+)px/.exec(st);
      if (!m || +m[1] < 240 || el.closest('table,[data-fit]') || /max-width:100%/.test(st)) return;
      let used = 0;
      for (let p = el.parentElement; p && p.id !== 'screen'; p = p.parentElement) {
        if (/(?:^|;)width:\d+px/.test(p.getAttribute('style') || '')) return;
        const c = getComputedStyle(p); used += parseFloat(c.paddingLeft) + parseFloat(c.paddingRight) + parseFloat(c.borderLeftWidth) * 2;
      }
      if (+m[1] > innerWidth - used) { el.style.zoom = (innerWidth - used) / m[1]; el.style.flex = 'none'; el.dataset.fit = ''; }
    });
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && (kind === 'app' || kind === 'admin')) { e.preventDefault(); search(document.activeElement); }
    if (e.key === 'Enter' && e.target.matches('[role=link]')) e.target.click();
    if (e.key === 'Escape') { if (menu) closeMenu(true); else if (dlg) closeDialog(); else $$('[data-layer]').forEach((l) => { l.hidden = true; }); }
    if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const b = $$('button', menu), i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); }
    if (dlg && e.key === 'Tab') { const f = $$('button,input,select,textarea,a[href]', dlg).filter((x) => x.offsetParent); if (f.length) { const a = document.activeElement; if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } } }
    if (e.key === 'Enter' && kind === 'auth' && e.target.matches('input')) { const b = $$('#screen main button[data-go]').find((x) => /--primary\)/.test(x.style.background)); if (b) b.click(); }
  });
  /* A file dropped on the page never leaves the page. Where a file is expected, the sample is read. */
  ['dragover', 'drop'].forEach((n) => document.addEventListener(n, (e) => { e.preventDefault(); if (n === 'drop' && e.dataTransfer && e.dataTransfer.files.length) { const b = $$('#screen button').find((x) => /^Choose a? ?files?$/.test(getLabel(x))); if (b) b.click(); } }));

  /* Steps that move on by themselves, as they would in the real app */
  function autoplay() {
    if (page === 'ticket-reading') setTimeout(() => T.go('ticket-review'), 2800);
    if (page === 'signature-link') [1, 2].forEach((g, i) => setTimeout(() => { if (T.current.state.g === g - 1) T.current.setState({ g }); }, 3500 * (i + 1)));
  }
  let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(draw, 80); });
  T.start = () => { draw(); autoplay(); body.classList.add('ready'); };
})(window.Tiketo);
var TiketoScreen = window.Tiketo.Screen;
