// "Zet de app op je toestel": uitleg in eenvoudige stappen met tekeningetjes, apart voor iPhone en Android.
// Ze verschijnt vanzelf de eerste keer dat iemand de app op een gsm of tablet in de browser opent, en niet
// meer zodra de app op het beginscherm staat. Via het menu van de app kan ze altijd opnieuw open.
//
// Hetzelfde bestand in elke app (werkverdeling, ASO-werkverdeling, catering, vandaag). De instellingen staan
// op de script-tag, want de pagina's laten geen script in de html zelf toe:
//   <script defer src="/installeer.js" data-app="Werkverdeling" data-sleutel="wv-installeer"
//           data-meldingen="1" data-samsung="chrome"></script>
//   data-app        naam van de app in de titel
//   data-sleutel    naam in localStorage waar het toestel onthoudt dat de uitleg gezien is
//   data-meldingen  "1": de app stuurt meldingen (de uitleg zegt dat erbij)
//   data-samsung    "chrome": in Samsung Internet komen de meldingen van deze app niet aan; de uitleg
//                   stuurt dan naar Chrome
//   data-iphone     "nee": de app kan haar aanmelding niet doorgeven aan de app op het beginscherm van
//                   een iPhone (die deelt niets met Safari). De uitleg komt er dan niet vanzelf en zegt
//                   dat de app op een iPhone in Safari blijft
// De pagina roept window.Installeer.eersteKeer() zodra iemand aangemeld is, en window.Installeer.open()
// vanuit haar menu. Een app die het aanmelden op het toestel zelf bewaart, zet window.Installeer.code op
// een functie die een eenmalige code geeft ({code, tot}): op een iPhone start de app op het beginscherm
// zonder de aanmelding van de browser, en met die code hoeft niemand opnieuw toegang te vragen.
// De kleuren komen van de pagina: --ig-vlak, --ig-tekst, --ig-zacht, --ig-lijn, --ig-accent, --ig-op-accent.
(function () {
  'use strict';
  var tag = document.currentScript;
  var cfg = (tag && tag.dataset) || {};
  var APP = cfg.app || 'de app';
  var SLEUTEL = cfg.sleutel || 'installeer';
  var MELDINGEN = cfg.meldingen === '1';
  var SAMSUNG_NAAR_CHROME = cfg.samsung === 'chrome';
  var IPHONE_KAN = cfg.iphone !== 'nee';
  var LATER_MS = 3 * 24 * 60 * 60 * 1000;

  var ua = navigator.userAgent || '';
  var iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var android = /Android/i.test(ua);
  var samsung = /SamsungBrowser/i.test(ua);
  var firefox = /Firefox|FxiOS/i.test(ua);
  function opBeginscherm() {
    return navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  }
  function lees() { try { return localStorage.getItem(SLEUTEL) || ''; } catch (e) { return ''; } }
  function schrijf(v) { try { localStorage.setItem(SLEUTEL, v); } catch (e) {} }

  // Chrome en Edge op Android en pc bieden zelf een installatievenster aan: dat wordt hier bewaard, zodat de
  // knop "Installeer de app" het met één tik kan tonen.
  var aanbod = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); aanbod = e;
    if (venster && venster.open) teken();
  });
  window.addEventListener('appinstalled', function () { aanbod = null; schrijf('klaar'); sluit(); });

  function el(tagName, cls, text) {
    var n = document.createElement(tagName);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  // Tekeningetjes van de knoppen waar iemand naar moet zoeken. Vaste tekst uit dit bestand, nooit van buiten.
  var SVG = {
    delen: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 30V7M15 15l9-9 9 9" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 21h-4a3 3 0 0 0-3 3v15a3 3 0 0 0 3 3h24a3 3 0 0 0 3-3V24a3 3 0 0 0-3-3h-4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="8" width="32" height="32" rx="8" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M24 16v16M16 24h16" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>',
    puntjes: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="11" r="3.6" fill="currentColor"/><circle cx="24" cy="24" r="3.6" fill="currentColor"/><circle cx="24" cy="37" r="3.6" fill="currentColor"/></svg>',
    puntjesPlat: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="11" cy="24" r="3.6" fill="currentColor"/><circle cx="24" cy="24" r="3.6" fill="currentColor"/><circle cx="37" cy="24" r="3.6" fill="currentColor"/></svg>',
    streepjes: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 14h30M9 24h30M9 34h30" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>',
    gsm: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="13" y="5" width="22" height="38" rx="4" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M24 15v13M18.5 22.5 24 28l5.5-5.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 36h8" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>',
    scherm: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="8" width="38" height="26" rx="4" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M24 14v11M19 20.5l5 5 5-5M16 41h16" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    icoon: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="9" width="30" height="30" rx="8" fill="currentColor"/><path d="m17 24.5 5 5 9.5-11" fill="none" stroke="var(--ig-op-accent, #fff)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    woord: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="4" y="13" width="40" height="22" rx="11" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="m16 24.5 5 5 11-11" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function teken_(naam) { var s = el('span', 'ig-teken'); s.innerHTML = SVG[naam] || ''; return s; }

  // De stappen per toestel. Elke stap: [tekening, wat je doet, extra uitleg].
  function stappenIphone() {
    var s = [
      ['delen', 'Tik op de knop Delen', 'Het vierkantje met het pijltje omhoog. In Safari staat het onderaan. Zie je het niet? Tik dan eerst op de drie puntjes.'],
      ['plus', 'Tik op “Zet op beginscherm”', 'Veeg in de lijst omhoog als je het niet meteen ziet.'],
      ['woord', 'Tik rechtsboven op “Voeg toe”', '']
    ];
    if (typeof api.code === 'function') {
      s.push(['code', 'Tik hier op “Toon mijn code”', 'De app op je beginscherm vraagt één keer een code. Onthoud of kopieer ze.']);
      s.push(['icoon', 'Open ' + APP + ' via het nieuwe icoon op je beginscherm en typ de code', '']);
    } else s.push(['icoon', 'Open ' + APP + ' voortaan via het nieuwe icoon op je beginscherm', '']);
    return s;
  }
  function stappenAndroid() {
    if (samsung && !SAMSUNG_NAAR_CHROME) return [
      ['streepjes', 'Tik onderaan op de drie streepjes', 'Dat is het menu van Samsung Internet.'],
      ['plus', 'Tik op “Toevoegen aan” en kies “Startscherm”', 'Bij sommige toestellen heet het “Pagina toevoegen aan”.'],
      ['woord', 'Tik op “Toevoegen”', ''],
      ['icoon', 'Open ' + APP + ' voortaan via het nieuwe icoon op je startscherm', '']
    ];
    if (firefox) return [
      ['puntjes', 'Tik op de drie puntjes', 'Dat is het menu van Firefox.'],
      ['gsm', 'Tik op “Toevoegen aan startscherm”', ''],
      ['woord', 'Tik op “Toevoegen”', ''],
      ['icoon', 'Open ' + APP + ' voortaan via het nieuwe icoon op je startscherm', '']
    ];
    return [
      ['puntjes', 'Tik rechtsboven op de drie puntjes', 'Dat is het menu van Chrome.'],
      ['gsm', 'Tik op “Toevoegen aan startscherm”', 'Bij sommige toestellen heet het “App installeren”.'],
      ['woord', 'Tik op “Installeren”', ''],
      ['icoon', 'Open ' + APP + ' voortaan via het nieuwe icoon op je startscherm', '']
    ];
  }
  function stappenPc() {
    return [
      ['scherm', 'Klik rechts in de adresbalk op het schermpje met het pijltje', 'In Chrome en Edge. Zie je het niet? Open het menu met de drie puntjes en kies “Opslaan en delen” → “Pagina installeren als app”.'],
      ['woord', 'Klik op “Installeren”', ''],
      ['icoon', APP + ' opent voortaan in een eigen venster', '']
    ];
  }

  var venster = null, tab = iOS ? 'iphone' : android ? 'android' : 'pc';
  var codeStand = null; // {code, tot} | {fout} | {bezig: true}
  var api = { code: null };

  // De opmaak staat in installeer.css (een eigen bestand: niet elke app laat opmaak in de pagina zelf toe).
  function stijl() {
    if (document.getElementById('ig-stijl')) return;
    var l = el('link');
    l.id = 'ig-stijl'; l.rel = 'stylesheet'; l.href = '/installeer.css';
    document.head.appendChild(l);
  }
  stijl();

  function knop(tekst, cls, doe) {
    var b = el('button', 'ig-knop' + (cls ? ' ' + cls : ''), tekst);
    b.type = 'button';
    b.addEventListener('click', doe);
    return b;
  }
  function tijd(ms) {
    try { return new Date(ms).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }
  function vraagCode() {
    if (typeof api.code !== 'function') return;
    codeStand = { bezig: true }; teken();
    Promise.resolve().then(function () { return api.code(); }).then(function (r) {
      codeStand = r && r.code ? { code: String(r.code), tot: r.tot || r.exp || 0 } : { fout: 'Er kwam geen code. Probeer het opnieuw.' };
      teken();
    }, function (e) {
      codeStand = { fout: (e && e.message) || 'Dat lukte niet. Probeer het opnieuw.' };
      teken();
    });
  }
  function kopieer(tekst, b, terug) {
    var klaar = function () { b.textContent = 'Gekopieerd'; setTimeout(function () { b.textContent = terug; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tekst).then(klaar, function () { b.textContent = 'Kopiëren lukte niet'; });
    else b.textContent = 'Kopiëren lukte niet';
  }
  function codeBlok() {
    var box = el('div', 'ig-code');
    if (!codeStand) { box.appendChild(knop('Toon mijn code', '', vraagCode)); return box; }
    if (codeStand.bezig) { box.appendChild(el('p', 'ig-sub', 'Even geduld…')); return box; }
    if (codeStand.fout) { box.appendChild(el('p', 'ig-sub', codeStand.fout)); box.appendChild(knop('Opnieuw proberen', '', vraagCode)); return box; }
    var uit = el('output', null, codeStand.code);
    box.appendChild(uit);
    box.appendChild(el('p', 'ig-sub', 'Werkt één keer' + (codeStand.tot ? ', tot ' + tijd(codeStand.tot) : ', 15 minuten lang') + '.'));
    var k = knop('Kopieer de code', '', function () { kopieer(codeStand.code, k, 'Kopieer de code'); });
    box.appendChild(k);
    return box;
  }
  function lijst(stappen) {
    var ol = el('ol', 'ig-stappen');
    stappen.forEach(function (s, i) {
      var li = el('li', 'ig-stap');
      li.appendChild(el('span', 'ig-nr', i + 1));
      var wat = el('span', 'ig-wat');
      wat.appendChild(el('b', null, s[1]));
      if (s[2]) wat.appendChild(el('span', 'ig-sub', s[2]));
      li.appendChild(wat);
      if (s[0] === 'code') { li.appendChild(el('span')); li.appendChild(codeBlok()); }
      else li.appendChild(teken_(s[0]));
      ol.appendChild(li);
    });
    return ol;
  }
  // Samsung Internet bij een app met meldingen: eerst naar Chrome, met een link die het aanmelden meeneemt.
  function naarChrome(box) {
    box.appendChild(el('p', 'ig-let', 'Je gebruikt nu Samsung Internet. Daarin komen de meldingen van ' + APP + ' niet aan. Gebruik de app in Chrome.'));
    var stappen = [];
    if (typeof api.code === 'function') stappen.push(['code-link', 'Tik hier op “Maak een link voor Chrome” en kopieer de link', 'De link neemt je aanmelding mee.']);
    else stappen.push(['woord', 'Kopieer het adres van deze pagina', '']);
    stappen.push(['icoon', 'Open Chrome, plak de link in de adresbalk en ga ernaartoe', 'Chrome is de browser met het ronde rood-geel-groen-blauwe icoon.']);
    stappen.push(['puntjes', 'Tik in Chrome rechtsboven op de drie puntjes en kies “Toevoegen aan startscherm”', '']);
    var ol = el('ol', 'ig-stappen');
    stappen.forEach(function (s, i) {
      var li = el('li', 'ig-stap');
      li.appendChild(el('span', 'ig-nr', i + 1));
      var wat = el('span', 'ig-wat');
      wat.appendChild(el('b', null, s[1]));
      if (s[2]) wat.appendChild(el('span', 'ig-sub', s[2]));
      li.appendChild(wat);
      if (s[0] === 'code-link') {
        li.appendChild(el('span'));
        var c = el('div', 'ig-code');
        if (!codeStand) c.appendChild(knop('Maak een link voor Chrome', '', vraagCode));
        else if (codeStand.bezig) c.appendChild(el('p', 'ig-sub', 'Even geduld…'));
        else if (codeStand.fout) { c.appendChild(el('p', 'ig-sub', codeStand.fout)); c.appendChild(knop('Opnieuw proberen', '', vraagCode)); }
        else {
          var url = location.origin + '/#link=' + codeStand.code;
          var inp = el('input', 'ig-link'); inp.readOnly = true; inp.value = url; inp.setAttribute('aria-label', 'Link voor Chrome');
          inp.addEventListener('focus', function () { inp.select(); });
          var k = knop('Kopieer de link', '', function () { kopieer(url, k, 'Kopieer de link'); });
          c.appendChild(inp); c.appendChild(k);
          c.appendChild(el('p', 'ig-sub', 'Werkt één keer' + (codeStand.tot ? ', tot ' + tijd(codeStand.tot) : ', 15 minuten lang') + '.'));
        }
        li.appendChild(c);
      } else li.appendChild(teken_(s[0]));
      ol.appendChild(li);
    });
    box.appendChild(ol);
  }

  function teken() {
    if (!venster) return;
    var actief = document.activeElement && venster.contains(document.activeElement) ? document.activeElement.getAttribute('data-ig') : '';
    venster.textContent = '';
    var box = el('div', 'ig-in');
    var kop = el('div', 'ig-kop');
    var h = el('h2', null, 'Zet ' + APP + ' op je ' + (tab === 'pc' ? 'computer' : 'gsm'));
    h.id = 'ig-titel'; h.tabIndex = -1;
    var x = el('button', 'ig-x', '×');
    x.type = 'button'; x.setAttribute('aria-label', 'Sluiten');
    x.addEventListener('click', function () { later(); });
    kop.appendChild(h); kop.appendChild(x);
    box.appendChild(kop);
    box.appendChild(el('p', 'ig-sub', 'Dan open je ' + APP + ' met één tik, zoals elke andere app' + (MELDINGEN ? ', en kan je meldingen krijgen' : '') + '. Je doet dit maar één keer.'));

    var tabs = el('div', 'ig-tabs');
    tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Kies je toestel');
    [['iphone', 'iPhone'], ['android', 'Android'], ['pc', 'Computer']].forEach(function (t) {
      var b = el('button', null, t[1]);
      b.type = 'button'; b.setAttribute('aria-pressed', String(tab === t[0])); b.setAttribute('data-ig', 'tab-' + t[0]);
      b.addEventListener('click', function () { tab = t[0]; teken(); });
      tabs.appendChild(b);
    });
    box.appendChild(tabs);

    if (tab === 'iphone' && !IPHONE_KAN) {
      box.appendChild(el('p', 'ig-let', 'Op een iPhone gebruik je ' + APP + ' in Safari. Op het beginscherm zetten kan hier nog niet: de app op het beginscherm van een iPhone begint zonder je aanmelding en kan ze niet overnemen.'));
      box.appendChild(el('p', 'ig-sub', 'Tip: bewaar de pagina in Safari als favoriet of in je leeslijst, dan vind je ze snel terug.'));
    } else if (tab === 'iphone') {
      if (iOS && opBeginscherm()) box.appendChild(el('p', 'ig-let', APP + ' staat al op je beginscherm.'));
      box.appendChild(lijst(stappenIphone()));
      box.appendChild(el('p', 'ig-sub', 'Staat “Zet op beginscherm” er niet bij? Open deze pagina dan eerst in Safari.'));
    } else if (tab === 'android') {
      if (samsung && SAMSUNG_NAAR_CHROME) naarChrome(box);
      else {
        if (aanbod && android) {
          box.appendChild(knop('Installeer de app', 'ig-hoofd', function () {
            var a = aanbod; aanbod = null;
            try { a.prompt(); } catch (e) {}
            if (a.userChoice && a.userChoice.then) a.userChoice.then(function (r) { if (r && r.outcome === 'accepted') { schrijf('klaar'); sluit(); } else teken(); }, function () { teken(); });
          }));
          box.appendChild(el('p', 'ig-sub', 'Tik daarna op “Installeren”. Lukt de knop niet? Volg dan deze stappen:'));
        }
        box.appendChild(lijst(stappenAndroid()));
      }
    } else {
      if (aanbod && !android && !iOS) {
        box.appendChild(knop('Installeer de app', 'ig-hoofd', function () {
          var a = aanbod; aanbod = null;
          try { a.prompt(); } catch (e) {}
          if (a.userChoice && a.userChoice.then) a.userChoice.then(function (r) { if (r && r.outcome === 'accepted') { schrijf('klaar'); sluit(); } else teken(); }, function () { teken(); });
        }));
      }
      box.appendChild(lijst(stappenPc()));
    }

    var rij = el('div', 'ig-rij');
    var klaar = knop('Klaar', 'ig-hoofd', function () { schrijf('klaar'); sluit(); });
    klaar.setAttribute('data-ig', 'klaar');
    var straks = knop('Later', '', later);
    straks.setAttribute('data-ig', 'later');
    rij.appendChild(straks); rij.appendChild(klaar);
    box.appendChild(rij);
    venster.appendChild(box);
    if (actief) { var terug = venster.querySelector('[data-ig="' + actief + '"]'); if (terug) terug.focus(); }
  }
  function later() { if (lees() !== 'klaar') schrijf('later:' + Date.now()); sluit(); }
  function sluit() {
    codeStand = null;
    if (!venster) return;
    try { if (venster.open && venster.close) venster.close(); } catch (e) {}
    venster.remove(); venster = null;
  }
  function open() {
    stijl();
    if (venster) { teken(); return; }
    venster = el('dialog', 'ig');
    venster.setAttribute('aria-labelledby', 'ig-titel');
    // Esc of de terug-knop sluit het venster: dat telt als "Later".
    venster.addEventListener('cancel', function (e) { e.preventDefault(); later(); });
    document.body.appendChild(venster);
    teken();
    try { venster.showModal(); } catch (e) { venster.setAttribute('open', ''); }
    // De titel krijgt de focus (een schermlezer leest ze voor), niet de sluitknop.
    var titel = venster.querySelector('#ig-titel');
    if (titel) titel.focus();
  }
  // Vanzelf: alleen op een gsm of tablet, in de browser (niet vanaf het beginscherm), en zolang de uitleg
  // niet afgesloten is met Klaar. Na "Later" komt ze na 3 dagen nog eens.
  function eersteKeer() {
    if (venster || opBeginscherm() || !(iOS || android) || (iOS && !IPHONE_KAN)) return false;
    var v = lees();
    if (v === 'klaar') return false;
    if (v.indexOf('later:') === 0 && Date.now() - Number(v.slice(6)) < LATER_MS) return false;
    open();
    return true;
  }

  api.open = open;
  api.eersteKeer = eersteKeer;
  api.opBeginscherm = opBeginscherm;
  api.sluit = sluit;
  window.Installeer = api;
})();
