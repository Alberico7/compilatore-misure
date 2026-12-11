'use strict';
// Semplicità d'uso (docs/2026-11-12-semplicita-uso.md): tabella subito visibile, poche righe vuote,
// indice e schede su una riga, scelta del metodo, scheda Chiavetta con prima l'azione.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const PAGINA = pathToFileURL(path.join(__dirname, '..', 'compilatore-misure.html')).href;
const CARTELLA_SCREENSHOT = path.join(__dirname, 'screenshot');
const { CHIAVE, apriImpostazioni, tornaAiValori } = require('./aiuti-pagina');

let browser;
test.before(async () => {
  browser = await chromium.launch(process.env.CI ? {} : { channel: 'msedge' });
  fs.mkdirSync(CARTELLA_SCREENSHOT, { recursive: true });
});
test.after(async () => { await browser.close(); });

/* salvato: oggetto da mettere nel localStorage prima di aprire (utente che torna), oppure null (prima volta). */
async function apri(larghezza, { telefono = true, salvato = null, altezza = 844 } = {}) {
  const ctx = await browser.newContext(telefono
    ? { viewport: { width: larghezza, height: altezza }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }
    : { viewport: { width: larghezza, height: 900 }, reducedMotion: 'reduce' });
  // Chromium headless su Linux (CI) può non avere Web Bluetooth / WebUSB: qui si simula un browser che li ha
  // (la pagina li usa solo quando si preme un pulsante della Chiavetta)
  await ctx.addInitScript(() => {
    if (!navigator.usb && !navigator.bluetooth) {
      Object.defineProperty(Navigator.prototype, 'usb', { get: () => ({ requestDevice: () => Promise.reject(new Error('finto')) }), configurable: true });
    }
  });
  if (salvato) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [CHIAVE, JSON.stringify(salvato)]);
  const page = await ctx.newPage();
  const erroriJs = [];
  page.on('pageerror', (e) => erroriJs.push(e.message));
  await page.goto(PAGINA);
  page.erroriJs = erroriJs;
  return page;
}

const UTENTE_CHE_TORNA = { righe: [['', ''], ['', ''], ['', ''], ['', ''], ['', '']], modo: 'separatore', decGra: 2, decDat: 2 };

/* docs/2026-12-06-pagina-impostazioni.md: le impostazioni stanno in una pagina a parte, aperta con l'ingranaggio
   (prima un riquadro "Cambia" per sezione, docs/2026-11-23-righe-automatiche.md). */
test('prima volta: 5 righe e niente impostazioni in mezzo; pagina Impostazioni con l\'ingranaggio', async () => {
  const page = await apri(390);
  const vista = () => page.evaluate(() => ({ hash: location.hash, valori: !document.getElementById('principale').hidden,
    imp: !document.getElementById('impostazioni').hidden, premuto: document.getElementById('btn-impostazioni').getAttribute('aria-pressed') }));
  assert.equal(await page.locator('#corpo-tabella tr').count(), 5);
  assert.equal(await page.locator('#num-righe').count(), 0);
  assert.equal(await page.locator('details.riquadro, .cambia').count(), 0, 'niente più riquadri "Cambia"');
  assert.deepEqual(await vista(), { hash: '', valori: true, imp: false, premuto: 'false' });
  for (const id of ['#modo-macchina', '#dec-gra', '#aggiunta-testa', '#coppie-blocco', '#invio-finale', '#ch-rit-car', '#ch-codice', '#prova']) {
    assert.equal(await page.locator(id).isVisible(), false, id + ' non sta nella pagina dei valori');
  }
  // ingranaggio a linea, a una tinta come il sole e la luna del tema
  const icona = await page.$eval('#btn-impostazioni', (b) => {
    const svg = b.querySelectorAll('svg'), s = getComputedStyle(svg[0]);
    return { n: svg.length, nome: svg[0].getAttribute('data-icona'), tratto: s.stroke, riempimento: s.fill, colore: getComputedStyle(b).color,
      classe: svg[0].getAttribute('class'), testo: b.textContent, nome2: b.getAttribute('aria-label') };
  });
  assert.deepEqual([icona.n, icona.nome, icona.classe, icona.testo, icona.nome2], [1, 'ingranaggio', 'icona', '', 'Impostazioni']);
  assert.equal(icona.tratto, icona.colore, 'tratto del colore del testo');
  assert.equal(icona.riempimento, 'none');
  const ing = await page.locator('#btn-impostazioni').boundingBox(), tema = await page.locator('#btn-tema').boundingBox();
  assert.ok(ing.width >= 44 && ing.height >= 44 && Math.abs(ing.height - tema.height) < 1, 'grande come il pulsante del tema');
  assert.ok(ing.x + ing.width <= tema.x, 'accanto al tema');
  // si apre: gruppi con un titolo, in ordine; sul telefono niente Prova del lettore e niente barra
  await page.tap('#cella-0-0');
  await page.tap('#btn-impostazioni');
  await page.locator('#impostazioni').waitFor({ state: 'visible' });   // la vista cambia all'evento hashchange, subito dopo il tocco
  assert.deepEqual(await vista(), { hash: '#impostazioni', valori: false, imp: true, premuto: 'true' });
  assert.equal(await page.locator('#barra-mobile').isVisible(), false);
  const titoli = await page.$$eval('#impostazioni .gruppo-imp', (ss) => ss.filter((s) => s.offsetParent !== null).map((s) => s.querySelector('h2').textContent));
  assert.deepEqual(titoli, ['Valori', 'Codici a barre e QR', 'Chiavetta', 'Dispositivo'], 'dettatura solo dal sito, prova del lettore solo sul PC');
  assert.deepEqual(await page.$$eval('#imp-chiavetta h3', (hh) => hh.map((h) => h.textContent)), ['Scrittura in macchina', 'Codice Bluetooth', 'Nome della chiavetta', 'Firmware']);
  assert.deepEqual(await page.$$eval('#imp-codici h3', (hh) => hh.map((h) => h.textContent)), ['Affilatura in testa', 'QR']);
  await page.tap('#modo-macchina');
  await page.fill('#dec-dat', '3');
  await page.dispatchEvent('#dec-dat', 'change');
  await page.screenshot({ path: path.join(CARTELLA_SCREENSHOT, 'semplicita-impostazioni-telefono.png'), fullPage: true });
  // Indietro del telefono: torna ai valori, con le scelte fatte
  await page.goBack();
  await page.locator('#principale').waitFor({ state: 'visible' });
  assert.deepEqual(await vista(), { hash: '', valori: true, imp: false, premuto: 'false' });
  await page.fill('#cella-0-1', '1234');
  assert.equal(await page.locator('#ant-0-1').innerText(), 'In macchina: 1.234');
  // dal centro della pagina, il link di un avviso apre le Impostazioni; "Torna ai valori" riporta lì
  await apriImpostazioni(page);
  await page.fill('#aggiunta-testa', '.è');
  await tornaAiValori(page);
  await page.fill('#programma', 'FRESA');
  const link = page.locator('#nome-programma a[href="#impostazioni"]');
  await link.scrollIntoViewIfNeeded();
  const prima = await page.evaluate(() => window.pageYOffset);
  assert.ok(prima > 200, 'il link è più in basso nella pagina (' + prima + ')');
  await link.tap();
  await page.locator('#impostazioni').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => window.pageYOffset), 0, 'le Impostazioni si aprono dall\'inizio');
  await page.tap('#imp-torna');
  await page.locator('#principale').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => window.pageYOffset), prima);
  // aperta direttamente (segnalibro, ricarica): si vede subito; "Torna ai valori" resta nel sito
  await page.goto('about:blank');   // altrimenti cambierebbe solo l'indirizzo nella stessa pagina
  await page.goto(PAGINA + '#impostazioni');
  assert.deepEqual(await vista(), { hash: '#impostazioni', valori: false, imp: true, premuto: 'true' });
  assert.equal(await page.isChecked('#modo-macchina'), true, 'le scelte restano');
  assert.equal(await page.inputValue('#dec-dat'), '3');
  await page.tap('#imp-torna');
  assert.deepEqual(await vista(), { hash: '', valori: true, imp: false, premuto: 'false' });
  assert.equal(page.url(), PAGINA, 'indirizzo senza #impostazioni');
  // l'ingranaggio premuto di nuovo chiude
  await page.tap('#btn-impostazioni');
  await page.tap('#btn-impostazioni');
  await page.locator('#principale').waitFor({ state: 'visible' });
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();
});

test('chi torna: niente impostazioni in mezzo e Grado 1 visibile senza scorrere, anche su un telefono piccolo', async () => {
  for (const [l, a] of [[390, 844], [360, 740]]) {
    const page = await apri(l, { salvato: UTENTE_CHE_TORNA, altezza: a });
    assert.equal(await page.locator('#impostazioni').isVisible(), false);
    const box = await page.locator('#cella-0-0').boundingBox();
    assert.ok(box.y + box.height <= a, `Grado 1 visibile a ${l}×${a} (fondo a ${Math.round(box.y + box.height)})`);
    if (l === 390) await page.screenshot({ path: path.join(CARTELLA_SCREENSHOT, 'semplicita-apertura-telefono.png') });
    await page.context().close();
  }
});

test('righe: INVIO e Avanti sull\'ultimo Dato aggiungono una riga; pagina molto più corta', async () => {
  const page = await apri(390, { salvato: UTENTE_CHE_TORNA });
  await page.tap('#cella-4-1');
  await page.keyboard.type('1');
  await page.tap('#mob-avanti');
  assert.equal(await page.locator('#corpo-tabella tr').count(), 6);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'cella-5-0');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#corpo-tabella tr').count(), 7, 'anche con INVIO');
  // due coppie scritte: con 5 righe la pagina è molto più corta che con le 20 di prima
  // (confronto nello stesso browser: le misure assolute cambiano con i caratteri installati)
  const due = [['214,94', '26,94'], ['313,16', '82,38']];
  const lunghezza = async (n) => {
    const righe = due.concat(Array.from({ length: n - 2 }, () => ['', '']));
    const p = await apri(390, { salvato: { righe, modo: 'separatore', decGra: 2, decDat: 2 } });
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    await p.context().close();
    return h;
  };
  const con5 = await lunghezza(5), con20 = await lunghezza(20);
  assert.ok(con5 < con20 * 0.8, `pagina con 5 righe ${con5} px, con 20 righe ${con20} px`);
  await page.context().close();
});

test('indice e schede su una riga, senza scorrimento orizzontale della pagina', async () => {
  for (const l of [320, 360, 390, 1200]) {
    const page = await apri(l, { telefono: l < 1000, salvato: UTENTE_CHE_TORNA });
    const righeIndice = await page.$$eval('nav.indice a', (as) => new Set(as.filter((a) => a.offsetParent).map((a) => Math.round(a.getBoundingClientRect().top))).size);
    assert.equal(righeIndice, 1, 'indice su una riga a ' + l + ' px');
    if (l >= 360) {
      const righeSchede = await page.$$eval('.schede button', (bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
      assert.equal(righeSchede, 1, 'schede su una riga a ' + l + ' px');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'nessuno scorrimento orizzontale a ' + l);
    if (l < 1000) {
      assert.deepEqual(await page.$$eval('nav.indice a', (as) => as.filter((a) => a.offsetParent).map((a) => a.innerText.trim())), ['1 Valori', '2 Macchina', '3 Guida'], 'sul telefono niente Prova del lettore');
    }
    await page.context().close();
  }
});

test('schede della sezione 2: ognuna dice per cosa serve; tema solo icona', async () => {
  const page = await apri(1200, { telefono: false, salvato: UTENTE_CHE_TORNA });
  assert.equal(await page.locator('.metodi').count(), 0, 'niente riga che ripete le schede');
  for (const [scheda, pannello, frase] of [['chiavetta', 'pannello-chiavetta', /La chiavetta \(consigliata\) scrive/], ['qr', 'pannello-qr', /^Per il lettore 2D: più coppie in ogni codice\./], ['barre', 'pannello-barre', /^Per il lettore 1D: un codice per ogni valore\./]]) {
    await page.click('#tab-' + scheda);
    assert.equal(await page.locator('#' + pannello).isVisible(), true, scheda);
    assert.equal(await page.getAttribute('#tab-' + scheda, 'aria-selected'), 'true');
    assert.match(await page.locator('#' + pannello + ' .nota').first().innerText(), frase);
  }
  assert.deepEqual(await page.$$eval('.schede button', (bs) => bs.map((b) => b.innerText.trim())), ['Chiavetta', 'Codici a barre', 'QR']);
  assert.equal(await page.getAttribute('#btn-tema svg', 'data-icona'), 'sole');
  assert.equal(await page.getAttribute('#btn-tema', 'title'), 'Passa al tema chiaro');
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();
});

/* docs/2026-11-14-chiavetta-predefinita.md */
test('Chiavetta predefinita: per i nuovi, una volta sola per chi tornava, codici senza Bluetooth né cavo', async () => {
  const scheda = (p) => p.evaluate(() => document.querySelector('.schede [aria-selected="true"]').dataset.scheda);
  // prima volta (Edge e Chromium hanno navigator.bluetooth / navigator.usb)
  let page = await apri(390);
  assert.equal(await scheda(page), 'chiavetta');
  assert.equal(await page.locator('#pannello-chiavetta').isVisible(), true);
  await page.context().close();
  // chi aveva "barre" salvato (era la predefinita): passa alla Chiavetta, poi la scelta resta
  page = await apri(390, { salvato: Object.assign({}, UTENTE_CHE_TORNA, { scheda: 'barre' }) });
  assert.equal(await scheda(page), 'chiavetta', 'spostamento una tantum');
  await page.tap('#tab-qr');
  const salvatoOra = await page.evaluate((k) => localStorage.getItem(k), CHIAVE);
  await page.context().close();
  page = await apri(390, { salvato: JSON.parse(salvatoOra) });
  assert.equal(await scheda(page), 'qr', 'dopo lo spostamento si ricorda la scelta');
  await page.context().close();
  // browser senza Bluetooth né cavo (Firefox, iPhone): si parte dai codici
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    for (const k of ['bluetooth', 'usb']) Object.defineProperty(Navigator.prototype, k, { get: () => undefined, configurable: true });
  });
  page = await ctx.newPage();
  await page.goto(PAGINA);
  assert.equal(await scheda(page), 'barre');
  await ctx.close();
});

test('pausa dopo INVIO: 30 ms predefiniti, i 200 ms di prima passano a 30 una volta sola', async () => {
  const page = await apri(390);
  const pausa = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).chRitInv, CHIAVE);
  const salvaCon = (v) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [CHIAVE, v]);
  await page.click('#tab-chiavetta');
  assert.equal(await page.inputValue('#ch-rit-car'), '30');
  assert.equal(await page.inputValue('#ch-rit-inv'), '30');
  // chi aveva i 200 ms di prima passa a 30; chi aveva un altro valore lo tiene
  await salvaCon(Object.assign({}, UTENTE_CHE_TORNA, { scheda: 'chiavetta', chRitInv: 200 }));
  await page.reload();
  assert.equal(await page.inputValue('#ch-rit-inv'), '30');
  await salvaCon(Object.assign({}, UTENTE_CHE_TORNA, { scheda: 'chiavetta', chRitInv: 400 }));
  await page.reload();
  assert.equal(await page.inputValue('#ch-rit-inv'), '400');
  // dopo il passaggio, 200 rimesso a mano resta
  await salvaCon(Object.assign({}, UTENTE_CHE_TORNA, { scheda: 'chiavetta', chRitInv: 200 }));
  await page.reload();
  await apriImpostazioni(page);
  await page.fill('#ch-rit-inv', '200');
  await page.dispatchEvent('#ch-rit-inv', 'change');
  assert.equal(await pausa(), 200);
  await page.reload();
  assert.equal(await page.inputValue('#ch-rit-inv'), '200');
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();
});

test('decimali: 0 per i gradi e 1 per i dati; i 2 / 2 di prima passano a 0 / 1 solo con la tabella vuota', async () => {
  // docs/2026-11-23-gradi-e-dati.md
  const page = await apri(390);
  const dec = async () => [await page.inputValue('#dec-gra'), await page.inputValue('#dec-dat')];
  const salvaCon = (v) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [CHIAVE, v]);
  assert.deepEqual(await dec(), ['0', '1'], 'prima volta');
  const vuota = UTENTE_CHE_TORNA.righe;
  const piena = [['20.00', '15.50'], ['', '']];
  // impostazioni salvate con i nomi vecchi (decAng / decAlt)
  await salvaCon({ righe: vuota, modo: 'separatore', decAng: 2, decAlt: 2 });
  await page.reload();
  assert.deepEqual(await dec(), ['0', '1'], '2 / 2 con la tabella vuota: si passa a 0 / 1');
  await salvaCon({ righe: piena, modo: 'separatore', decAng: 2, decAlt: 2 });
  await page.reload();
  assert.deepEqual(await dec(), ['2', '2'], 'con dei valori restano 2 / 2');
  assert.equal(await page.inputValue('#cella-0-0'), '20.00');
  await salvaCon({ righe: vuota, modo: 'separatore', decAng: 1, decAlt: 3 });
  await page.reload();
  assert.deepEqual(await dec(), ['1', '3'], 'altri decimali scelti: restano');
  // al primo salvataggio si scrivono i nomi nuovi
  await apriImpostazioni(page);
  await page.check('#modo-macchina');
  const salvato = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), CHIAVE);
  assert.equal(salvato.decGra, 1); assert.equal(salvato.decDat, 3);
  assert.equal(salvato.decAng, undefined); assert.equal(salvato.decAlt, undefined);
  assert.equal(salvato.decimali01, true);
  // dopo il passaggio, 2 / 2 rimessi a mano restano anche con la tabella vuota
  await salvaCon(Object.assign({}, salvato, { righe: vuota, decGra: 2, decDat: 2 }));
  await page.reload();
  assert.deepEqual(await dec(), ['2', '2']);
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();
});

test('scheda Chiavetta: collegamento, pulsanti ed esito; le impostazioni di scrittura nelle Impostazioni', async () => {
  const page = await apri(390, { salvato: Object.assign({}, UTENTE_CHE_TORNA, { scheda: 'chiavetta', righe: [['1', '2']] }) });
  const ordine = await page.evaluate(() => ['ch-mezzo', 'btn-ch-invia', 'esito-chiavetta']
    .map((id) => document.getElementById(id).getBoundingClientRect().top));
  assert.deepEqual([...ordine].sort((a, b) => a - b), ordine, 'collegamento, pulsanti, esito');
  assert.equal(await page.locator('#pannello-chiavetta details, #pannello-chiavetta input[type=number]').count(), 0, 'niente impostazioni nella scheda');
  await page.locator('#sez-codici').screenshot({ path: path.join(CARTELLA_SCREENSHOT, 'semplicita-chiavetta-telefono.png') });
  await apriImpostazioni(page);
  await page.fill('#ch-coppie', '10');
  await page.dispatchEvent('#ch-coppie', 'change');
  assert.equal(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).chCoppie, CHIAVE), 10);
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();
});

/* docs/2026-11-14-logo-pettirosso.md */
test('logo: accanto al titolo, icona del browser e icone per la schermata Home sul sito', async () => {
  const page = await apri(320, { salvato: UTENTE_CHE_TORNA });
  const logo = page.locator('h1 .logo');
  assert.equal(await logo.isVisible(), true);
  assert.ok(await logo.evaluate((i) => i.complete && i.naturalWidth > 0), 'il logo si carica');
  const box = await logo.boundingBox(), ing = await page.locator('#btn-impostazioni').boundingBox();
  assert.ok(box.x + box.width < ing.x, 'il logo non tocca i pulsanti delle Impostazioni e del tema');
  assert.match(await page.getAttribute('link[rel="icon"]', 'href'), /^data:image\/svg\+xml;base64,/);
  assert.equal(await page.locator('link[rel="apple-touch-icon"]').count(), 0, 'nel file per il PC niente PNG esterne');
  await page.context().close();
  const sito = fs.readFileSync(path.join(__dirname, '..', 'sito', 'index.html'), 'utf8');
  for (const f of ['icona-180.png', 'icona-192.png']) {
    assert.ok(sito.includes(`href="${f}"`), f + ' collegata nel sito');
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'sito', f)), f + ' presente nel sito');
  }
});

/* Android: senza icona "maskable" nel manifest aggiunge un bordo bianco (come risolto nell'Etichettatrice) */
test('manifest con icone ritagliabili; il pettirosso sta nella zona sicura', async () => {
  const sito = path.join(__dirname, '..', 'sito');
  assert.match(fs.readFileSync(path.join(sito, 'index.html'), 'utf8'), /<link rel="manifest" href="manifest.webmanifest">/);
  const m = JSON.parse(fs.readFileSync(path.join(sito, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'browser', 'la pagina si apre come prima, nel browser');
  assert.ok(m.icons.some((i) => i.purpose === 'any'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
  const page = await browser.newPage();
  for (const i of m.icons) {
    const file = path.join(sito, i.src);
    assert.ok(fs.existsSync(file), i.src);
    const [l] = i.sizes.split('x').map(Number);
    const misura = await page.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); return [im.naturalWidth, im.naturalHeight]; },
      'data:image/png;base64,' + fs.readFileSync(file).toString('base64'));
    assert.deepEqual(misura, [l, l], i.src + ' ' + i.sizes);
  }
  // fuori dal cerchio di raggio 40 % (zona sicura) c'è solo il blu dello sfondo
  const fuori = await page.evaluate(async (u) => {
    const im = new Image(); im.src = u; await im.decode();
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, 512, 512).data;
    let n = 0;
    for (let y = 0; y < 512; y += 2) for (let x = 0; x < 512; x += 2) {
      if (Math.hypot(x - 256, y - 256) <= 512 * 0.4) continue;
      const k = (y * 512 + x) * 4;
      if (Math.abs(d[k] - 0x27) + Math.abs(d[k + 1] - 0x4e) + Math.abs(d[k + 2] - 0x76) > 12) n++;
    }
    return n;
  }, 'data:image/png;base64,' + fs.readFileSync(path.join(sito, 'icona-ritagliabile-512.png')).toString('base64'));
  assert.equal(fuori, 0, 'nessun pixel del disegno fuori dalla zona sicura');
  await page.close();
});

/* docs/2026-11-20-pagina-piu-semplice.md */
test('pagina più semplice: frecce, caselle, sicurezza, prova del lettore', async () => {
  // telefono, prima volta
  let page = await apri(390);
  assert.equal(await page.locator('#btn-aggiungi').count(), 0, 'niente "+ Aggiungi riga"');
  assert.equal(await page.locator('#btn-togli').count(), 0, 'niente "− Elimina ultima riga"');
  assert.match(await page.locator('#sez-guida h2').innerText(), /^3\s*Guida$/);
  assert.equal((await page.locator('.sicurezza').innerText()).trim(), 'Sicurezza: prima di avviare la tastatura controlla sempre i valori sullo schermo della macchina.');
  assert.match(await page.locator('#sez-guida').innerText(), /non avvia cicli: un valore sbagliato può mandare il tastatore contro l'utensile/);
  assert.doesNotMatch(await page.locator('#sez-dati .nota').first().innerText(), /Tocca una casella/);
  assert.match(await page.locator('#stato-salvataggio').innerText(), /^Salvataggio automatico\.$/);
  // freccia sulle voci apribili, che cambia quando si apre
  const freccia = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s), '::before').content, sel);
  const voce = '#sez-guida details:nth-of-type(2) > summary';
  assert.equal(await freccia(voce), '"▶"');
  await page.click(voce);
  assert.equal(await freccia(voce), '"▼"');
  // sotto la casella solo "In macchina"
  await page.fill('#cella-0-1', '152,5');
  assert.equal(await page.locator('#ant-0-1').innerText(), 'In macchina: 152.5');
  await apriImpostazioni(page);
  assert.equal(await page.locator('#sez-prova').isVisible(), false, 'sul telefono niente Prova del lettore, neanche nelle Impostazioni');
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();

  // PC, anche con la finestra stretta: la Prova del lettore c'è, in fondo alle Impostazioni; la tendina solo con i valori corretti
  for (const l of [1200, 500]) {
    page = await apri(l, { telefono: false });
    assert.match(await page.locator('#sez-guida h2').innerText(), /^3\s*Guida$/, 'anche sul PC la Guida è la 3');
    assert.deepEqual(await page.$$eval('nav.indice a', (aa) => aa.map((a) => a.getAttribute('href'))), ['#sez-dati', '#sez-codici', '#sez-guida']);
    await apriImpostazioni(page);
    assert.equal(await page.locator('#sez-prova').isVisible(), true, 'Prova del lettore sul PC a ' + l);
    assert.equal(await page.locator('#confronto').isVisible(), false, 'senza valori niente tendina');
    assert.match(await page.locator('#esito-prova').innerText(), /Prima completa e correggi/);
    await tornaAiValori(page);
    await page.fill('#cella-0-0', '20');
    await page.fill('#cella-0-1', '15');
    await apriImpostazioni(page);
    assert.equal(await page.locator('#confronto').isVisible(), true);
    assert.deepEqual(page.erroriJs, []);
    await page.context().close();
  }
});

/* docs/2026-12-11-pulsanti-detta-svuota.md: «Tieni premuto e parla» e «Svuota tutto» della stessa altezza e
   allineati sul PC; sul telefono uno sotto l'altro, larghi uguali, con più spazio in mezzo. */
test('«Tieni premuto e parla» e «Svuota tutto»: stessa misura, allineati', async () => {
  const misura = (page) => page.evaluate(() => {
    document.getElementById('voce').hidden = false;   // la dettatura c'è solo nei browser che la sanno fare
    document.getElementById('btn-voce-testo').textContent = 'Tieni premuto e parla';
    return ['#btn-voce', '#btn-svuota'].map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height };
    });
  });
  let page = await apri(1200, { telefono: false });
  let [v, s] = await misura(page);
  assert.ok(Math.abs(v.h - s.h) < 0.5 && v.h >= 52, 'PC: stessa altezza (' + v.h + ' e ' + s.h + ')');
  assert.ok(Math.abs(v.top - s.top) < 0.5 && Math.abs(v.bottom - s.bottom) < 0.5, 'PC: allineati sopra e sotto');
  assert.ok(s.left > v.right, 'PC: sulla stessa riga');
  await page.context().close();

  page = await apri(390);
  [v, s] = await misura(page);
  assert.ok(Math.abs(v.h - s.h) < 0.5 && v.h >= 52, 'telefono: stessa altezza (' + v.h + ' e ' + s.h + ')');
  assert.ok(Math.abs(v.w - s.w) < 0.5 && Math.abs(v.left - s.left) < 0.5, 'telefono: stessa larghezza (' + v.w + ' e ' + s.w + ')');
  assert.ok(s.top - v.bottom >= 16, 'telefono: uno sotto l\'altro, almeno 16 px in mezzo (' + (s.top - v.bottom) + ')');
  assert.deepEqual(page.erroriJs, []);
  await page.context().close();
});
