/* Service worker del sito (docs/2026-11-18-offline-liste-avvisi.md): il sito funziona anche senza rete.
   - All'installazione salva i file del sito in una cache con l'impronta della versione (le librerie della
     dettatura le salva al primo uso).
   - Con la rete risponde con la versione nuova (e aggiorna la copia); se la rete non risponde entro
     ATTESA ms, non c'è, o il server risponde con un errore, usa la copia salvata (docs/2026-12-22-errore-del-server.md).
   - Le librerie della dettatura stanno in una cache a parte, con l'impronta del loro contenuto: un aggiornamento del
     sito non le tocca (docs/2026-12-22-dettatura-valori-persi.md).
   - Il modello della dettatura è in un'altra cache ("compilatore-misure-voce"), gestita da voce.js. Qui si
     risponde solo al suo indirizzo fisso, con quella copia, per il worker di Vosk
     (docs/2026-11-24-dettatura-copie-modello.md); se non c'è: "non trovato", senza rete.
   build.js sostituisce i segnaposto di VERSIONE, FILE, LIBRERIE, MODELLO e CACHE_VOCE (questi due presi da voce.js). */
'use strict';
var VERSIONE = 'ff621dc4bc475337';
var PREFISSO = 'compilatore-sito-';
var CACHE = PREFISSO + VERSIONE;
var PREFISSO_LIBRERIE = 'compilatore-librerie-';
var LIBRERIE = PREFISSO_LIBRERIE + 'd443f50eb4c7b128';
var FILE = {"subito":["./","index.html","manifest.webmanifest","icona-180.png","icona-192.png","icona-ritagliabile-192.png","icona-ritagliabile-512.png"],"alBisogno":["voce/vosk.js","voce/fflate.js"]};   // { subito: [...], alBisogno: [...] }
var ATTESA = 3000;
var ATTESA_LIBRERIE = 30000;   // ms: oltre, il sito si aggiorna senza aspettare le librerie
var MODELLO = new URL('vosk-model-small-it-0.22.tar.gz', self.registration.scope).href;
var CACHE_VOCE = 'compilatore-misure-voce';

// "subito": si salvano all'installazione. "alBisogno": le librerie della dettatura (5,6 MB), salvate al primo uso del 🎤,
// che richiede comunque la rete per scaricare il modello; oppure all'installazione, se il modello c'è già.
function indirizzo(f) { return new URL(f, self.registration.scope).href; }
var delSito = FILE.subito.map(indirizzo), librerie = FILE.alBisogno.map(indirizzo);

function salva(cache, file) {
  return caches.open(cache).then(function (c) {
    return c.addAll(file.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  });
}
/* Le librerie servono solo a chi ha il modello. Se non si riesce, o la rete è troppo lenta, il sito si aggiorna lo stesso: si salvano al
   prossimo uso del microfono con la rete. (caches.match con cacheName non crea la cache se non c'è.) */
function librerieSeServono() {
  var salvate = caches.match(MODELLO, { cacheName: CACHE_VOCE }).then(function (modello) {
    if (!modello) return null;
    return Promise.all(librerie.map(function (f) { return caches.match(f, { cacheName: LIBRERIE }); })).then(function (r) {
      return r.every(Boolean) ? null : salva(LIBRERIE, librerie);
    });
  }).catch(function () {});
  return Promise.race([salvate, new Promise(function (ok) { setTimeout(ok, ATTESA_LIBRERIE); })]);
}

self.addEventListener('install', function (e) {
  e.waitUntil(salva(CACHE, FILE.subito).then(librerieSeServono).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (chiavi) {
    return Promise.all(chiavi.filter(function (k) { return (k.indexOf(PREFISSO) === 0 && k !== CACHE) || (k.indexOf(PREFISSO_LIBRERIE) === 0 && k !== LIBRERIE); })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function dallaCopia(req, cache) {
  return caches.open(cache).then(function (c) { return c.match(req, { ignoreSearch: true }); });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  var pulito = req.url.split('?')[0].split('#')[0];
  if (pulito === MODELLO) {
    e.respondWith(caches.open(CACHE_VOCE).then(function (c) { return c.match(MODELLO); }).catch(function () { return null; })
      .then(function (r) { return r || new Response('modello non presente', { status: 404 }); }));
    return;
  }
  var libreria = librerie.indexOf(pulito) >= 0, cache = libreria ? LIBRERIE : CACHE;
  var daSalvare = libreria || delSito.indexOf(pulito) >= 0;   // solo i file del sito (non il firmware)

  e.respondWith(new Promise(function (risposta) {
    var finito = false;
    function rispondi(r) { if (!finito && r) { finito = true; risposta(r); } return !!r; }
    function ripiego() {
      return dallaCopia(req, cache).then(rispondi).catch(function () { return false; });
    }
    var timer = setTimeout(ripiego, ATTESA);
    fetch(req).then(function (res) {
      clearTimeout(timer);
      if (res.ok && daSalvare && res.type === 'basic') {
        var copia = res.clone();
        caches.open(cache).then(function (c) { return c.put(pulito, copia); }).catch(function () {});
      }
      if (res.status >= 400 && daSalvare) ripiego().then(function (trovata) { if (!trovata) rispondi(res); });
      else rispondi(res);
    }).catch(function () {
      clearTimeout(timer);
      ripiego().then(function (trovata) { if (!trovata) rispondi(Response.error()); });
    });
  }));
});
