/* Beställningsformulär Torp Köpcentrum – logik.
   Beställningen sammanställs som text och skickas till Stampens beställningssystem (KONFIG.endpoint, JSON via POST).
   Går det inte (systemet nere, nätfel) öppnas i stället ett färdigifyllt mejl (mailto) till Stampen, som förut.
   Är KONFIG.endpoint tom används bara mejlvägen. */
'use strict';

const KONFIG = {
  kund: 'Torp Köpcentrum',
  kundkod: 'torp-kopcentrum',                          // kundens kod i beställningssystemet (Kunder → Kod)
  // Skarpt läge sedan 2026-11-11 (Fridas beslut). Testläget skickade allt reservmejl till frida@hypermedia.se utan kopia.
  till: ['annonsproduktion@stampen.com'],
  kopia: ['emanda.andersson@stampen.com', 'nellie.petersen@stampen.com', 'frida.baldvinsdottir@stampen.com'],
  // Fridas beslut 2026-11-10: kampanjkanalerna är dolda. Sätt true för att visa dem igen.
  visaKampanjkanaler: false,
  endpoint: 'https://bestallningar.k2.nu/api/bestallning',                       // Beställningssystemet (Payload på Coolify). Tom = bara e-post.
  materialUrl: 'https://bestallningar.k2.nu/api/material-lista/torp-kopcentrum', // Publicerat material från systemet. Tom = material.json.
  bestallningarUrl: 'https://bestallningar.k2.nu/api/bestallningar-lista/torp-kopcentrum', // Kundens beställningar med status (kräver hämtkoden). Tom = fliken döljs.
  filUrl: 'https://bestallningar.k2.nu/api/fil',      // Uppladdning av bilder och filer. Tom = blocket Bilder och filer döljs.
  amnesprefix: 'Beställning Torp',
  sidlank: 'torp.k2.nu'
};

/* Fälttyper som kan dyka upp under en grupp när något i gruppen är ikryssat. */
const FALT = {
  kampanjstart: { typ: 'date', etikett: 'Startdatum', hjalp: 'Om annat än startdatumet ovan' },
  kampanjslut:  { typ: 'date', etikett: 'Slutdatum' },
  uppsattning:  { typ: 'date', etikett: 'Uppsättningsdatum' },
  montering:    { typ: 'date', etikett: 'Monteringsdatum' },
  inforande:    { typ: 'date', etikett: 'Införandedatum', hjalp: 'Den dag annonsen ska vara i tidningen' },
  matt:         { typ: 'text', etikett: 'Mått', platshallare: 't.ex. 2×3 m' },
  notering:     { typ: 'text', etikett: 'Notering', bred: true, platshallare: 'Budskap, bild, annat som gäller just detta' }
};

/* Stampens aktuella displayformat (från stampen-annons/förhandsvisningen). Storlekar i den gamla
   PDF:en som saknas här märks "ej Stampen-standard" i stället för att tas bort. */
const STAMPEN_DISPLAY = {
  '980×240': 'Panorama', '980×600': 'Panorama Mega', '640×320': 'Modul', '300×250': 'Insider',
  '250×600': 'Outsider', '320×320': 'Mobil Panorama', '320×480': 'Mobil Mega'
};
function html5(prefix, storlek) {
  const namn = STAMPEN_DISPLAY[storlek];
  const id = prefix + '-' + storlek.replace('×', 'x');
  return namn
    ? { id: id, namn: namn, matt: storlek + ' px' }
    : { id: id, namn: storlek + ' px', matt: '', tagg: 'ej Stampen-standard', ejStandard: true };
}

const ALLA_GRUPPER = [
  // Inhusmaterial som Torp beställer själva kommer först. Grupper med kampanj: true hamnar i det
  // ihopfällda blocket Kampanjkanaler längst ner.
  { id: 'golvdekaler', antal: true, namn: 'Golvdekaler', falt: ['matt', 'montering', 'notering'],
    leverantor: 'Arkitektkopia, henrik.fagerberg@arkitektkopia.se', leverantorEtikett: 'Tryck beställs av er hos:', val: [
    { id: 'golvdekal', namn: 'Golvdekal', matt: 'ca 2×3 m', info: 'Ange exakt mått i fältet nedan' }
  ]},
  { id: 'affischer', antal: true, namn: 'Öppettider-affischer', falt: ['uppsattning', 'notering'],
    leverantor: 'Arkitektkopia, henrik.fagerberg@arkitektkopia.se', leverantorEtikett: 'Tryck beställs av er hos:', val: [
    { id: 'affisch-700x1000', namn: 'Affisch', matt: '700×1000 mm' },
    { id: 'affisch-eurosize', namn: 'Eurosize', matt: '1185×1750 mm', info: 'Synlig yta 1155×1710 mm, upplösning 120 dpi' }
  ]},
  { id: 'skarmar', antal: true, namn: 'Digitala skärmar', info: 'Film 5–10 s, max 12 s, gärna rörligt', falt: ['kampanjstart', 'kampanjslut', 'notering'],
    leverantor: 'Ocean Outdoor, ocean-delivery@oceanoutdoor.se', leverantorEtikett: 'Filen lämnas av er till:', val: [
    { id: 'skarm-1080x1920', namn: 'Stående skärm', matt: '1080×1920 px' }
  ]},
  { id: 'kartskarmar', antal: true, namn: 'Kartskärmar', falt: ['kampanjstart', 'kampanjslut', 'notering'],
    leverantor: 'ej angiven, skriv i noteringen vem som ska ha filen', leverantorEtikett: 'Filen lämnas av er till:', val: [
    { id: 'kartskarm-1920x1080', namn: 'Liggande skärm', matt: '1920×1080 px', info: 'Stillbild' }
  ]},
  { id: 'bussreklam', antal: true, namn: 'Bussreklam', falt: ['kampanjstart', 'kampanjslut', 'notering'],
    hjalp: 'Mallar med utfall och synlig yta finns hos annonsproduktion.',
    leverantor: 'ej angiven, skriv i noteringen vem som ska ha filen', leverantorEtikett: 'Filen lämnas av er till:', val: [
    { id: 'buss-streetliner-3050x650', namn: 'Streetliner Filler', matt: '3050×650 mm' },
    { id: 'buss-streetliner-1700x745', namn: 'Streetliner Filler', matt: '1700×745 mm' },
    { id: 'buss-hopon-1375x680', namn: 'Hop On Filler', matt: '1375×680 mm' },
    { id: 'buss-hopon-1395x495', namn: 'Hop On Filler', matt: '1395×495 mm' },
    { id: 'buss-backside-1395x495', namn: 'Backside Filler', matt: '1395×495 mm' }
  ]},
  { id: 'hemsidan', namn: 'Hemsidan', falt: ['kampanjstart', 'notering'], val: [
    { id: 'webheader-jpg', namn: 'Webheader, bild (.jpg)', matt: '1920×694 px', info: 'Centrera bild och eventuell text' },
    { id: 'webheader-mp4', namn: 'Webheader, film (.mp4)', matt: '1920×694 px', info: 'Max 50 MB. Centrera bild och eventuell text' },
    { id: 'webheader-minshopping', namn: 'Webheader i appen Minshopping (.jpg)', matt: '1600×1200 px', info: '4:3. Pixelmåttet är inte bekräftat, centrera bild och text.' },
    { id: 'kampanjplugg', namn: 'Kampanjplugg (.jpg)', matt: '1500×1000 px', info: 'Helst utan text' }
  ]},
  { id: 'sociala-medier', namn: 'Sociala medier', falt: ['kampanjstart', 'notering'],
    hjalp: 'Samma material fungerar i båda kanalerna. Ska det bara synas i den ena, skriv det i noteringen.', val: [
    { id: 'sociala-flode-11-bild', namn: 'Flöde 1:1, bild (.jpg)', matt: '1080×1080 px' },
    { id: 'sociala-flode-11-film', namn: 'Flöde 1:1, film (.mp4)', matt: '1080×1080 px', info: 'Max 12 s' },
    { id: 'sociala-flode-45-bild', namn: 'Flöde 4:5, bild (.jpg)', matt: '1080×1350 px' },
    { id: 'sociala-flode-45-film', namn: 'Flöde 4:5, film (.mp4)', matt: '1080×1350 px', info: 'Max 12 s' },
    { id: 'sociala-stillbild', namn: 'Story 9:16, bild (.jpg)', matt: '1080×1920 px' },
    { id: 'sociala-film', namn: 'Story och Reels 9:16, film (.mp4)', matt: '1080×1920 px', info: 'Max 12 s' },
    { id: 'sociala-facebookheader', namn: 'Facebookheader (.jpg)', matt: '1920×694 px', info: 'Centrera eventuell text' }
  ]},
  { id: 'ovrigt', namn: 'Övrigt', fritext: true, platshallare: 'Annat som ska tas fram, t.ex. tryck, skyltar eller annonser i andra kanaler. Skriv mått och var det ska användas.' },
  { id: 'meta', kampanj: true, namn: 'Facebook och Instagram', info: 'Film max 10 s', falt: ['kampanjstart', 'notering'],
    hjalp: 'Samma material fungerar i båda kanalerna. Ska det bara synas i den ena, skriv det i noteringen.', val: [
    { id: 'meta-flode-45-bild', namn: 'Flöde 4:5, bild', matt: '1080×1350 px' },
    { id: 'meta-flode-45-film', namn: 'Flöde 4:5, film', matt: '1080×1350 px' },
    { id: 'meta-flode-11-bild', namn: 'Flöde 1:1, bild', matt: '1080×1080 px' },
    { id: 'meta-flode-11-film', namn: 'Flöde 1:1, film', matt: '1080×1080 px' },
    { id: 'meta-stories', namn: 'Stories 9:16, bild eller film', matt: '1080×1920 px' },
    { id: 'meta-reels', namn: 'Reels 9:16, film', matt: '1080×1920 px' },
    { id: 'fb-omslag', namn: 'Omslagsbild Facebook (.jpg)', matt: '1920×694 px' }
  ]},
  { id: 'tiktok', kampanj: true, namn: 'TikTok', info: 'Film max 10 s', falt: ['kampanjstart', 'notering'], val: [
    { id: 'tiktok-film', namn: 'Film 9:16', matt: '1080×1920 px', info: 'Ljud eller text på bilden, skriv önskemål i noteringen.' }
  ]},
  { id: 'snapchat', kampanj: true, namn: 'Snapchat', info: 'Film max 10 s', falt: ['kampanjstart', 'notering'], val: [
    { id: 'snapchat-film', namn: 'Film 9:16', matt: '1080×1920 px' }
  ]},
  { id: 'youtube', kampanj: true, namn: 'YouTube', info: 'Film max 10 s', falt: ['kampanjstart', 'notering'], val: [
    { id: 'youtube-film', namn: 'Film 16:9', matt: '1920×1080 px', info: 'Loggan syns från start.' },
    { id: 'youtube-shorts', namn: 'Shorts 9:16', matt: '1080×1920 px' }
  ]},
  { id: 'html5', kampanj: true, namn: 'Displayannonser', info: 'Animerade HTML5, max 30 s', alla: 'Alla format', kompakt: true, falt: ['kampanjstart', 'notering'], val: [
    html5('se', '980×240'), html5('se', '980×600'), html5('se', '640×320'), html5('se', '300×250'), html5('se', '250×600'), html5('se', '320×320'), html5('se', '320×480')
  ]},
  { id: 'html5-norge', kampanj: true, namn: 'Displayannonser Norge', info: 'Animerade HTML5, max 30 s', alla: 'Alla storlekar', allaInklEjStandard: true, kompakt: true, falt: ['kampanjstart', 'notering'], val: [
    html5('no', '320×480'), html5('no', '320×400'), html5('no', '300×250'), html5('no', '320×320'), html5('no', '980×600'), html5('no', '580×400'), html5('no', '980×300'), html5('no', '300×600')
  ]},
  { id: 'adnami', kampanj: true, namn: 'Annonser med stor yta', info: 'Adnami, stillbild, max 200 kB', alla: 'Alla format', kompakt: true, falt: ['kampanjstart', 'kampanjslut', 'notering'], val: [
    { id: 'takeover-mobil-320x480', namn: 'Take-over mobil', matt: '320×480 px' },
    { id: 'takeover-mobil-1080x1920', namn: 'Take-over mobil', matt: '1080×1920 px' },
    { id: 'takeover-desktop', namn: 'Take-over desktop', matt: '1920×1080 px' },
    { id: 'topscroll-mobil', namn: 'Top-scroll mobil', matt: '1080×1920 px' },
    { id: 'topscroll-desktop', namn: 'Top-scroll desktop', matt: '2560×1440 px' }
  ]},
  { id: 'tidning', kampanj: true, namn: 'Tidningsannons', falt: ['inforande', 'notering'], val: [
    { id: 'tidning-modul-23', namn: 'Modul 23, åttondelssida', matt: '80×133 mm' },
    { id: 'tidning-modul-34', namn: 'Modul 34, kvartssida', matt: '122×170 mm' },
    { id: 'tidning-helsida', namn: 'Helsida', matt: '248×372 mm' }
  ]}
];
const GRUPPER = ALLA_GRUPPER.filter(g => !g.kampanj || KONFIG.visaKampanjkanaler);
// Ledtiderna ligger i ledtider.js. Saknas filen (gammal cachad index.html) fungerar formuläret utan dem.
const HAR_LEDTIDER = typeof LEDTIDER !== 'undefined';

const $ = (id) => document.getElementById(id);
const UTKAST_NYCKEL = 'torp-bestallning-utkast';

/* ---------- Bygg materialgrupperna ---------- */
function byggGrupper() {
  const inhus = $('grupper');
  // Saknas blocket (en äldre index.html ur webbläsarens cache) hamnar kampanjgrupperna i den vanliga listan
  const kampanj = $('grupper-kampanj') || inhus;
  if ($('kampanjkanaler')) $('kampanjkanaler').hidden = !GRUPPER.some(g => g.kampanj);
  for (const g of GRUPPER) {
    const rot = g.kampanj ? kampanj : inhus;
    // Varje grupp är en ihopfällbar rad: namn till vänster, antal valda till höger
    const sek = document.createElement('details');
    sek.className = 'grupp' + (g.fritext ? ' grupp-ovrigt' : '');
    sek.id = 'grupp-' + g.id;
    sek.dataset.grupp = g.id;

    const huvud = document.createElement('summary');
    huvud.className = 'grupp-huvud';
    const ledtid = HAR_LEDTIDER ? ledtidKort(g.id) : '';
    huvud.innerHTML = '<span class="grupp-namn"><h3></h3>' + (g.info ? '<small class="grupp-kort"></small>' : '') + (ledtid ? '<small class="grupp-ledtid"></small>' : '') + '</span><span class="grupp-antal" aria-live="polite"></span>';
    huvud.querySelector('h3').textContent = g.namn;
    if (g.info) huvud.querySelector('.grupp-kort').textContent = g.info;
    if (ledtid) huvud.querySelector('.grupp-ledtid').textContent = ledtid;
    sek.appendChild(huvud);
    const inne = document.createElement('div');
    inne.className = 'grupp-innehall';
    sek.appendChild(inne);
    if (g.hjalp) { const h = document.createElement('p'); h.className = 'grupp-info'; h.textContent = g.hjalp; inne.appendChild(h); }
    const tillagg = HAR_LEDTIDER && LEDTIDER[g.id] && LEDTIDER[g.id].tillagg;
    if (tillagg) { const h = document.createElement('p'); h.className = 'grupp-info grupp-tillagg'; h.textContent = ledtidKort(g.id) + '. ' + tillagg; inne.appendChild(h); }

    if (g.fritext) {
      const f = document.createElement('div');
      f.className = 'falt';
      f.innerHTML = '<label for="ovrigt-text">Beskriv vad ni vill ha</label><textarea id="ovrigt-text" rows="4"></textarea>';
      f.querySelector('textarea').placeholder = g.platshallare || '';
      inne.appendChild(f);
      rot.appendChild(sek);
      continue;
    }

    const lista = document.createElement('div');
    lista.className = 'val-lista';
    if (g.alla) {
      lista.appendChild(valRad({ id: g.id + '-alla', namn: g.alla + ' →' }, g, true));
    }
    for (const v of g.val) lista.appendChild(valRad(v, g, false));
    inne.appendChild(lista);

    const falt = document.createElement('div');
    falt.className = 'grupp-falt';
    falt.hidden = true;
    for (const fid of g.falt) {
      const def = FALT[fid];
      const w = document.createElement('div');
      w.className = 'falt' + (def.bred ? ' falt-bred' : '');
      const inputId = g.id + '-' + fid;
      const label = document.createElement('label');
      label.htmlFor = inputId;
      label.textContent = def.etikett;
      const input = document.createElement('input');
      input.type = def.typ;
      input.id = inputId;
      input.dataset.falt = fid;
      if (def.platshallare) input.placeholder = def.platshallare;
      w.appendChild(label);
      w.appendChild(input);
      if (def.hjalp) { const h = document.createElement('p'); h.className = 'hjalp'; h.textContent = def.hjalp; w.appendChild(h); }
      falt.appendChild(w);
    }
    inne.appendChild(falt);

    if (g.leverantor) {
      const l = document.createElement('p');
      l.className = 'leverantor';
      const etikett = document.createElement('b');
      etikett.textContent = g.leverantorEtikett + ' ';
      l.appendChild(etikett);
      l.appendChild(document.createTextNode(g.leverantor));
      inne.appendChild(l);
    }
    rot.appendChild(sek);
  }
}

function valRad(v, g, arAlla) {
  const label = document.createElement('label');
  label.className = 'val-rad' + (arAlla ? ' val-alla' : '');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = 'val-' + v.id;
  input.dataset.grupp = g.id;
  if (arAlla) input.dataset.alla = '1'; else input.dataset.val = v.id;
  const text = document.createElement('span');
  text.className = 'val-text';
  const namn = document.createElement('span'); namn.className = 'val-namn'; namn.textContent = v.namn; text.appendChild(namn);
  if (v.matt) { const m = document.createElement('span'); m.className = 'val-matt'; m.textContent = v.matt; text.appendChild(m); }
  if (v.tagg) { const t = document.createElement('span'); t.className = 'tagg'; t.textContent = v.tagg; text.appendChild(t); }
  if (v.info) { const i = document.createElement('span'); i.className = 'val-info'; i.textContent = v.info; text.appendChild(i); }
  const egen = HAR_LEDTIDER && LEDTIDER[g.id] && LEDTIDER[g.id].val && LEDTIDER[g.id].val[v.id];
  if (egen) { const i = document.createElement('span'); i.className = 'val-info val-ledtid'; i.textContent = 'Ledtid ' + ledtidDagarText(egen.dagar); text.appendChild(i); }
  label.appendChild(input);
  label.appendChild(text);
  if (!g.antal || arAlla) return label;
  // Antal för material som trycks eller sätts upp. Visas när raden är ikryssad.
  const rad = document.createElement('div');
  rad.className = 'val-rad-antal';
  const antal = document.createElement('div');
  antal.className = 'antal-falt';
  antal.id = 'antal-falt-' + v.id;
  antal.hidden = true;
  const al = document.createElement('label');
  al.htmlFor = 'antal-' + v.id;
  al.textContent = 'Antal';
  const ai = document.createElement('input');
  ai.type = 'number'; ai.id = 'antal-' + v.id; ai.min = '1'; ai.step = '1'; ai.max = '9999';
  ai.inputMode = 'numeric'; ai.value = '1';
  ai.setAttribute('aria-label', 'Antal ' + v.namn);
  antal.append(al, ai);
  rad.append(label, antal);
  return rad;
}

function lasAntal(v) {
  const el = $('antal-' + v.id);
  const n = el ? parseInt(el.value, 10) : NaN;
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 9999) : 1;
}

/* ---------- Läs av formuläret ---------- */
function lasFormular() {
  const d = {
    kampanjnamn: $('kampanjnamn').value.trim(),
    startdatum: $('startdatum').value,
    slutdatum: $('slutdatum').value,
    leveransdatum: $('leveransdatum').value,
    notering: $('notering').value.trim(),
    bestallare: { namn: $('bestallare-namn').value.trim(), epost: $('bestallare-epost').value.trim(), telefon: $('bestallare-telefon').value.trim() },
    grupper: [],
    filer: FILER.filter(f => f.status === 'klar' || f.status === 'laddar').map(f => ({
      id: f.id, etikett: f.etikett, beskrivning: f.beskrivning.trim(), namn: f.namn, storlek: f.storlek
    })),
    filLank: $('fil-lank').value.trim()
  };
  for (const g of GRUPPER) {
    if (g.fritext) {
      const t = $('ovrigt-text').value.trim();
      if (t) d.grupper.push({ id: g.id, namn: g.namn, fritext: t });
      continue;
    }
    const valda = g.val.filter(v => $('val-' + v.id).checked).map(v => g.antal ? { ...v, antal: lasAntal(v) } : v);
    if (!valda.length) continue;
    const falt = {};
    for (const fid of g.falt) { const val = $(g.id + '-' + fid).value.trim(); if (val) falt[fid] = val; }
    d.grupper.push({ id: g.id, namn: g.namn, info: g.info || '', leverantor: g.leverantor || '', kompakt: !!g.kompakt, val: valda, falt });
  }
  return d;
}

function antalVal(d) {
  return d.grupper.reduce((n, g) => n + (g.val ? g.val.length : 1), 0);
}

/* ---------- Ledtid ---------- */
/* Längsta ledtiden bland det som är valt. Returnerar { dagar, namn, tidigast, kort } eller null. */
function beraknaLedtid(d) {
  if (!HAR_LEDTIDER) return null;
  let langst = null;
  for (const g of d.grupper) {
    const l = LEDTIDER[g.id];
    if (!l || !l.dagar) continue;
    const kandidater = g.val
      ? g.val.map(v => (l.val && l.val[v.id]) || { namn: l.namn, dagar: l.dagar })
      : [{ namn: l.namn, dagar: l.dagar }];
    for (const k of kandidater) if (!langst || k.dagar > langst.dagar) langst = k;
  }
  if (!langst) return null;
  const tidigast = isoDatum(laggTillArbetsdagar(new Date(), langst.dagar));
  return { dagar: langst.dagar, namn: langst.namn, tidigast, kort: !!(d.leveransdatum && d.leveransdatum < tidigast) };
}
function langtDatum(iso) {
  const t = new Date(iso + 'T12:00:00').toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' });
  return t;
}

/* ---------- Sammanställning som text ---------- */
function datum(s) {
  if (!s) return '';
  return s; // ÅÅÅÅ-MM-DD från date-fältet
}
function sammanstall(d) {
  const r = [];
  r.push('BESTÄLLNING AV MATERIAL – ' + KONFIG.kund.toUpperCase());
  r.push('Gäller: ' + (d.kampanjnamn || '(ej ifyllt)'));
  if (d.startdatum || d.slutdatum) r.push('Period: ' + (datum(d.startdatum) || '?') + ' – ' + (datum(d.slutdatum) || '?'));
  r.push('LEVERERAS SENAST: ' + (datum(d.leveransdatum) || '(ej ifyllt)'));
  const lt = beraknaLedtid(d);
  if (lt) {
    r.push('LEDTID: tidigast ' + lt.tidigast + ' (' + lt.namn + ' ' + lt.dagar + ' arbetsdagar)');
    if (lt.kort) r.push('OBS: kortare än normal ledtid');
  }
  const b = [d.bestallare.namn, d.bestallare.epost, d.bestallare.telefon].filter(Boolean).join(' · ');
  r.push('Beställare: ' + (b || '(ej ifyllt)'));
  if (d.notering) r.push('Notering: ' + d.notering);

  for (const g of d.grupper) {
    r.push('');
    r.push(g.namn.toUpperCase() + (g.info ? ' (' + g.info + ')' : ''));
    if (g.fritext) { r.push(g.fritext); continue; }
    if (g.kompakt) {
      // Många storlekar på en rad, så mejlet blir kortare
      r.push('• ' + g.val.map(v => (v.matt ? v.namn + ' ' + v.matt.replace(' px', '') : v.namn.replace(' px', '')) + (v.tagg ? ' [' + v.tagg + ']' : '')).join(', '));
    } else {
      for (const v of g.val) {
        let rad = '• ' + v.namn + (v.matt ? ', ' + v.matt : '') + (v.antal ? ', ' + v.antal + ' st' : '');
        if (v.tagg) rad += ' [' + v.tagg + ']';
        r.push(rad);
      }
    }
    for (const fid of Object.keys(g.falt)) r.push('  ' + FALT[fid].etikett + ': ' + g.falt[fid]);
    if (g.leverantor) r.push('  ' + GRUPPER.find(x => x.id === g.id).leverantorEtikett + ' ' + g.leverantor);
  }

  if (d.filer.length || d.filLank) {
    r.push('');
    r.push('BILDER OCH FILER' + (d.filer.length ? ' (' + d.filer.length + ')' : ''));
    for (const f of d.filer) {
      r.push('• ' + f.namn + ' – ' + etikettNamn(f.etikett) + (f.beskrivning ? ', ' + f.beskrivning : '') + ' (' + storlekText(f.storlek) + ')');
    }
    if (d.filLank) r.push('Länk till större filer: ' + d.filLank);
  }

  const nu = new Date();
  const tid = nu.getFullYear() + '-' + String(nu.getMonth() + 1).padStart(2, '0') + '-' + String(nu.getDate()).padStart(2, '0') + ' ' + String(nu.getHours()).padStart(2, '0') + ':' + String(nu.getMinutes()).padStart(2, '0');
  r.push('');
  r.push('Skickad ' + tid + ' via beställningsformuläret (' + KONFIG.sidlank + ')');
  return r.join('\n');
}

function amne(d) {
  return KONFIG.amnesprefix + ': ' + (d.kampanjnamn || 'material') + (d.leveransdatum ? ' – leverans ' + d.leveransdatum : '');
}

function mailtoLank(d, text) {
  const q = [];
  if (KONFIG.kopia.length) q.push('cc=' + encodeURIComponent(KONFIG.kopia.join(',')));
  q.push('subject=' + encodeURIComponent(amne(d)));
  q.push('body=' + encodeURIComponent(text).replace(/%0A/g, '%0D%0A'));
  return 'mailto:' + KONFIG.till.join(',') + '?' + q.join('&');
}

/* ---------- Validering ---------- */
function visaFel(id, visa) {
  const fel = $('fel-' + id);
  if (fel) fel.hidden = !visa;
  const falt = $(id) && $(id).closest('.falt');
  if (falt) falt.classList.toggle('ogiltig', visa);
}
function validera(d) {
  let ok = true;
  const epostOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.bestallare.epost);
  const kontroller = [
    ['kampanjnamn', !!d.kampanjnamn],
    ['leveransdatum', !!d.leveransdatum],
    ['bestallare-namn', !!d.bestallare.namn],
    ['bestallare-epost', epostOk],
    ['slutdatum', !(d.startdatum && d.slutdatum && d.slutdatum < d.startdatum)]
  ];
  let forsta = null;
  for (const [id, giltig] of kontroller) {
    visaFel(id, !giltig);
    if (!giltig) { ok = false; forsta = forsta || id; }
  }
  // Filer som inte gick att ladda upp och en länk som inte är en länk
  const felFiler = FILER.filter(f => f.status === 'fel');
  $('fel-filer').textContent = felFiler.length
    ? (felFiler.length === 1
      ? 'Filen ' + felFiler[0].namn + ' kom inte med. Försök igen eller ta bort den innan du skickar.'
      : felFiler.length + ' filer kom inte med. Försök igen eller ta bort dem innan du skickar.')
    : '';
  $('fel-filer').hidden = !felFiler.length;
  if (felFiler.length) { ok = false; forsta = forsta || 'block-filer'; }
  const lankOk = !d.filLank || /^https?:\/\/\S+\.\S+/i.test(d.filLank);
  visaFel('fil-lank', !lankOk);
  if (!lankOk) { ok = false; forsta = forsta || 'fil-lank'; }

  const harMaterial = d.grupper.length > 0;
  $('fel-material').hidden = harMaterial;
  if (!harMaterial) { ok = false; forsta = forsta || 'grupper'; $('grupp-' + GRUPPER[0].id).open = true; }
  if (!ok && forsta) {
    const el = $(forsta);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (el.focus) el.focus({ preventScroll: true }); }
  }
  return ok;
}

/* ---------- Uppdatera vyn vid varje ändring ---------- */
function uppdatera() {
  // Gruppfält visas bara när något i gruppen är ikryssat; "Alla" speglar gruppens kryssrutor.
  for (const g of GRUPPER) {
    const sek = $('grupp-' + g.id);
    const antal = sek.querySelector('.grupp-antal');
    if (g.fritext) {
      const t = $('ovrigt-text').value.trim();
      sek.classList.toggle('vald', !!t);
      antal.textContent = t ? 'Ifyllt' : '';
      if (t) sek.open = true; // stängs aldrig automatiskt
      continue;
    }
    const valda = g.val.filter(v => $('val-' + v.id).checked);
    if (g.antal) {
      for (const v of g.val) {
        const ruta = $('antal-falt-' + v.id), falt = $('antal-' + v.id);
        if (!ruta) continue;
        ruta.hidden = !$('val-' + v.id).checked;
        if (!ruta.hidden && falt.value === '') falt.value = '1';
      }
    }
    sek.classList.toggle('vald', valda.length > 0);
    antal.textContent = valda.length === 0 ? '' : valda.length + (valda.length === 1 ? ' vald' : ' valda');
    if (valda.length) sek.open = true; // stängs aldrig automatiskt
    sek.querySelector('.grupp-falt').hidden = valda.length === 0;
    if (g.alla) {
      const relevanta = g.allaInklEjStandard ? g.val : g.val.filter(v => !v.ejStandard);
      $('val-' + g.id + '-alla').checked = relevanta.every(v => $('val-' + v.id).checked);
    }
  }
  // Är något ikryssat bland kampanjkanalerna ska blocket stå öppet (stängs aldrig automatiskt)
  if (GRUPPER.some(g => g.kampanj && g.val.some(v => $('val-' + v.id).checked))) { const kk = $('kampanjkanaler'); if (kk) kk.open = true; }
  const d = lasFormular();
  const n = antalVal(d);
  $('sammanstallning-forhandsvisning').textContent = n ? sammanstall(d) : '';
  const nf = d.filer.length;
  $('snabbrad-text').textContent = (n === 0 ? 'Inget valt ännu' : n === 1 ? '1 sak vald' : n + ' saker valda')
    + (nf ? ' · ' + nf + (nf === 1 ? ' fil' : ' filer') : '');
  // Varning om leveransdatum efter kampanjstart
  $('varning-leveransdatum').hidden = !(d.startdatum && d.leveransdatum && d.leveransdatum > d.startdatum);
  // Tidigast möjliga leverans utifrån det som är valt. Varnar, men stoppar inte beställningen.
  if ($('ledtid-tidigast')) {
    const lt = beraknaLedtid(d);
    $('ledtid-tidigast').hidden = !lt;
    $('varning-ledtid').hidden = !(lt && lt.kort);
    if (lt) {
      $('ledtid-tidigast-datum').textContent = langtDatum(lt.tidigast);
      $('varning-ledtid').textContent = 'Kort om tid: ' + lt.namn + ' tar normalt ' + lt.dagar + ' arbetsdagar. Skicka ändå, så hör vi av oss om det inte går.';
    }
  }
  sparaUtkast();
}

/* ---------- Utkast i webbläsaren ---------- */
function allaFalt() {
  return Array.from(document.querySelectorAll('#formular input, #formular textarea'))
    .filter(el => el.id && !el.dataset.alla && el.type !== 'file' && !el.closest('#fil-lista'));
}
function sparaUtkast() {
  try {
    const o = {};
    for (const el of allaFalt()) o[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    localStorage.setItem(UTKAST_NYCKEL, JSON.stringify(o));
  } catch (e) { /* utan lagring fungerar formuläret ändå */ }
}
function lasUtkast() {
  try {
    const o = JSON.parse(localStorage.getItem(UTKAST_NYCKEL) || 'null');
    if (!o) return;
    for (const el of allaFalt()) {
      if (!(el.id in o)) continue;
      if (el.type === 'checkbox') el.checked = !!o[el.id]; else el.value = o[el.id];
    }
  } catch (e) { /* ignorera trasigt utkast */ }
}
function rensa(behallBestallare) {
  const b = behallBestallare ? { namn: $('bestallare-namn').value, epost: $('bestallare-epost').value, telefon: $('bestallare-telefon').value } : null;
  for (const el of allaFalt()) { if (el.type === 'checkbox') el.checked = false; else el.value = ''; }
  if (b) { $('bestallare-namn').value = b.namn; $('bestallare-epost').value = b.epost; $('bestallare-telefon').value = b.telefon; }
  for (const f of FILER.slice()) taBortFil(f, true);
  $('fel-filer').hidden = true;
  for (const id of ['kampanjnamn', 'leveransdatum', 'bestallare-namn', 'bestallare-epost', 'slutdatum', 'fil-lank']) visaFel(id, false);
  $('fel-material').hidden = true;
  uppdatera();
}

/* ---------- Kopiera ---------- */
async function kopiera(text, besked) {
  try {
    await navigator.clipboard.writeText(text);
    if (besked) { besked.hidden = false; setTimeout(() => { besked.hidden = true; }, 2500); }
    return true;
  } catch (e) {
    // Reservväg: markera texten så att användaren kan kopiera själv
    const pre = $('sammanstallning-klar').hidden ? $('sammanstallning-forhandsvisning') : $('sammanstallning-klar');
    const sel = window.getSelection(); const range = document.createRange();
    range.selectNodeContents(pre); sel.removeAllRanges(); sel.addRange(range);
    return false;
  }
}

/* ---------- Skicka ---------- */
/* Skickar beställningen till beställningssystemet. Returnerar { ok, id } eller { ok: false, fel }. */
async function skickaTillSystem(d, text) {
  const styr = new AbortController();
  const klocka = setTimeout(() => styr.abort(), 15000);
  try {
    const svar = await fetch(KONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...d, kund: KONFIG.kundkod, text, amne: amne(d) }),
      signal: styr.signal
    });
    let json = null;
    try { json = await svar.json(); } catch (e) { /* inget JSON-svar */ }
    if (svar.ok && json && json.ok) return { ok: true, id: json.id };
    return { ok: false, fel: (json && json.fel) || ('Systemet svarade ' + svar.status) };
  } catch (err) {
    return { ok: false, fel: err && err.name === 'AbortError' ? 'Systemet svarade inte i tid' : 'Kunde inte nå systemet' };
  } finally {
    clearTimeout(klocka);
  }
}

function visaBekraftelse(mottagen) {
  $('bekraftelse-mottagen').hidden = !mottagen;
  $('bekraftelse-mejl').hidden = mottagen;
  $('oppna-mejl-igen').hidden = mottagen;
  $('oppna-som-mejl').hidden = !mottagen;
  $('formular').hidden = true;
  $('snabbrad').hidden = true;
  $('bekraftelse').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function skicka(e) {
  e.preventDefault();
  if (!validera(lasFormular())) return;
  const knapp = $('skicka');
  knapp.disabled = true;

  // Filer som fortfarande laddas upp: vänta in dem innan beställningen skickas
  const pagaende = FILER.filter(f => f.status === 'laddar' && f.lofte);
  if (pagaende.length) {
    knapp.textContent = 'Laddar upp filer …';
    await Promise.all(pagaende.map(f => f.lofte));
    if (!validera(lasFormular())) { knapp.disabled = false; knapp.textContent = 'Skicka beställningen'; return; }
  }
  knapp.textContent = 'Skickar …';

  const d = lasFormular();
  const text = sammanstall(d);
  const lank = mailtoLank(d, text);

  $('sammanstallning-klar').textContent = text;
  $('oppna-mejl-igen').href = lank;
  $('oppna-som-mejl').href = lank;

  let mottagen = false;
  if (KONFIG.endpoint) {
    const r = await skickaTillSystem(d, text);
    mottagen = r.ok;
    if (r.ok) {
      $('bekraftelse-nummer').textContent = r.id ? 'Beställningsnummer ' + r.id + '.' : '';
    } else {
      $('mejl-orsak').textContent = 'Beställningssystemet gick inte att nå just nu (' + r.fel + '), så beställningen skickas som mejl i stället.';
      $('mejl-orsak').hidden = false;
    }
  }
  knapp.disabled = false;
  knapp.textContent = 'Skicka beställningen';

  $('mejl-filer').hidden = mottagen || !d.filer.length;
  $('mejl-filer').textContent = 'Bifoga också filerna i mejlet: ' + d.filer.map(f => f.namn).join(', ') + '.';
  visaBekraftelse(mottagen);
  if (!mottagen) {
    // Reservvägen: färdigifyllt mejl, texten även i urklipp
    await kopiera(text, null);
    window.location.href = lank;
  }
  try { localStorage.removeItem(UTKAST_NYCKEL); } catch (err) { /* ok */ }
}

/* ---------- Bilder och filer ---------- */
/* Varje fil laddas upp till KONFIG.filUrl så fort den väljs (en fil per anrop, med förlopp).
   Beställningen skickar sedan bara fil-id, etikett och beskrivning. */
const FIL_ETIKETTER = [['butikslogga', 'Butikslogga'], ['produktbild', 'Produktbild'], ['miljobild', 'Miljöbild'], ['annat', 'Annat']];
const FIL_ANDELSER = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'heic', 'heif', 'tif', 'tiff', 'pdf', 'zip', 'ai', 'eps', 'psd'];
const BILD_ANDELSER = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'];
const FIL_MAX_BYTE = 50 * 1024 * 1024;
const FIL_MAX_ANTAL = 30;
const FILER = [];
let filRaknare = 0;

function andelse(namn) { const m = /\.([a-z0-9]+)$/i.exec(namn || ''); return m ? m[1].toLowerCase() : ''; }
function storlekText(b) {
  if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' kB';
  return (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
}
function etikettNamn(k) { const e = FIL_ETIKETTER.find(x => x[0] === k); return e ? e[1] : 'Annat'; }
function gissaEtikett(namn, a) {
  const n = namn.toLowerCase();
  if (/logo|logga|logotyp/.test(n)) return 'butikslogga';
  if (/milj|interi|exteri|butiken|entre|galleria/.test(n)) return 'miljobild';
  return BILD_ANDELSER.includes(a) || a === 'heic' || a === 'heif' ? 'produktbild' : 'annat';
}

function laggTillFiler(lista) {
  $('fel-filer').hidden = true;
  for (const fil of Array.from(lista)) {
    if (FILER.length >= FIL_MAX_ANTAL) {
      $('fel-filer').textContent = 'Max ' + FIL_MAX_ANTAL + ' filer per beställning. Skicka resten via en länk i fältet nedan.';
      $('fel-filer').hidden = false;
      break;
    }
    const a = andelse(fil.name);
    const f = {
      lokalId: 'fil-' + (++filRaknare), fil, namn: fil.name, storlek: fil.size, andelse: a,
      etikett: gissaEtikett(fil.name, a), beskrivning: '', status: 'vantar', progress: 0,
      id: null, fel: '', kanForsoka: true, xhr: null, lofte: null, forhandsUrl: null, el: null
    };
    if (!FIL_ANDELSER.includes(a)) {
      f.status = 'fel'; f.kanForsoka = false;
      f.fel = 'Filtypen ' + (a ? '.' + a : 'saknas') + ' går inte att ladda upp. Använd bild, PDF, zip, AI, EPS eller PSD.';
    } else if (fil.size > FIL_MAX_BYTE) {
      f.status = 'fel'; f.kanForsoka = false;
      f.fel = 'Filen är större än 50 MB. Skicka den via en länk i fältet nedan.';
    } else if (fil.size === 0) {
      f.status = 'fel'; f.kanForsoka = false;
      f.fel = 'Filen är tom.';
    } else if (BILD_ANDELSER.includes(a)) {
      try { f.forhandsUrl = URL.createObjectURL(fil); } catch (e) { /* utan förhandsvisning */ }
    }
    FILER.push(f);
    byggFilRad(f);
    if (f.status !== 'fel') laddaUpp(f);
  }
  uppdatera();
}

function byggFilRad(f) {
  const li = document.createElement('li');
  li.className = 'fil-rad';
  li.id = f.lokalId;

  const tumme = document.createElement('div');
  tumme.className = 'fil-tumme';
  if (f.forhandsUrl) {
    const img = document.createElement('img'); img.src = f.forhandsUrl; img.alt = '';
    img.onerror = () => { tumme.textContent = f.andelse || 'fil'; };
    tumme.appendChild(img);
  } else {
    tumme.textContent = f.andelse || 'fil';
  }

  const info = document.createElement('div'); info.className = 'fil-info';
  const namn = document.createElement('div'); namn.className = 'fil-namn';
  const b = document.createElement('b'); b.textContent = f.namn;
  const st = document.createElement('span'); st.textContent = storlekText(f.storlek);
  namn.append(b, st);
  const matare = document.createElement('div'); matare.className = 'fil-matare';
  const stapel = document.createElement('i'); matare.appendChild(stapel);
  const status = document.createElement('p'); status.className = 'fil-status';

  const val = document.createElement('div'); val.className = 'fil-val';
  const sel = document.createElement('select');
  sel.id = f.lokalId + '-etikett';
  sel.setAttribute('aria-label', 'Vad är ' + f.namn + '?');
  for (const [k, t] of FIL_ETIKETTER) { const o = document.createElement('option'); o.value = k; o.textContent = t; sel.appendChild(o); }
  sel.value = f.etikett;
  sel.addEventListener('change', () => { f.etikett = sel.value; });
  const besk = document.createElement('input');
  besk.type = 'text'; besk.id = f.lokalId + '-beskrivning'; besk.maxLength = 300;
  besk.placeholder = 'Vilken butik eller vara?';
  besk.setAttribute('aria-label', 'Beskrivning av ' + f.namn);
  besk.addEventListener('input', () => { f.beskrivning = besk.value; });
  val.append(sel, besk);
  info.append(namn, matare, status, val);

  const knappar = document.createElement('div'); knappar.className = 'fil-knappar';
  const igen = document.createElement('button'); igen.type = 'button'; igen.className = 'lank'; igen.textContent = 'Försök igen';
  igen.addEventListener('click', () => { laddaUpp(f); uppdatera(); });
  const bort = document.createElement('button'); bort.type = 'button'; bort.className = 'lank'; bort.textContent = 'Ta bort';
  bort.setAttribute('aria-label', 'Ta bort ' + f.namn);
  bort.addEventListener('click', () => taBortFil(f));
  knappar.append(igen, bort);

  li.append(tumme, info, knappar);
  $('fil-lista').appendChild(li);
  f.el = { li, stapel, matare, status, val, igen };
  ritaFil(f);
}

function ritaFil(f) {
  if (!f.el) return;
  const { li, stapel, matare, status, val, igen } = f.el;
  li.classList.toggle('fel-rad', f.status === 'fel');
  matare.hidden = f.status !== 'laddar';
  stapel.style.width = Math.round(f.progress * 100) + '%';
  val.hidden = f.status === 'fel' && !f.kanForsoka;
  igen.hidden = !(f.status === 'fel' && f.kanForsoka);
  status.className = 'fil-status' + (f.status === 'klar' ? ' ok' : f.status === 'fel' ? ' fel' : '');
  status.textContent = f.status === 'klar' ? 'Uppladdad'
    : f.status === 'fel' ? f.fel
    : f.status === 'laddar' ? 'Laddar upp … ' + Math.round(f.progress * 100) + ' %'
    : 'Väntar';
}

function laddaUpp(f) {
  if (!KONFIG.filUrl) {
    f.status = 'fel'; f.kanForsoka = false;
    f.fel = 'Uppladdning är inte påslagen. Bifoga filen i mejlet eller skicka en länk.';
    ritaFil(f);
    return Promise.resolve();
  }
  f.status = 'laddar'; f.progress = 0; f.fel = ''; f.id = null;
  ritaFil(f);
  f.lofte = new Promise((klar) => {
    const xhr = new XMLHttpRequest();
    f.xhr = xhr;
    const fd = new FormData();
    fd.append('kund', KONFIG.kundkod);
    fd.append('etikett', f.etikett);
    fd.append('beskrivning', f.beskrivning.trim());
    fd.append('fil', f.fil, f.namn);
    const avsluta = () => { f.xhr = null; ritaFil(f); uppdatera(); klar(); };
    const misslyckad = (text) => { f.status = 'fel'; f.fel = text; avsluta(); };
    xhr.open('POST', KONFIG.filUrl);
    xhr.timeout = 10 * 60 * 1000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) { f.progress = e.loaded / e.total; ritaFil(f); } };
    xhr.onload = () => {
      let j = null;
      try { j = JSON.parse(xhr.responseText); } catch (e) { /* inget JSON-svar */ }
      if (xhr.status >= 200 && xhr.status < 300 && j && j.ok && j.id) {
        f.status = 'klar'; f.id = String(j.id); f.progress = 1; avsluta();
      } else if (xhr.status === 413) {
        f.kanForsoka = false; misslyckad('Filen är för stor för systemet. Skicka den via en länk i fältet nedan.');
      } else if (xhr.status === 415) {
        f.kanForsoka = false; misslyckad((j && j.fel) || 'Filtypen tas inte emot. Använd bild, PDF, zip, AI, EPS eller PSD.');
      } else {
        misslyckad((j && j.fel) || 'Uppladdningen misslyckades (fel ' + xhr.status + ').');
      }
    };
    xhr.onerror = () => misslyckad('Kunde inte nå Stampens system. Försök igen, eller skicka filen via en länk.');
    xhr.ontimeout = () => misslyckad('Uppladdningen tog för lång tid. Försök igen, eller skicka filen via en länk.');
    xhr.onabort = () => { f.xhr = null; klar(); };
    xhr.send(fd);
  });
  return f.lofte;
}

function taBortFil(f, tyst) {
  if (f.xhr) { try { f.xhr.abort(); } catch (e) { /* ok */ } }
  if (f.forhandsUrl) { try { URL.revokeObjectURL(f.forhandsUrl); } catch (e) { /* ok */ } }
  if (f.el) f.el.li.remove();
  const i = FILER.indexOf(f);
  if (i >= 0) FILER.splice(i, 1);
  if (!tyst) {
    if (!FILER.some(x => x.status === 'fel')) $('fel-filer').hidden = true;
    uppdatera();
  }
}

function startaFiler() {
  // Utan uppladdningsadress visas inte blocket alls
  $('block-filer').hidden = !KONFIG.filUrl;
  if (!KONFIG.filUrl) return;
  const input = $('fil-input');
  const yta = $('fil-yta');
  input.addEventListener('change', () => { if (input.files && input.files.length) laggTillFiler(input.files); input.value = ''; });
  let djup = 0;
  yta.addEventListener('dragenter', (e) => { e.preventDefault(); djup++; yta.classList.add('drar'); });
  yta.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  yta.addEventListener('dragleave', () => { djup = Math.max(0, djup - 1); if (!djup) yta.classList.remove('drar'); });
  yta.addEventListener('drop', (e) => {
    e.preventDefault(); djup = 0; yta.classList.remove('drar');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) laggTillFiler(e.dataTransfer.files);
  });
  // En fil som släpps bredvid ytan ska inte öppnas i webbläsaren och lämna formuläret
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  // Varna om sidan lämnas mitt i en uppladdning
  window.addEventListener('beforeunload', (e) => { if (FILER.some(f => f.status === 'laddar')) { e.preventDefault(); e.returnValue = ''; } });
}

/* ---------- Hämta material ---------- */
/* Materialet kräver en hämtkod. Koden skickas med POST och sparas bara på den här enheten.
   Fillänkarna från systemet gäller en timme, så listan hämtas om medan fliken står öppen. */
const HAMTKOD_NYCKEL = 'torp-hamtkod';
const MATERIAL_UPPDATERA_MS = 50 * 60 * 1000;
let materialKlocka = null;

function lasHamtkod() { try { return localStorage.getItem(HAMTKOD_NYCKEL) || ''; } catch (e) { return ''; } }
function sparaHamtkod(kod) { try { localStorage.setItem(HAMTKOD_NYCKEL, kod); } catch (e) { /* frågar igen nästa gång */ } }
function glomHamtkod() { try { localStorage.removeItem(HAMTKOD_NYCKEL); } catch (e) { /* ok */ } }

function visaHamtkodFormular(fel) {
  clearTimeout(materialKlocka);
  $('hamtkod-formular').hidden = false;
  $('glom-kod').hidden = true;
  $('material-lista').textContent = '';
  $('fel-hamtkod').textContent = fel || '';
  $('fel-hamtkod').hidden = !fel;
}

function visaMaterialFel(text) {
  const rot = $('material-lista');
  rot.textContent = '';
  const t = document.createElement('div');
  t.className = 'tomt';
  const p = document.createElement('p'); p.textContent = text;
  t.appendChild(p);
  rot.appendChild(t);
}

async function visaMaterial() {
  clearTimeout(materialKlocka);
  if (!KONFIG.materialUrl) {
    // Utan beställningssystem läses den öppna listan i material.json
    let data = null;
    try {
      const svar = await fetch('material.json', { cache: 'no-store' });
      if (svar.ok) data = await svar.json();
    } catch (e) { /* visas som tomt */ }
    ritaMaterial(data);
    return;
  }
  const kod = lasHamtkod();
  if (!kod) { visaHamtkodFormular(''); return; }
  await hamtaMaterial(kod);
}

async function hamtaMaterial(kod) {
  const knapp = $('hamtkod-knapp');
  knapp.disabled = true;
  let svar = null, j = null;
  try {
    svar = await fetch(KONFIG.materialUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kod }),
      cache: 'no-store'
    });
    try { j = await svar.json(); } catch (e) { /* inget JSON-svar */ }
  } catch (e) { /* hanteras nedan */ }
  knapp.disabled = false;

  if (!svar) {
    $('hamtkod-formular').hidden = true;
    visaMaterialFel('Det gick inte att nå Stampens system. Försök igen om en stund.');
    return;
  }
  if (svar.status === 401) {
    glomHamtkod();
    visaHamtkodFormular((j && j.fel) || 'Koden stämmer inte. Kontrollera den och försök igen.');
    return;
  }
  if (svar.status === 429) {
    visaHamtkodFormular((j && j.fel) || 'För många försök. Vänta en stund och försök igen.');
    return;
  }
  if (!svar.ok) {
    $('hamtkod-formular').hidden = true;
    visaMaterialFel('Det gick inte att hämta materialet just nu. Försök igen om en stund.');
    return;
  }
  sparaHamtkod(kod);
  $('hamtkod-formular').hidden = true;
  $('hamtkod').value = '';
  $('fel-hamtkod').hidden = true;
  $('glom-kod').hidden = false;
  ritaMaterial(j);
  materialKlocka = setTimeout(() => { if (!$('vy-material').hidden) visaMaterial(); }, MATERIAL_UPPDATERA_MS);
}

function ritaMaterial(data) {
  const rot = $('material-lista');
  rot.textContent = '';
  const kampanjer = (data && data.kampanjer) || [];
  if (!kampanjer.length) {
    const t = document.createElement('div');
    t.className = 'tomt';
    t.innerHTML = '<h3>Inget material upplagt ännu</h3><p>När Stampen lägger upp färdigt material dyker det upp här, sorterat per beställning.</p>';
    rot.appendChild(t);
    return;
  }
  for (const k of kampanjer) {
    const sek = document.createElement('section');
    sek.className = 'material-kampanj';
    const h = document.createElement('h3'); h.textContent = k.namn; sek.appendChild(h);
    if (k.beskrivning) { const p = document.createElement('p'); p.textContent = k.beskrivning; sek.appendChild(p); }
    const ul = document.createElement('ul'); ul.className = 'material-filer';
    for (const f of (k.filer || [])) {
      const li = document.createElement('li');
      const a = document.createElement('a'); a.href = f.fil; a.textContent = f.namn; a.download = ''; a.target = '_blank'; a.rel = 'noopener'; li.appendChild(a);
      const s = document.createElement('span'); s.textContent = [f.format, f.storlek, f.datum, f.beskrivning].filter(Boolean).join(' · '); li.appendChild(s);
      ul.appendChild(li);
    }
    sek.appendChild(ul);
    rot.appendChild(sek);
  }
  if (data.uppdaterad) { const p = document.createElement('p'); p.className = 'dampad'; p.textContent = 'Senast uppdaterad ' + data.uppdaterad; rot.appendChild(p); }
}

/* ---------- Mina beställningar ---------- */
/* Samma hämtkod som materialet (sparas bara på den här enheten). Visar varje beställning med
   status i klartext: Mottagen, Pågår, Klar. Skriven för att vara tydlig även för den som sällan är här. */
const MANADER = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
function lattDatum(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const ar = y !== new Date().getFullYear() ? ' ' + y : '';
  return d + ' ' + MANADER[m - 1] + ar;
}

function visaBkodFormular(fel) {
  $('bkod-formular').hidden = false;
  $('bestallningar-lista').textContent = '';
  $('fel-bkod').textContent = fel || '';
  $('fel-bkod').hidden = !fel;
}

function visaBestallningarFel(text) {
  const rot = $('bestallningar-lista');
  rot.textContent = '';
  const t = document.createElement('div'); t.className = 'tomt';
  const p = document.createElement('p'); p.textContent = text; t.appendChild(p);
  rot.appendChild(t);
}

async function visaBestallningar() {
  const kod = lasHamtkod();
  if (!kod) { visaBkodFormular(''); return; }
  await hamtaBestallningar(kod);
}

async function hamtaBestallningar(kod) {
  const knapp = $('bkod-knapp');
  knapp.disabled = true;
  let svar = null, j = null;
  try {
    svar = await fetch(KONFIG.bestallningarUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kod }),
      cache: 'no-store'
    });
    try { j = await svar.json(); } catch (e) { /* inget JSON-svar */ }
  } catch (e) { /* hanteras nedan */ }
  knapp.disabled = false;
  if (!svar) { $('bkod-formular').hidden = true; visaBestallningarFel('Det gick inte att nå Stampens system. Försök igen om en stund.'); return; }
  if (svar.status === 401) { glomHamtkod(); visaBkodFormular((j && j.fel) || 'Koden stämmer inte. Kontrollera den och försök igen.'); return; }
  if (svar.status === 429) { visaBkodFormular((j && j.fel) || 'För många försök. Vänta en stund och försök igen.'); return; }
  if (!svar.ok) { $('bkod-formular').hidden = true; visaBestallningarFel('Det gick inte att hämta beställningarna just nu. Försök igen om en stund.'); return; }
  sparaHamtkod(kod);
  $('bkod-formular').hidden = true;
  $('bkod').value = '';
  $('fel-bkod').hidden = true;
  ritaBestallningar(j);
}

function ritaBestallningar(data) {
  const rot = $('bestallningar-lista');
  rot.textContent = '';
  const lista = (data && data.bestallningar) || [];
  if (!lista.length) {
    const t = document.createElement('div'); t.className = 'tomt';
    t.innerHTML = '<h3>Inga beställningar ännu</h3><p>När ni har skickat en beställning syns den här, med status.</p>';
    rot.appendChild(t);
    return;
  }
  const el = (tagg, klass, text) => { const e = document.createElement(tagg); if (klass) e.className = klass; if (text != null) e.textContent = text; return e; };
  for (const b of lista) {
    const kort = el('article', 'bestallning bestallning-' + b.status);
    const topp = el('div', 'bestallning-topp');
    topp.appendChild(el('span', 'status status-' + b.status, b.statusEtikett));
    topp.appendChild(el('span', 'bestallning-forklaring', b.statusForklaring));
    kort.appendChild(topp);
    kort.appendChild(el('h3', null, b.galler || 'Beställning'));
    const fakta = el('dl', 'bestallning-fakta');
    const rad = (etikett, varde) => { if (!varde) return; fakta.appendChild(el('dt', null, etikett)); fakta.appendChild(el('dd', null, varde)); };
    rad('Beställd', lattDatum(b.skickad) + (b.bestallare ? ' av ' + b.bestallare : ''));
    rad('Ska vara klart', lattDatum(b.leverans));
    if (b.start || b.slut) rad('Period', [lattDatum(b.start), lattDatum(b.slut)].filter(Boolean).join(' – '));
    rad('Nummer', String(b.nummer));
    kort.appendChild(fakta);
    if (b.material && b.material.length) {
      const det = el('details', 'bestallning-material');
      const antal = b.material.reduce((n, g) => n + (g.rader.length || 1), 0);
      det.appendChild(el('summary', null, 'Visa vad som beställdes (' + antal + ')'));
      for (const g of b.material) {
        det.appendChild(el('h4', null, g.grupp));
        const ul = el('ul');
        for (const r of g.rader) ul.appendChild(el('li', null, r));
        det.appendChild(ul);
      }
      kort.appendChild(det);
    }
    if (b.status === 'levererad') {
      const p = el('p', 'bestallning-hamta');
      const a = el('a', 'knapp knapp-sekundar', 'Hämta materialet'); a.href = '#material';
      p.appendChild(a); kort.appendChild(p);
    }
    rot.appendChild(kort);
  }
}

/* ---------- Vyer (flikar) ---------- */
function visaVy() {
  const vy = location.hash === '#material' ? 'material' : (location.hash === '#bestallningar' && KONFIG.bestallningarUrl ? 'bestallningar' : 'bestall');
  $('vy-bestall').hidden = vy !== 'bestall';
  $('vy-material').hidden = vy !== 'material';
  $('vy-bestallningar').hidden = vy !== 'bestallningar';
  $('flik-bestall').classList.toggle('aktiv', vy === 'bestall');
  $('flik-material').classList.toggle('aktiv', vy === 'material');
  $('flik-bestallningar').classList.toggle('aktiv', vy === 'bestallningar');
  if (vy === 'material') visaMaterial();
  if (vy === 'bestallningar') visaBestallningar();
  if (vy !== 'bestall') window.scrollTo({ top: 0 });
  if (vy === 'bestall' && location.hash && location.hash !== '#bestall') {
    const mal = document.querySelector(location.hash);
    if (mal) mal.scrollIntoView({ behavior: 'smooth' });
  }
}

/* ---------- Start ---------- */
function start() {
  // En äldre index.html ur webbläsarens cache saknar nyare delar av sidan. Ladda då om en gång,
  // en omladdning frågar alltid servern (som svarar med Cache-Control: no-cache).
  if (!$('grupper-kampanj') || !$('block-filer') || !$('hamtkod-formular') || !$('ledtid-tidigast') || !$('vy-bestallningar')) {
    let redan = false;
    try { redan = sessionStorage.getItem('torp-omladdad') === '1'; sessionStorage.setItem('torp-omladdad', '1'); } catch (e) { redan = true; }
    if (!redan) { location.reload(); return; }
  }
  byggGrupper();
  startaFiler();
  const mottagare = KONFIG.till.join(', ');
  $('mottagare-text').textContent = mottagare;
  document.querySelectorAll('.mottagare-text').forEach(el => { el.textContent = mottagare; });
  $('skicka-info').textContent = KONFIG.endpoint
    ? 'Kontrollera sammanställningen. När du trycker på Skicka går beställningen iväg direkt och du får en bekräftelse här.'
    : 'Kontrollera sammanställningen. När du trycker på Skicka öppnas ett mejl i ditt e-postprogram med allt ifyllt. Skicka mejlet, så är beställningen gjord.';
  $('skicka-hjalp').textContent = KONFIG.endpoint
    ? 'Går systemet inte att nå öppnas i stället ett färdigt mejl till ' + mottagare + '.'
    : 'Skickas till ' + mottagare + '. Vill du hellre mejla själv: kopiera texten och klistra in den.';
  lasUtkast();

  const form = $('formular');
  form.addEventListener('submit', skicka);
  form.addEventListener('input', uppdatera);
  form.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.alla) {
      const g = GRUPPER.find(x => x.id === el.dataset.grupp);
      const relevanta = g.allaInklEjStandard ? g.val : g.val.filter(v => !v.ejStandard);
      for (const v of relevanta) $('val-' + v.id).checked = el.checked;
    }
    uppdatera();
  });
  $('kopiera-forhandsvisning').addEventListener('click', () => {
    const d = lasFormular();
    kopiera(sammanstall(d), null);
  });
  $('rensa').addEventListener('click', () => rensa(true));
  $('kopiera-klar').addEventListener('click', () => kopiera($('sammanstallning-klar').textContent, $('kopierat-besked')));
  $('ny-bestallning').addEventListener('click', () => {
    $('bekraftelse').hidden = true;
    $('mejl-orsak').hidden = true;
    $('mejl-filer').hidden = true;
    $('formular').hidden = false;
    $('snabbrad').hidden = false;
    rensa(true);
    location.hash = '#bestall';
    window.scrollTo({ top: 0 });
  });
  $('hamtkod-formular').addEventListener('submit', (e) => {
    e.preventDefault();
    const kod = $('hamtkod').value.trim();
    if (!kod) { visaHamtkodFormular('Skriv in hämtkoden.'); return; }
    hamtaMaterial(kod);
  });
  $('glom-kod-knapp').addEventListener('click', () => { glomHamtkod(); visaHamtkodFormular(''); });
  $('bkod-formular').addEventListener('submit', (e) => {
    e.preventDefault();
    const kod = $('bkod').value.trim();
    if (!kod) { visaBkodFormular('Skriv in hämtkoden.'); return; }
    hamtaBestallningar(kod);
  });
  if (!KONFIG.bestallningarUrl) $('flik-bestallningar').hidden = true;
  window.addEventListener('hashchange', visaVy);
  visaVy();
  uppdatera();
}

document.addEventListener('DOMContentLoaded', start);
