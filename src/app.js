(function () {
  'use strict';

  var CHIAVE = 'compilatore-misure-v1';
  var CHIAVE_LISTE = 'compilatore-misure-liste-v1';   // liste salvate con un nome
  var MAX_RIGHE = 500;
  var MAX_AGGIUNTA = 10;    // caratteri dell'aggiunta per l'affilatura in testa (uguale al maxlength della casella)
  var RIGHE_INIZIALI = 5;   // le altre si aggiungono da sole: rigaVuotaInFondo(), e INVIO / Avanti sull'ultima casella

  /* La chiavetta si carica via Bluetooth o cavo: senza nessuno dei due (Firefox, iPhone) si parte dai codici */
  function schedaPredefinita() {
    return (navigator.bluetooth || navigator.usb) ? 'chiavetta' : 'barre';
  }

  function statoIniziale() {
    var righe = [];
    for (var i = 0; i < RIGHE_INIZIALI; i++) righe.push(['', '']);
    return {
      modo: 'separatore', decGra: 0, decDat: 1, righe: righe,
      coppieBlocco: 10, invioFinale: false, scheda: schedaPredefinita(), blocco: 0, confronto: 'tutti',
      tema: 'scuro', lettura: 0, voceModo: 'premi', voceSeparatore: 'pausa', vocePrepara: false,
      chRitCar: 30, chRitInv: 30, chCoppie: 0, chMezzo: 'bluetooth',
      listaNome: '',     // lista salvata aperta nella tabella ('' = nessuna)
      programma: '',     // nome del programma scritto sopra la tabella (docs/2026-11-23-casella-nome-programma.md)
      barraSegno: false,    // tasto ± nella barra del telefono (docs/2026-11-26-tasti-su-giu.md)
      leggero: 'auto',      // modo leggero: 'auto' | 'si' | 'no' (docs/2026-12-08-modo-leggero.md)
      gruppoBarre: 0,       // gruppo di codici a barre aperto, nel modo leggero
      aggiuntaTesta: '.t',  // aggiunta al nome per l'affilatura in testa, '' = niente secondo codice (docs/2026-11-24-aggiunta-affilatura-impostabile.md)
      schedaChiavetta: true,  // segno: lo spostamento una tantum sulla Chiavetta è già fatto
      pausaInvio30: true,     // segno: il passaggio una tantum da 200 a 30 ms dopo INVIO è già fatto
      decimali01: true,       // segno: il passaggio una tantum ai decimali 0 / 1 è già fatto
      preparaSpenta: true     // segno: la preparazione della dettatura all'apertura è già stata spenta una volta
    };
  }

  /* docs/2026-11-23-gradi-e-dati.md: impostazioni, liste e file salvati prima hanno i nomi vecchi
     (decAng, decAlt). Si leggono e si passano ai nomi nuovi. */
  function nomiNuovi(o) {
    if (!o || typeof o !== 'object') return o;
    if (o.decGra === undefined && o.decAng !== undefined) o.decGra = o.decAng;
    if (o.decDat === undefined && o.decAlt !== undefined) o.decDat = o.decAlt;
    delete o.decAng; delete o.decAlt;
    return o;
  }

  var stato = statoIniziale();
  var salvataggioOk = true;
  var analisi = null, blocchi = [];
  var avvisoTabella = '';
  /* scheda Chiavetta (app-chiavetta.js) */
  var chiavetta = AppChiavetta.crea({
    stato: function () { return stato; }, analisi: function () { return analisi; },
    salva: salva, chiedi: chiedi, $: $, esc: esc, intero: intero
  });
  /* liste salvate e nome del programma (app-liste.js) */
  var listeSalvate = AppListe.crea({
    stato: function () { return stato; }, righeUsate: righeUsate, salva: salva, chiedi: chiedi, $: $, esc: esc,
    plurale: plurale, moduloBarre: moduloBarre, nomiNuovi: nomiNuovi, apriNellaTabella: apriNellaTabella,
    CHIAVE_LISTE: CHIAVE_LISTE, MAX_RIGHE: MAX_RIGHE, MAX_AGGIUNTA: MAX_AGGIUNTA
  });
  /* dettatura (app-voce.js) */
  var dettatura = AppVoce.crea({
    stato: function () { return stato; }, analisi: function () { return analisi; }, cellaAttiva: function () { return cellaAttiva; },
    vai: vai, avanti: avanti, indietro: indietro, cella: cella, aggiorna: function () { aggiorna(); }, salva: salva, chiedi: chiedi,
    leggero: leggero, nascondiTastiera: nascondiTastiera, aggiornaBarraMobile: aggiornaBarraMobile, $: $, esc: esc, MAX_RIGHE: MAX_RIGHE
  });

  /* ---------- salvataggio ---------- */
  function carica() {
    try {
      var s = nomiNuovi(JSON.parse(localStorage.getItem(CHIAVE) || 'null'));
      if (s && Array.isArray(s.righe)) {
        var base = statoIniziale();
        Object.keys(base).forEach(function (k) { if (s[k] !== undefined) base[k] = s[k]; });
        base.righe = s.righe.slice(0, MAX_RIGHE).map(function (r) { return [String(r[0] || ''), String(r[1] || '')]; });
        if (!base.righe.length) base.righe.push(['', '']);
        /* docs/2026-11-14-chiavetta-predefinita.md: una volta sola tutti passano alla scheda predefinita
           (prima era "Codici a barre"); poi si ricorda la scelta */
        if (s.schedaChiavetta === undefined) base.scheda = schedaPredefinita();
        /* docs/2026-11-22-pausa-invio-30ms.md: una volta sola, chi ha ancora i 200 ms di prima passa a 30 */
        if (s.pausaInvio30 === undefined && s.chRitInv === 200) base.chRitInv = 30;
        /* docs/2026-11-23-dettatura-non-preparata.md: il modello vocale all'apertura occupa troppa memoria sul
           telefono; una volta sola si spegne per tutti, poi si ricorda la scelta */
        if (s.preparaSpenta === undefined) base.vocePrepara = false;
        /* docs/2026-11-23-casella-nome-programma.md: chi aveva una lista aperta trova il suo nome nella casella */
        if (s.programma === undefined) base.programma = s.listaNome;
        base.programma = typeof base.programma === 'string' ? base.programma : '';
        if (['auto', 'si', 'no'].indexOf(base.leggero) < 0) base.leggero = 'auto';
        base.aggiuntaTesta = typeof base.aggiuntaTesta === 'string' ? base.aggiuntaTesta.slice(0, MAX_AGGIUNTA) : '.t';
        /* docs/2026-11-23-gradi-e-dati.md: una volta sola, con i 2 / 2 di prima e la tabella vuota, si passa
           a 0 / 1 come in macchina. Con dei valori scritti restano: cambiarli cambierebbe quello che si scrive. */
        var vuota = base.righe.every(function (r) { return !r[0].trim() && !r[1].trim(); });
        if (s.decimali01 === undefined && base.decGra === 2 && base.decDat === 2 && vuota) { base.decGra = 0; base.decDat = 1; }
        stato = base;
      }
    } catch (e) { salvataggioOk = false; }
  }
  function salva() {
    clearTimeout(timerSalva); timerSalva = null;
    try { localStorage.setItem(CHIAVE, JSON.stringify(stato)); salvataggioOk = true; }
    catch (e) { salvataggioOk = false; }
    $('stato-salvataggio').textContent = salvataggioOk ? 'Salvataggio automatico.' : 'Attenzione: salvataggio automatico non disponibile in questo browser.';
  }
  /* docs/2026-11-23-dettatura-non-preparata.md: mentre si scrive si salva al massimo ogni mezzo secondo;
     quando la pagina si nasconde o si chiude si salva subito (salvaSeInAttesa). */
  var timerSalva = null;
  function salvaPresto() { if (!timerSalva) timerSalva = setTimeout(salva, 500); }
  function salvaSeInAttesa() { if (timerSalva) salva(); }

  /* ---------- utilità ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function intero(v, min, max, def) {
    var n = parseInt(v, 10);
    if (isNaN(n)) return def;
    return Math.min(max, Math.max(min, n));
  }
  function cella(r, c) { return document.getElementById('cella-' + r + '-' + c); }
  function vai(r, c) {
    var el = cella(r, c);
    if (el) { el.focus(); el.select(); }
  }
  function schermoStretto() { return window.matchMedia('(max-width: 640px), (pointer: coarse)').matches; }

  /* Conferma dentro la pagina (confirm() non è disponibile ovunque). Ritorna una Promise<boolean>. */
  function chiedi(testo, etichettaSi) {
    return new Promise(function (risolvi) {
      var velo = $('conferma'), si = $('conferma-si'), no = $('conferma-no');
      var prima = document.activeElement;
      $('conferma-testo').textContent = testo;
      si.textContent = etichettaSi || 'Conferma';
      velo.hidden = false;
      no.focus();
      function fine(v) {
        velo.hidden = true;
        si.onclick = no.onclick = velo.onkeydown = null;
        if (prima && prima.focus) prima.focus();
        risolvi(v);
      }
      si.onclick = function () { fine(true); };
      no.onclick = function () { fine(false); };
      velo.onkeydown = function (e) { if (e.key === 'Escape') fine(false); };
    });
  }

  /* Righe usate: fino all'ultima riga con almeno un valore. Le righe vuote in fondo vengono ignorate. */
  function righeUsate() {
    var n = stato.righe.length;
    while (n > 0 && !stato.righe[n - 1][0].trim() && !stato.righe[n - 1][1].trim()) n--;
    return stato.righe.slice(0, n);
  }

  /* ---------- tema ---------- */
  /* Sole e luna a linea, a una tinta come Salva e Apri: ☀ usciva come emoji gialla (docs/2026-12-06-icone-monocromatiche.md). */
  var ICONE_TEMA = {
    sole: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    luna: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>'
  };
  function applicaTema() {
    document.documentElement.setAttribute('data-tema', stato.tema === 'chiaro' ? 'chiaro' : 'scuro');
    var b = $('btn-tema'), etichetta = 'Passa al ' + (stato.tema === 'chiaro' ? 'tema scuro' : 'tema chiaro');
    var icona = stato.tema === 'chiaro' ? 'luna' : 'sole';
    b.innerHTML = '<svg class="icona" data-icona="' + icona + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONE_TEMA[icona] + '</svg>';
    b.setAttribute('aria-pressed', String(stato.tema === 'chiaro'));
    b.setAttribute('aria-label', etichetta);
    b.title = etichetta;
  }

  /* ---------- modo leggero (docs/2026-12-08-modo-leggero.md) ----------
     Per i dispositivi con poca memoria: codici a barre a gruppi, niente ombre né scorrimento animato, niente dettatura.
     "auto": acceso se il browser dice di avere 2 GB o meno (navigator.deviceMemory: Firefox e Safari non lo dicono). */
  var CODICI_PER_GRUPPO = 20;
  function memoriaDichiarata() { var m = navigator.deviceMemory; return typeof m === 'number' && m > 0 ? m : 0; }
  function leggero() {
    if (stato.leggero !== 'auto') return stato.leggero === 'si';
    var m = memoriaDichiarata();
    return m > 0 && m <= 2;
  }
  function applicaLeggero() {
    var acceso = leggero(), m = memoriaDichiarata();
    if (acceso) document.documentElement.setAttribute('data-leggero', '');
    else document.documentElement.removeAttribute('data-leggero');
    $('leggero').value = stato.leggero;
    $('leggero-stato').textContent = 'Ora è ' + (acceso ? 'acceso' : 'spento') + '. ' +
      (m ? 'Memoria dichiarata dal browser: ' + String(m).replace('.', ',') + ' GB.' : 'Il browser non dice quanta memoria ha.');
    dettatura.mostra();
  }

  /* ---------- pagina Impostazioni (docs/2026-12-06-pagina-impostazioni.md) ----------
     Stessa pagina: con "#impostazioni" nell'indirizzo il contenuto lascia il posto alle impostazioni.
     L'ingranaggio e i link "Apri le Impostazioni" cambiano solo l'indirizzo: Indietro (telefono o browser)
     torna ai valori. Aperta direttamente (segnalibro, ricarica), "Torna ai valori" non esce dal sito. */
  var scorrimentoValori = 0, apertaDaQui = false;
  function inImpostazioni() { return location.hash === '#impostazioni'; }
  /* La posizione nei valori si segna mentre si scorre: quando l'indirizzo cambia, il browser salta in cima
     prima di "hashchange". Si torna lì senza lo scorrimento animato. */
  function ricordaScorrimento() { if (!inImpostazioni() && $('impostazioni').hidden) scorrimentoValori = window.pageYOffset || 0; }
  function scorriSubito(y) {
    var h = document.documentElement, prima = h.style.scrollBehavior;
    h.style.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    h.style.scrollBehavior = prima;
  }
  function mostraVista() {
    var imp = inImpostazioni();
    if (imp === !$('impostazioni').hidden) return;
    if (imp) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (dettatura.inAscolto()) dettatura.ferma('Fermata: aperte le Impostazioni.');
    }
    $('principale').hidden = imp;
    $('impostazioni').hidden = !imp;
    $('btn-impostazioni').setAttribute('aria-pressed', String(imp));
    aggiornaBarraMobile();
    // mentre era nascosta la pagina non ha misure: nome e codici si ridisegnano con la larghezza vera
    if (!imp) listeSalvate.ridisegnaNome();
    scorriSubito(imp ? 0 : scorrimentoValori);
    // i codici dopo essere tornati al punto di prima: solo lì si sa se la sezione 2 è vicina allo schermo
    // (docs/2026-12-08-codici-solo-quando-servono.md)
    if (!imp) { daDisegnare.barre = daDisegnare.qr = true; disegnaSchedaAperta(); }
  }
  function apriImpostazioni() { if (!inImpostazioni()) location.hash = 'impostazioni'; }
  function chiudiImpostazioni() {
    if (!inImpostazioni()) return;
    if (apertaDaQui) { history.back(); return; }
    if (history.replaceState) { history.replaceState(null, '', location.href.split('#')[0]); mostraVista(); }
    else location.hash = '';
  }

  /* ---------- tabella ---------- */
  /* Tastiera del telefono (docs/2026-11-22-barra-telefono-e-tastiera.md): con inputmode "none" non si apre.
     Sul telefono si parte così: un tocco sceglie la casella, un secondo tocco sulla stessa apre la tastiera.
     Mentre si detta resta chiusa. */
  var touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var tastieraNascosta = touch;
  function modoInput() { return tastieraNascosta ? 'none' : (stato.modo === 'macchina' ? 'numeric' : 'decimal'); }
  function aggiornaModoInput() {
    document.querySelectorAll('#corpo-tabella input').forEach(function (el) { el.setAttribute('inputmode', modoInput()); });
  }

  function htmlRiga(i, tipoInput) {
    return '<tr><td class="n">' + (i + 1) + '</td>' +
      [0, 1].map(function (c) {
        var nome = (c === 0 ? 'Grado ' : 'Dato ') + (i + 1);
        return '<td><input type="text" inputmode="' + tipoInput + '" enterkeyhint="next" autocomplete="off" spellcheck="false" data-r="' + i + '" data-c="' + c +
          '" id="cella-' + i + '-' + c + '" aria-label="' + nome + '" value="' + esc(stato.righe[i][c]) + '"><div class="anteprima" id="ant-' + i + '-' + c + '"></div></td>';
      }).join('') + '</tr>';
  }
  function costruisciTabella() {
    var tipoInput = modoInput();
    var html = [];
    for (var i = 0; i < stato.righe.length; i++) html.push(htmlRiga(i, tipoInput));
    $('corpo-tabella').innerHTML = html.join('');
  }

  /* docs/2026-11-23-righe-automatiche.md: quando l'ultima riga ha grado e dato, sotto ne compare una vuota.
     Il dato può anche essere vuoto, se lo riempie la divisione (c'è il primo dato: docs/2026-11-25-dati-ripetuti.md).
     Si aggiunge in fondo alla tabella senza ridisegnarla: chi sta scrivendo non perde il cursore. */
  function rigaVuotaInFondo() {
    var n = stato.righe.length, ultima = stato.righe[n - 1];
    if (n >= MAX_RIGHE || !ultima || !ultima[0].trim()) return;
    if (!ultima[1].trim() && (n < 2 || !stato.righe[0][1].trim())) return;
    stato.righe.push(['', '']);
    var corpo = $('corpo-tabella');
    if (corpo.rows.length === n) corpo.insertAdjacentHTML('beforeend', htmlRiga(n, modoInput()));
    else costruisciTabella();
  }

  /* Decimali dei gradi (col 0) o dei dati (col 1) cambiati: le caselle di quella colonna tengono
     lo stesso valore, accorciato se servono meno decimali (docs/2026-11-22-cambio-decimali.md). */
  function cambiaDecimali(col, campo) {
    var chiave = col === 0 ? 'decGra' : 'decDat';
    var prima = stato[chiave], dopo = intero(campo.value, 0, 6, 2);
    campo.value = dopo;
    if (dopo === prima) return;
    stato[chiave] = dopo;
    var n = 0;
    stato.righe.forEach(function (r) {
      var t = Logica.cambiaDecimali(r[col], stato.modo, prima, dopo);
      if (t !== r[col]) { r[col] = t; n++; }
    });
    avvisoTabella = '';
    if (n) {
      avvisoTabella = 'Decimali ' + (col === 0 ? 'gradi' : 'dati') + ': ' + dopo + '. ' +
        (dopo < prima ? (n === 1 ? 'Accorciato 1 valore.' : 'Accorciati ' + n + ' valori.')
          : (n === 1 ? 'Aggiunto lo zero in fondo a 1 valore.' : 'Aggiunti gli zeri in fondo a ' + n + ' valori.'));
      costruisciTabella();
    }
    aggiorna();
  }

  /* Come INVIO in macchina: grado -> dato -> grado della riga dopo (aggiunge una riga all'ultima). */
  function avanti(r, c) {
    if (c === 0) { vai(r, 1); return; }
    if (r === stato.righe.length - 1) {
      if (stato.righe.length >= MAX_RIGHE) return;
      stato.righe.push(['', '']); costruisciTabella(); aggiorna();
    }
    vai(r + 1, 0);
  }
  function indietro(r, c) {
    if (c === 1) vai(r, 0);
    else if (r > 0) vai(r - 1, 1);
  }
  /* Frecce ↑ ↓ e tasti ▲ ▼ della barra: stessa colonna, ai bordi si resta (docs/2026-11-26-tasti-su-giu.md). */
  function su(r, c) { vai(Math.max(r - 1, 0), c); }
  function giu(r, c) { vai(Math.min(r + 1, stato.righe.length - 1), c); }
  function cambiaSegno(r, c) {
    var el = cella(r, c);
    if (!el) return;
    var v = el.value.trim();
    el.value = v.charAt(0) === '-' ? v.slice(1) : '-' + v;
    stato.righe[r][c] = el.value;
    aggiorna();
  }

  /* ---------- analisi e anteprime ---------- */
  /* Dopo ogni modifica dei valori. inScrittura: un tasto in una casella. Allora la sezione 2 si ridisegna
     dopo una pausa e il salvataggio si raggruppa (docs/2026-11-23-dettatura-non-preparata.md); tabella,
     anteprime, errori e riepilogo restano immediati. */
  function aggiorna(inScrittura) {
    rigaVuotaInFondo();
    var usate = righeUsate();
    var imp = { modo: stato.modo, decGra: stato.decGra, decDat: stato.decDat };
    analisi = Logica.analizza(usate, imp);
    blocchi = analisi.valido ? Logica.blocchiQR(analisi.valori, stato.coppieBlocco, stato.invioFinale) : [];
    $('btn-lettura').disabled = !analisi.valido;   // anche se i codici aspettano a disegnarsi
    var segni = segniAvvisi();

    for (var i = 0; i < stato.righe.length; i++) {
      for (var c = 0; c < 2; c++) {
        var inp = cella(i, c), ant = $('ant-' + i + '-' + c);
        if (!inp) continue;
        var r = i < usate.length ? analisi.celle[i][c] : null;
        var tipo = '', html = '', d = r && r.divisione;
        if (r && r.stato !== 'ok') { tipo = 'errore'; html = esc(r.messaggio); }
        else if (r) {
          var note = segni[i + ',' + c];
          if (note) tipo = 'avviso';
          // dato riempito dalla divisione (docs/2026-11-25-dati-ripetuti.md): ↻ dove la divisione ricomincia
          html = (d ? (d.pos === 1 ? '↻ ' : '') + 'Divisione ' + d.n + ', ' + d.pos + '° dato: ' : 'In macchina: ') +
            '<b>' + esc(r.display) + '</b>' + (note ? ' · ' + esc(note.join(' · ')) : '');
        }
        var grigio = d && r.display ? r.display : '';   // il dato riempito, in grigio dentro la casella vuota
        // si tocca la pagina solo se l'anteprima è cambiata: con 500 righe, a ogni tasto cambia quasi solo una casella
        var chiave = tipo + '|' + html + '|' + grigio;
        if (ant.dataset.k === chiave) continue;
        ant.dataset.k = chiave;
        inp.placeholder = grigio;
        inp.classList.toggle('errore', tipo === 'errore');
        inp.classList.toggle('avviso', tipo === 'avviso');
        ant.className = tipo ? 'anteprima ' + tipo : 'anteprima';
        ant.innerHTML = html;
      }
    }
    listeSalvate.aggiorna();
    if (!$('verifica').hidden) mostraVerifica();
    mostraRiepilogo(usate.length);
    sezione2(!inScrittura);
    aggiornaConfronto();
    if (!$('lettura').hidden) mostraLettura();
    if (inScrittura) salvaPresto(); else salva();
  }

  /* Sezione 2: si disegna solo la scheda aperta; le altre si segnano da ridisegnare e si disegnano
     quando si aprono. Mentre si scrive, la scheda aperta si ridisegna un terzo di secondo dopo l'ultimo tasto.
     Invia, Controlla e Leggi uno alla volta leggono i valori dalla tabella (analisi), sempre aggiornata. */
  var daDisegnare = { barre: true, qr: true, chiavetta: true }, timerSezione2 = null;
  function sezione2(subito) {
    daDisegnare.barre = daDisegnare.qr = daDisegnare.chiavetta = true;
    clearTimeout(timerSezione2);
    if (subito) disegnaSchedaAperta();
    else timerSezione2 = setTimeout(disegnaSchedaAperta, 333);
  }
  /* docs/2026-12-08-codici-solo-quando-servono.md: codici a barre e QR aspettano finché sono aperte le Impostazioni o
     la sezione 2 è lontana dallo schermo (più di uno schermo sopra o sotto). Quando si avvicina, osservaCodici la
     disegna. La Chiavetta è solo testo: si aggiorna sempre. */
  function sezione2Vicina() {
    if (inImpostazioni()) return false;
    if (!window.IntersectionObserver) return true;   // nessuno avviserebbe quando si avvicina: si disegna subito
    var r = $('sez-codici').getBoundingClientRect(), alto = window.innerHeight;
    return r.bottom > -alto && r.top < 2 * alto;
  }
  /* La misura può cadere a metà di un cambio (la tabella appena allungata, prima dello scorrimento): si ricontrolla
     al prossimo fotogramma. Se anche lì è lontana, l'osservatore ha visto lo stesso e avviserà quando si avvicina. */
  var ricontrollo = false;
  function ricontrollaSezione2() {
    if (ricontrollo || !window.requestAnimationFrame) return;
    ricontrollo = true;
    requestAnimationFrame(function () { ricontrollo = false; if (sezione2Vicina()) disegnaSchedaAperta(); });
  }
  function disegnaSchedaAperta() {
    clearTimeout(timerSezione2); timerSezione2 = null;
    var s = stato.scheda;
    if (!daDisegnare[s]) return;
    if (s !== 'chiavetta' && !sezione2Vicina()) { ricontrollaSezione2(); return; }   // resta da disegnare
    daDisegnare[s] = false;
    if (s === 'barre') mostraBarre();
    else if (s === 'qr') mostraQR();
    else chiavetta.aggiorna();
  }

  /* Note brevi degli avvisi per casella: { "riga,col": ["oltre 360!", ...] }. La coppia uguale segna tutte e due le caselle. */
  var NOTE_AVVISI = { negativo: 'negativo!', grado360: 'oltre 360!', dato: 'molto diverso dai vicini!', uguale: 'uguale alla coppia sopra!' };
  function segniAvvisi() {
    var segni = {};
    analisi.avvisi.forEach(function (a) {
      (a.tipo === 'uguale' ? [0, 1] : [a.col]).forEach(function (c) {
        var k = a.riga + ',' + c;
        (segni[k] = segni[k] || []).push(NOTE_AVVISI[a.tipo] || a.testo);
      });
    });
    return segni;
  }

  function listaMessaggi(lista, max) {
    var h = lista.slice(0, max).map(function (m) {
      return '<li><a href="#" data-vai="' + m.riga + ',' + m.col + '">' + esc(m.testo) + '</a></li>';
    }).join('');
    if (lista.length > max) h += '<li>… e altri ' + (lista.length - max) + '</li>';
    return '<ul>' + h + '</ul>';
  }

  function mostraRiepilogo(nUsate) {
    var h = '';
    if (avvisoTabella) h += '<div class="messaggio avviso">' + esc(avvisoTabella) + '</div>';
    if (nUsate === 0) {
      h += '<div class="messaggio avviso">Inserisci almeno una coppia Grado/Dato.</div>';
    } else if (analisi.errori.length) {
      h += '<div class="messaggio errore"><b>' + analisi.errori.length + (analisi.errori.length === 1 ? ' casella da correggere' : ' caselle da correggere') +
        '</b> — i codici si generano solo quando tutti i valori sono corretti.' + listaMessaggi(analisi.errori, 8) + '</div>';
      if (analisi.suggerisciSeparatore) {
        h += '<div class="messaggio avviso">Hai scritto dei valori con il separatore: se è voluto, scegli "Con separatore" in alto.</div>';
      }
    } else {
      var dv = analisi.divisione;
      h += '<div class="messaggio ok">Valori corretti: ' + nUsate + (nUsate === 1 ? ' coppia' : ' coppie') + ' (' + nUsate * 2 + ' valori).' +
        (nUsate < stato.righe.length ? ' Le righe vuote in fondo non vengono usate.' : '') +
        (dv ? '<br><span id="riepilogo-divisioni">' + dv.divisioni + ' divisioni da ' + plurale(dv.lunghezza, 'dato', 'dati') +
          ': scritta la prima, ' + plurale(dv.riempiti, 'dato riempito', 'dati riempiti') + '.</span>' : '') + '</div>';
    }
    var negativi = analisi.avvisi.filter(function (a) { return a.tipo === 'negativo'; });
    var sospetti = analisi.avvisi.filter(function (a) { return a.tipo !== 'negativo'; });
    if (nUsate > 0 && sospetti.length) {
      h += '<div class="messaggio avviso" id="da-controllare"><b>Da controllare:</b> potrebbero essere errori di battitura. I codici si generano lo stesso.' +
        listaMessaggi(sospetti, 8) + '</div>';
    }
    if (nUsate > 0 && negativi.length) {
      h += '<div class="messaggio avviso"><b>Valori negativi:</b> non sappiamo ancora se la maschera accetta il segno meno. Verificalo in macchina.' +
        listaMessaggi(negativi, 8) + '</div>';
    }
    if (analisi.valido) {
      h += '<div class="pulsanti azioni-riepilogo"><button type="button" id="btn-verifica">Confronta con la macchina</button></div>';
    }
    $('riepilogo').innerHTML = h;
  }

  /* ---------- uscite ---------- */
  function messaggioNonPronto() {
    return '<div class="vuoto-codici">Correggi i valori nella sezione 1: i codici compaiono quando tutti i valori sono corretti.</div>';
  }

  function etichetta(v) {
    return '<span class="' + (v.tipo === 'Grado' ? 'tipo-gra' : 'tipo-dat') + '">' + v.tipo + '</span> ' + v.coppia;
  }

  /* Pixel per modulo del Code 128 perché stia in "larghezza" (min 2, max "massimo"). */
  function moduloBarre(cifre, larghezza, massimo) {
    var moduli = Logica.code128Larghezze(cifre).reduce(function (s, x) { return s + x; }, 0) + 20;
    return Math.max(2, Math.min(massimo, Math.floor(larghezza / moduli)));
  }

  /* docs/2026-12-08-modo-leggero.md: si rifanno solo i codici cambiati (ognuno ricorda in data-k cosa mostra).
     Nel modo leggero si vede un gruppo di CODICI_PER_GRUPPO alla volta, con ◀ ▶ sopra e sotto. */
  function navGruppi(dove, g, gruppi, da, a, n) {
    var el = $(dove);
    var html = gruppi > 1 ? '<button type="button" data-gruppo="-1"' + (g === 0 ? ' disabled' : '') + '>◀ Precedente</button>' +
      '<span class="stato">Codici ' + (da + 1) + '–' + a + ' di ' + n + '</span>' +
      '<button type="button" data-gruppo="1"' + (g === gruppi - 1 ? ' disabled' : '') + '>Successivo ▶</button>' : '';
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; el.hidden = !html; }
  }
  /* docs/2026-12-08-codici-solo-quando-servono.md: i codici stanno in pezzi da CODICI_PER_GRUPPO (i gruppi del modo
     leggero). Si riempiono solo i pezzi vicini allo schermo (entro uno schermo sopra o sotto); gli altri restano vuoti,
     alti come se fossero pieni, così la pagina non salta. Nel modo leggero c'è un pezzo solo, il gruppo aperto. */
  var guardaPezzi = null;    // IntersectionObserver dei pezzi (null: il browser non lo ha, si disegna tutto)
  var stampa = false;        // durante la stampa tutti i pezzi pieni
  var misuraBarre = { chiave: '', largCella: 0, altRiga: 0, colonne: 2 };
  function staccaPezzi() { if (guardaPezzi) guardaPezzi.disconnect(); }   // non resta collegato a pezzi tolti dalla pagina
  function svuotaBarre() {
    staccaPezzi();
    $('uscita-barre').innerHTML = '';
    daDisegnare.barre = true;
  }
  function mostraBarre() {
    var uscita = $('uscita-barre');
    if (!analisi.valido) { staccaPezzi(); uscita.innerHTML = messaggioNonPronto(); return; }
    var valori = analisi.valori, n = valori.length, tutti = stampa || !leggero(), g = 0, gruppi = 1;
    if (!tutti) {
      gruppi = Math.ceil(n / CODICI_PER_GRUPPO);
      g = stato.gruppoBarre = Math.min(Math.max(0, stato.gruppoBarre | 0), gruppi - 1);
    }
    var contenitore = $('pezzi-barre');
    if (!contenitore || contenitore.dataset.tutti !== String(tutti)) {   // primo disegno o cambio di modo
      staccaPezzi();
      uscita.innerHTML = '<div class="navigazione" id="nav-barre" hidden></div><div id="pezzi-barre" data-tutti="' + tutti + '"></div>' +
        '<div class="navigazione" id="nav-barre-sotto" hidden></div>';
      contenitore = $('pezzi-barre');
    }
    var da = g * CODICI_PER_GRUPPO, a = Math.min(n, da + CODICI_PER_GRUPPO);
    navGruppi('nav-barre', g, gruppi, da, a, n);
    navGruppi('nav-barre-sotto', g, gruppi, da, a, n);
    var colonne = schermoStretto() ? 1 : 2, largCella = Math.max(200, (uscita.clientWidth || 600) / colonne - 36);
    if (misuraBarre.chiave !== largCella + '|' + colonne) misuraBarre = { chiave: largCella + '|' + colonne, largCella: largCella, altRiga: 0, colonne: colonne };
    var pezzi = contenitore.children, quanti = tutti ? Math.ceil(n / CODICI_PER_GRUPPO) : 1;
    while (pezzi.length > quanti) { if (guardaPezzi) guardaPezzi.unobserve(contenitore.lastChild); contenitore.removeChild(contenitore.lastChild); }
    while (pezzi.length < quanti) {
      var nuovo = document.createElement('div');
      nuovo.className = 'griglia-barre';
      contenitore.appendChild(nuovo);
      if (guardaPezzi && tutti) guardaPezzi.observe(nuovo);
    }
    var sempre = !tutti || !guardaPezzi || stampa, nuovi = [];
    for (var p = 0; p < quanti; p++) {
      pezzi[p].dataset.pezzo = tutti ? p : g;
      if (!sempre && pezzi[p].dataset.vicino === undefined) { nuovi.push(pezzi[p]); disegnaPezzo(pezzi[p], false); }
    }
    /* pezzi nuovi: vicini o no si decide subito (l'osservatore risponde solo al prossimo fotogramma), dopo aver dato
       a tutti l'altezza da vuoti; poi l'osservatore corregge */
    var alto = window.innerHeight;
    nuovi.forEach(function (x) { var r = x.getBoundingClientRect(); x.dataset.vicino = r.bottom > -alto && r.top < 2 * alto ? '1' : ''; });
    // prima i pezzi pieni, che misurano l'altezza di una riga (cambia con la larghezza), poi quelli vuoti che la usano
    for (p = 0; p < quanti; p++) if (sempre || pezzi[p].dataset.vicino === '1') disegnaPezzo(pezzi[p], sempre);
    for (p = 0; p < quanti; p++) if (!sempre && pezzi[p].dataset.vicino !== '1') disegnaPezzo(pezzi[p], false);
  }
  /* Un pezzo: pieno se vicino allo schermo (o se "sempre"), altrimenti vuoto e alto come pieno. */
  function disegnaPezzo(pezzo, sempre) {
    var valori = analisi.valori, da = +pezzo.dataset.pezzo * CODICI_PER_GRUPPO, a = Math.min(valori.length, da + CODICI_PER_GRUPPO);
    var righe = Math.ceil((a - da) / misuraBarre.colonne);
    if (!sempre && pezzo.dataset.vicino !== '1') {
      if (pezzo.firstChild) pezzo.textContent = '';
      pezzo.style.height = righe * (misuraBarre.altRiga || 190) + 'px';
      return;
    }
    pezzo.style.height = '';
    var celle = pezzo.children;
    for (var i = da; i < a; i++) {
      var v = valori[i], modulo = moduloBarre(v.cifre, misuraBarre.largCella, 3);
      var k = i + '|' + v.tipo + v.coppia + '|' + v.cifre + '|' + v.display + '|' + modulo;
      var el = celle[i - da];
      if (!el) { el = document.createElement('div'); el.className = 'cella-barra'; pezzo.appendChild(el); }
      if (el.dataset.k === k) continue;
      el.dataset.k = k;
      el.dataset.indice = i;
      el.innerHTML = '<div class="etichetta">' + etichetta(v) + '</div>' +
        '<div class="cornice">' + Logica.code128Svg(v.cifre, modulo, 72) + '</div>' +
        '<div class="valore">' + (v.cifre.charAt(0) === '-' ? '⚠ ' : '') + esc(v.display) + '</div>' +
        '<div class="cifre">cifre: ' + esc(v.cifre) + '</div>';
    }
    while (celle.length > a - da) pezzo.removeChild(pezzo.lastChild);
    // altezza di una riga di codici, dal primo pezzo pieno visibile: serve ai pezzi vuoti
    if (!misuraBarre.altRiga && righe && pezzo.offsetHeight) misuraBarre.altRiga = pezzo.offsetHeight / righe;
  }
  function osservaCodici() {
    if (!window.IntersectionObserver) return;
    new IntersectionObserver(function (voci) {
      if (voci[voci.length - 1].isIntersecting) disegnaSchedaAperta();
    }, { rootMargin: '100% 0px' }).observe($('sez-codici'));
    guardaPezzi = new IntersectionObserver(function (voci) {
      voci.forEach(function (v) {
        var vicino = v.isIntersecting ? '1' : '';
        if (v.target.dataset.vicino === vicino) return;
        v.target.dataset.vicino = vicino;
        // valori cambiati nel frattempo o Impostazioni aperte: ci pensa il ridisegno della scheda
        if (!daDisegnare.barre && analisi.valido && !inImpostazioni() && v.target.parentNode) disegnaPezzo(v.target, false);
      });
    }, { rootMargin: '100% 0px' });
    /* in stampa (solo dal file sul PC) tutti i codici */
    window.addEventListener('beforeprint', function () {
      stampa = true;
      if (stato.scheda === 'barre' && analisi.valido) { daDisegnare.barre = false; mostraBarre(); }
    });
    window.addEventListener('afterprint', function () {
      stampa = false;
      if (stato.scheda === 'barre') { svuotaBarre(); disegnaSchedaAperta(); }
    });
  }
  function spostaGruppo(d, sotto) {
    stato.gruppoBarre += d;
    mostraBarre();
    salva();
    if (sotto) { var n = $('nav-barre'); if (n && !n.hidden) n.scrollIntoView(); }   // dal fondo si torna al primo codice del gruppo
  }

  function latoQR() {
    var larg = $('uscita-qr').clientWidth || $('sez-codici').clientWidth - 40 || 380;
    return Math.max(220, Math.min(380, larg - 12));
  }

  function mostraQR() {
    var uscita = $('uscita-qr');
    if (!analisi.valido) { uscita.innerHTML = messaggioNonPronto(); uscita.dataset.html = ''; return; }
    stato.blocco = Math.min(Math.max(0, stato.blocco), blocchi.length - 1);
    var b = blocchi[stato.blocco];
    var righe = [];
    for (var i = 0; i < b.valori.length; i += 2) {
      var a = b.valori[i], h2 = b.valori[i + 1];
      righe.push('<tr><td>' + a.coppia + '</td><td>' + esc(a.display) + '</td><td>' + (h2 ? esc(h2.display) : '') + '</td></tr>');
    }
    var grezzo = b.testo.split(Logica.CR).map(esc).join('<b>⏎</b>');
    var html =
      '<div class="navigazione">' +
      '<button type="button" id="qr-prec"' + (stato.blocco === 0 ? ' disabled' : '') + '>◀ Precedente</button>' +
      '<span class="stato" id="qr-stato">Blocco ' + (stato.blocco + 1) + ' di ' + blocchi.length + '</span>' +
      '<button type="button" id="qr-succ"' + (stato.blocco === blocchi.length - 1 ? ' disabled' : '') + '>Successivo ▶</button></div>' +
      '<div class="info-blocco">Prima di leggere, in macchina mettiti sul campo <b>' + esc(b.iniziaCon) + '</b>. ' +
      'Questo blocco contiene le coppie da <b>' + b.primaCoppia + '</b> a <b>' + b.ultimaCoppia + '</b>.</div>' +
      '<div class="area-qr"><div class="cornice" id="qr-codice">' + Logica.qrSvg(qrcode, b.testo, latoQR()) + '</div></div>' +
      '<div class="contenuto-qr"><table><thead><tr><th>Coppia</th><th>Grado</th><th>Dato</th></tr></thead><tbody>' + righe.join('') + '</tbody></table>' +
      '<div class="grezzo" title="Contenuto del QR: ⏎ = INVIO">' + grezzo + '</div></div>';
    /* ridisegna solo se cambia (il ridimensionamento della finestra lo richiama anche senza modifiche) */
    if (uscita.dataset.html === html) return;
    uscita.innerHTML = html;
    uscita.dataset.html = html;
    $('qr-prec').onclick = function () { stato.blocco--; mostraQR(); salva(); };
    $('qr-succ').onclick = function () { stato.blocco++; mostraQR(); salva(); };
  }

  function mostraScheda() {
    ['barre', 'qr', 'chiavetta'].forEach(function (s) {
      $('tab-' + s).setAttribute('aria-selected', String(stato.scheda === s));
      $('pannello-' + s).hidden = stato.scheda !== s;
    });
    // chiusa la scheda, codici a barre e QR si tolgono dalla pagina e si ridisegnano quando si riapre
    if (stato.scheda !== 'barre' && $('uscita-barre').firstChild) svuotaBarre();
    if (stato.scheda !== 'qr' && $('uscita-qr').firstChild) { $('uscita-qr').innerHTML = ''; $('uscita-qr').dataset.html = ''; daDisegnare.qr = true; }
    disegnaSchedaAperta();   // la scheda appena aperta, se è rimasta indietro
  }

  /* ---------- lettura uno alla volta ---------- */
  var wakeLock = null;
  function tieniAcceso() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; }).catch(function () {});
      }
    } catch (e) {}
  }
  /* "Uno alla volta" e "Confronta con la macchina": finestra sopra la pagina, che non scorre, e schermo acceso. */
  function apriFinestra(id) {
    $(id).hidden = false;
    document.body.style.overflow = 'hidden';
    tieniAcceso();
  }
  function chiudiFinestra(id) {
    $(id).hidden = true;
    document.body.style.overflow = '';
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
  }
  function apriLettura() {
    if (!analisi.valido) return;
    apriFinestra('lettura');
    mostraLettura();
    $('lettura-succ').focus();
  }
  function chiudiLettura() {
    chiudiFinestra('lettura');
    $('btn-lettura').focus();
  }
  function mostraLettura() {
    var valori = analisi.valido ? analisi.valori : [];
    if (!valori.length) { chiudiLettura(); return; }
    stato.lettura = Math.min(Math.max(0, stato.lettura | 0), valori.length - 1);
    var v = valori[stato.lettura];
    var centro = $('lettura-centro');
    var larg = Math.min(centro.clientWidth || window.innerWidth - 32, 900) - 24;
    var alt = Math.max(90, Math.min(200, Math.round(window.innerHeight * 0.22)));
    var html =
      '<div class="etichetta" id="lettura-etichetta">' + etichetta(v) + '</div>' +
      '<div class="cornice" id="lettura-codice">' + Logica.code128Svg(v.cifre, moduloBarre(v.cifre, larg, 6), alt) + '</div>' +
      '<div class="valore">' + (v.cifre.charAt(0) === '-' ? '⚠ ' : '') + esc(v.display) + '</div>' +
      '<div class="cifre">cifre: ' + esc(v.cifre) + '</div>';
    // solo se cambia: ridisegnare lo stesso codice mentre il lettore lo inquadra lo fa sfarfallare
    if (centro.dataset.html !== html) { centro.innerHTML = html; centro.dataset.html = html; }
    $('lettura-avanzamento').textContent = (stato.lettura + 1) + ' di ' + valori.length;
    $('lettura-progresso').style.width = ((stato.lettura + 1) / valori.length * 100) + '%';
    $('lettura-prec').disabled = stato.lettura === 0;
    $('lettura-succ').disabled = stato.lettura === valori.length - 1;
  }
  function spostaLettura(d) {
    var n = analisi.valido ? analisi.valori.length : 0;
    var nuovo = Math.min(Math.max(0, stato.lettura + d), n - 1);
    if (nuovo === stato.lettura) return;
    stato.lettura = nuovo;
    mostraLettura();
    salva();
  }

  /* ---------- confronta con la macchina (docs/2026-11-18-offline-liste-avvisi.md) ---------- */
  /* Spunte delle coppie controllate: restano finché i valori non cambiano ("firma" = cifre di tutti i valori). */
  var spunte = { firma: '', fatte: {} };
  function firmaValori() { return analisi.valido ? analisi.valori.map(function (v) { return v.cifre; }).join(' ') : ''; }
  function apriVerifica() {
    if (!analisi.valido) return;
    apriFinestra('verifica');
    mostraVerifica();
    $('verifica-chiudi').focus();
  }
  function chiudiVerifica() {
    chiudiFinestra('verifica');
    var b = $('btn-verifica');
    if (b) b.focus();
  }
  function mostraVerifica() {
    if (!analisi.valido) { chiudiVerifica(); return; }
    var firma = firmaValori();
    if (firma !== spunte.firma) spunte = { firma: firma, fatte: {} };
    var segni = segniAvvisi(), n = analisi.celle.length, fatte = 0, h = [];
    for (var i = 0; i < n; i++) {
      var note = (segni[i + ',0'] || []).concat(segni[i + ',1'] || []).filter(function (x, k, a) { return a.indexOf(x) === k; });
      var si = !!spunte.fatte[i];
      if (si) fatte++;
      var rip = !!analisi.celle[i][1].divisione;   // dato riempito dalla divisione: sul foglio non è scritto
      h.push('<li><button type="button" class="riga-verifica' + (note.length ? ' avviso' : '') + '" data-i="' + i + '" aria-pressed="' + si + '"' +
        ' aria-label="Coppia ' + (i + 1) + ': grado ' + esc(analisi.celle[i][0].display) + ', dato ' + esc(analisi.celle[i][1].display) +
        (rip ? ' ripetuto dalla divisione' : '') + (note.length ? ', da controllare' : '') + '">' +
        '<span class="n">' + (i + 1) + '</span><span class="val">' + esc(analisi.celle[i][0].display) + '</span><span class="val">' + esc(analisi.celle[i][1].display) +
        (rip ? ' <span class="rip" aria-hidden="true">↻</span>' : '') + '</span>' +
        '<span class="spunta" aria-hidden="true">' + (si ? '✓' : '') + '</span>' +
        (note.length ? '<span class="nota-avviso">⚠ ' + esc(note.join(' · ')) + '</span>' : '') + '</button></li>');
    }
    var elenco = $('verifica-elenco'), html = h.join('');
    if (elenco.dataset.html !== html) { elenco.innerHTML = html; elenco.dataset.html = html; }
    $('verifica-conto').textContent = fatte + ' di ' + n + (n === 1 ? ' controllata' : ' controllate');
  }

  function plurale(n, uno, tanti) { return n + ' ' + (n === 1 ? uno : tanti); }

  /* ---------- senza rete (service worker, solo dal sito) ---------- */
  function registraSenzaRete() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    function registra() { navigator.serviceWorker.register('sw.js').catch(function () {}); }
    if (document.readyState === 'complete') registra(); else window.addEventListener('load', registra);
    navigator.serviceWorker.ready.then(function () {
      $('stato-offline').textContent = 'Funziona anche senza rete.';
    }).catch(function () {});
  }

  /* ---------- prova lettore ---------- */
  function aggiornaConfronto() {
    var sel = $('confronto'), opz = [];
    if (analisi.valido) {
      opz.push(['tutti', 'Tutti i valori in ordine (' + analisi.valori.length + ')']);
      blocchi.forEach(function (b, i) {
        opz.push(['b' + i, 'Blocco QR ' + (i + 1) + ' (coppie ' + b.primaCoppia + '–' + b.ultimaCoppia + ')']);
      });
    }
    if (!opz.some(function (o) { return o[0] === stato.confronto; })) stato.confronto = 'tutti';
    sel.innerHTML = opz.map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === stato.confronto ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
    sel.disabled = !analisi.valido;
    $('prova-scelte').hidden = !analisi.valido; // senza valori corretti la tendina sarebbe vuota
    valutaProva();
  }

  function attesiProva() {
    if (!analisi.valido) return [];
    var lista = stato.confronto === 'tutti' ? analisi.valori : blocchi[parseInt(stato.confronto.slice(1), 10)].valori;
    return lista.map(function (v) { return v.cifre; });
  }

  function visibile(s) {
    return esc(s).replace(/ /g, '␣');
  }

  function valutaProva() {
    var testo = $('prova').value, out = $('esito-prova');
    if (!analisi.valido) { out.innerHTML = '<div class="messaggio avviso">Prima completa e correggi i valori nella sezione 1.</div>'; return; }
    if (!testo) { out.innerHTML = ''; return; }
    var r = Logica.confronta(testo, attesiProva());
    var h = '';
    if (r.tuttoOk) {
      h += '<div class="messaggio ok">Tutto corretto: ' + r.corretti + ' valori su ' + r.attesi + ' arrivati esattamente come attesi.</div>';
    } else if (!r.problemi.length && !r.suggerimenti.length) {
      h += '<div class="messaggio ok">Finora corretti: ' + r.corretti + ' di ' + r.attesi + '. Continua a leggere (mancano ' + r.mancanti + ').</div>';
    } else {
      h += '<div class="messaggio errore"><b>Differenze trovate</b> (corretti ' + r.corretti + ' di ' + r.attesi + ')<ul>' +
        r.problemi.slice(0, 12).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') +
        (r.problemi.length > 12 ? '<li>… e altre ' + (r.problemi.length - 12) + '</li>' : '') + '</ul></div>';
    }
    if (r.suggerimenti.length) {
      h += '<div class="messaggio avviso"><b>Cosa controllare</b><ul>' +
        r.suggerimenti.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';
    }
    if (r.esiti.length) {
      h += '<div class="contenitore-esiti"><table class="esiti"><thead><tr><th>N°</th><th>Atteso</th><th>Ricevuto</th><th>Esito</th></tr></thead><tbody>' +
        r.esiti.map(function (e) {
          return '<tr class="' + (e.esito === 'ok' ? 'ok' : 'ko') + '"><td>' + e.n + '</td><td class="vis">' + visibile(e.atteso) +
            '</td><td class="vis">' + visibile(e.ricevuto) + '</td><td>' + e.esito + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    out.innerHTML = h;
  }

  /* Lista aperta (app-liste.js): valori, modo e decimali nella tabella. */
  function apriNellaTabella(l) {
    stato.righe = l.righe.map(function (r) { return [r[0], r[1]]; });
    if (!stato.righe.length) stato.righe.push(['', '']);
    stato.modo = l.modo; stato.decGra = l.decGra; stato.decDat = l.decDat;
    stato.blocco = 0; stato.lettura = 0; stato.gruppoBarre = 0;
    avvisoTabella = '';
    applicaImpostazioni();
    costruisciTabella();
    aggiorna();
  }

  /* ---------- incolla da Excel ---------- */
  function incolla(r0, c0, testo) {
    var righe = testo.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(function (l) { return l.split('\t'); });
    avvisoTabella = '';
    if (r0 + righe.length > MAX_RIGHE) {
      avvisoTabella = 'Incollate solo le prime ' + (MAX_RIGHE - r0) + ' righe su ' + righe.length + ': il massimo è ' + MAX_RIGHE + ' righe.';
      righe = righe.slice(0, MAX_RIGHE - r0);
    }
    while (stato.righe.length < r0 + righe.length) stato.righe.push(['', '']);
    righe.forEach(function (celle, k) {
      for (var j = 0; j < celle.length && c0 + j < 2; j++) stato.righe[r0 + k][c0 + j] = celle[j].trim();
    });
    costruisciTabella();
    aggiorna();
    vai(Math.min(r0 + righe.length, stato.righe.length - 1), 0);
  }

  /* ---------- barra in basso (telefono) ---------- */
  var cellaAttiva = null;
  function aggiornaBarraMobile() {
    $('barra-mobile').hidden = !((cellaAttiva || dettatura.inAscolto()) && schermoStretto() && $('impostazioni').hidden);
    posizionaBarra();
  }

  /* La tastiera del telefono copre il fondo della pagina senza farle spazio: la barra sale sopra la
     tastiera, cioè al fondo della parte visibile (visualViewport). Senza visualViewport resta in fondo. */
  function spazioSotto() {
    var vv = window.visualViewport;
    if (!vv) return 0;
    return Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height));
  }
  function posizionaBarra() {
    var b = $('barra-mobile');
    var s = b.hidden ? 0 : spazioSotto();
    b.style.bottom = s ? s + 'px' : '';
  }

  /* La tastiera è aperta? Si confronta l'altezza visibile con la più grande vista con questa larghezza
     (così funziona sia se la tastiera copre la pagina sia se la accorcia). Senza visualViewport: come oggi. */
  var schermoPieno = { w: 0, h: 0 };
  /* Si misura anche all'avvio e a ogni cambio di misura (docs/2026-12-06-tastiera-tablet.md): sui browser
     vecchi la tastiera accorcia anche la pagina, e misurando solo al tocco l'altezza piena non si vedrebbe mai. */
  function misuraSchermo() {
    var vv = window.visualViewport;
    var h = vv ? vv.height * (vv.scale || 1) : window.innerHeight;
    if (window.innerWidth !== schermoPieno.w) schermoPieno = { w: window.innerWidth, h: 0 };
    schermoPieno.h = Math.max(schermoPieno.h, window.innerHeight, h);
    return h;
  }
  function tastieraAperta() {
    if (tastieraNascosta) return false;
    if (!window.visualViewport) return true;
    var h = misuraSchermo();
    return schermoPieno.h - h > 120;
  }
  /* Tablet tenuto in verticale: lato corto dello schermo di almeno 600 px (come Android) e più alto che largo.
     Lì la tastiera si apre al primo tocco su una casella. */
  function tabletVerticale() {
    var s = window.screen;
    if (!touch || !s || Math.min(s.width, s.height) < 600) return false;
    misuraSchermo();
    return schermoPieno.h > window.innerWidth;
  }
  /* Tastiera chiusa: durante la dettatura e con Avanti / Indietro se era già chiusa. */
  function nascondiTastiera() {
    if (!tastieraNascosta) { tastieraNascosta = true; aggiornaModoInput(); }
  }
  /* Avanti / Indietro della barra e tocco su un'altra casella: la tastiera resta com'era. */
  function mantieniTastiera() {
    if (touch && !tastieraAperta()) nascondiTastiera();
  }

  /* ---------- eventi ---------- */
  function collega() {
    var corpo = $('corpo-tabella');

    corpo.addEventListener('input', function (e) {
      var t = e.target;
      if (!t.dataset || t.dataset.r === undefined) return;
      stato.righe[+t.dataset.r][+t.dataset.c] = t.value;
      aggiorna(true);
    });
    // il salvataggio raggruppato si fa subito quando la pagina si nasconde (altra app, altra scheda) o si chiude
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') salvaSeInAttesa(); });
    window.addEventListener('pagehide', salvaSeInAttesa);

    corpo.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t.dataset.r === undefined) return;
      var r = +t.dataset.r, c = +t.dataset.c;
      if (e.key === 'Enter') {
        e.preventDefault(); avanti(r, c);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault(); giu(r, c);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault(); su(r, c);
      }
    });

    /* Tocco su una casella (docs/2026-11-22-barra-telefono-e-tastiera.md): sulla casella già scelta apre la
       tastiera per scrivere a mano; su un'altra la sceglie e lascia la tastiera com'era. Durante l'ascolto
       continuo resta chiusa. Con il mouse non cambia niente. */
    var apriAlClic = null;
    corpo.addEventListener('pointerdown', function (e) {
      var t = e.target;
      if (e.pointerType === 'mouse' || !t.dataset || t.dataset.r === undefined) return;
      if (document.activeElement === t) {
        if (tastieraNascosta && !dettatura.inAscolto()) { tastieraNascosta = false; aggiornaModoInput(); apriAlClic = t; }
      } else if (tastieraNascosta && !dettatura.inAscolto() && tabletVerticale()) {
        tastieraNascosta = false; aggiornaModoInput();   // il fuoco arriva dopo: la tastiera si apre già così
      } else {
        mantieniTastiera();
      }
    });
    /* La tastiera si apre quando una casella riceve il fuoco: si ridà il fuoco alla casella già scelta. */
    corpo.addEventListener('click', function (e) {
      if (apriAlClic && e.target === apriAlClic) { var t = apriAlClic; t.blur(); t.focus(); }
      apriAlClic = null;
    });
    misuraSchermo();
    window.addEventListener('resize', misuraSchermo);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () { misuraSchermo(); posizionaBarra(); });
      window.visualViewport.addEventListener('scroll', posizionaBarra);
    }

    corpo.addEventListener('focusin', function (e) {
      if (e.target.dataset && e.target.dataset.r !== undefined) {
        cellaAttiva = { r: +e.target.dataset.r, c: +e.target.dataset.c };
        e.target.select();
        aggiornaBarraMobile();
      }
    });
    corpo.addEventListener('focusout', function () {
      setTimeout(function () {
        var a = document.activeElement;
        if (!(a && a.dataset && a.dataset.r !== undefined && corpo.contains(a))) { cellaAttiva = null; aggiornaBarraMobile(); }
      }, 0);
    });

    corpo.addEventListener('paste', function (e) {
      var t = e.target;
      if (t.dataset.r === undefined) return;
      var testo = (e.clipboardData || window.clipboardData).getData('text');
      if (!/[\t\n\r]/.test(testo)) return; // incolla normale
      e.preventDefault();
      incolla(+t.dataset.r, +t.dataset.c, testo);
    });

    /* I pulsanti della barra non devono togliere il fuoco alla casella (la tastiera resta aperta). */
    ['mob-indietro', 'mob-su', 'mob-giu', 'mob-segno', 'mob-avanti'].forEach(function (id) {
      $(id).addEventListener('pointerdown', function (e) { e.preventDefault(); });
      $(id).addEventListener('mousedown', function (e) { e.preventDefault(); });
    });
    [['mob-avanti', avanti], ['mob-indietro', indietro], ['mob-su', su], ['mob-giu', giu]].forEach(function (t) {
      $(t[0]).addEventListener('click', function () { if (cellaAttiva) { mantieniTastiera(); t[1](cellaAttiva.r, cellaAttiva.c); } });
    });
    $('mob-segno').addEventListener('click', function () { if (cellaAttiva) cambiaSegno(cellaAttiva.r, cellaAttiva.c); });

    $('riepilogo').addEventListener('click', function (e) {
      if (e.target.closest('#btn-verifica')) { apriVerifica(); return; }
      var a = e.target.closest('[data-vai]');
      if (!a) return;
      e.preventDefault();
      var p = a.dataset.vai.split(',');
      vai(+p[0], +p[1]);
    });

    document.querySelectorAll('input[name=modo]').forEach(function (r) {
      r.addEventListener('change', function () { stato.modo = r.value; costruisciTabella(); aggiorna(); });
    });
    $('dec-gra').addEventListener('change', function () { cambiaDecimali(0, this); });
    $('dec-dat').addEventListener('change', function () { cambiaDecimali(1, this); });
    $('barra-segno').addEventListener('change', function () {
      stato.barraSegno = this.checked; $('mob-segno').hidden = !this.checked; salva();
    });
    $('btn-svuota').addEventListener('click', function () {
      chiedi('Cancellare tutti i valori della tabella?\nLe impostazioni restano.', 'Svuota').then(function (si) {
        if (!si) return;
        stato.righe = statoIniziale().righe;   // di nuovo le righe vuote iniziali
        stato.listaNome = '';   // la lista resta salvata: si chiude soltanto
        listeSalvate.scriviNome('');
        stato.blocco = 0;
        stato.gruppoBarre = 0;
        stato.lettura = 0;
        avvisoTabella = '';
        $('prova').value = '';
        costruisciTabella();
        aggiorna();
      });
    });

    $('btn-tema').addEventListener('click', function () {
      stato.tema = stato.tema === 'chiaro' ? 'scuro' : 'chiaro';
      applicaTema();
      salva();
    });

    $('btn-impostazioni').addEventListener('click', function () { if (inImpostazioni()) chiudiImpostazioni(); else apriImpostazioni(); });
    $('imp-torna').addEventListener('click', chiudiImpostazioni);
    window.addEventListener('scroll', ricordaScorrimento, { passive: true });
    window.addEventListener('hashchange', function () {
      // entrando dalla pagina dei valori c'è un passo nella cronologia: "Torna ai valori" fa Indietro
      if (inImpostazioni() && $('impostazioni').hidden) apertaDaQui = true;
      else if (!inImpostazioni()) apertaDaQui = false;
      mostraVista();
    });

    document.querySelectorAll('.schede button').forEach(function (b) {
      b.addEventListener('click', function () { stato.scheda = b.dataset.scheda; mostraScheda(); salva(); });
    });
    /* link che aprono una scheda (il link porta già alla sezione) */
    document.querySelectorAll('[data-apri-scheda]').forEach(function (a) {
      a.addEventListener('click', function () { stato.scheda = a.dataset.apriScheda; mostraScheda(); salva(); });
    });
    /* La stampa funziona solo aprendo il file dal PC (nella pagina pubblicata è bloccata). */
    if (location.protocol === 'file:') $('btn-stampa').hidden = false;
    $('btn-stampa').addEventListener('click', function () { window.print(); });

    chiavetta.collega();

    $('coppie-blocco').addEventListener('change', function () {
      var primaCoppia = blocchi[stato.blocco] ? blocchi[stato.blocco].primaCoppia : 1;
      stato.coppieBlocco = intero(this.value, 1, 100, 10);
      stato.blocco = Math.floor((primaCoppia - 1) / stato.coppieBlocco);
      aggiorna();
    });
    $('invio-finale').addEventListener('change', function () { stato.invioFinale = this.checked; aggiorna(); });
    $('leggero').addEventListener('change', function () {
      stato.leggero = this.value; salva(); applicaLeggero();
      svuotaBarre();   // si ridisegnano tornando ai valori
    });
    $('uscita-barre').addEventListener('click', function (e) {
      var b = e.target.closest('[data-gruppo]');
      if (b && !b.disabled) spostaGruppo(+b.dataset.gruppo, !!b.closest('#nav-barre-sotto'));
    });

    /* lettura uno alla volta */
    $('btn-lettura').addEventListener('click', apriLettura);
    $('lettura-chiudi').addEventListener('click', chiudiLettura);
    $('lettura-prec').addEventListener('click', function () { spostaLettura(-1); });
    $('lettura-succ').addEventListener('click', function () { spostaLettura(1); });
    $('lettura').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); spostaLettura(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); spostaLettura(-1); }
      else if (e.key === 'Escape') chiudiLettura();
    });
    var inizioTocco = null;
    $('lettura').addEventListener('touchstart', function (e) {
      inizioTocco = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    $('lettura').addEventListener('touchend', function (e) {
      if (!inizioTocco) return;
      var t = e.changedTouches[0], dx = t.clientX - inizioTocco.x, dy = t.clientY - inizioTocco.y;
      inizioTocco = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) spostaLettura(dx < 0 ? 1 : -1);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && (!$('lettura').hidden || !$('verifica').hidden)) tieniAcceso();
    });

    /* confronta con la macchina */
    $('verifica-chiudi').addEventListener('click', chiudiVerifica);
    $('verifica-azzera').addEventListener('click', function () { spunte.fatte = {}; mostraVerifica(); });
    $('verifica-elenco').addEventListener('click', function (e) {
      var b = e.target.closest('[data-i]');
      if (!b) return;
      var i = +b.dataset.i;
      if (spunte.fatte[i]) delete spunte.fatte[i]; else spunte.fatte[i] = true;
      mostraVerifica();
      var dopo = $('verifica-elenco').querySelector('[data-i="' + i + '"]');
      if (dopo) dopo.focus();
    });
    $('verifica').addEventListener('keydown', function (e) { if (e.key === 'Escape') chiudiVerifica(); });

    listeSalvate.collega();

    var timerRidim = null;
    window.addEventListener('resize', function () {
      clearTimeout(timerRidim);
      timerRidim = setTimeout(function () {
        daDisegnare.barre = daDisegnare.qr = true;   // la larghezza dei codici dipende dalla finestra
        disegnaSchedaAperta(); aggiornaBarraMobile();
        listeSalvate.ridisegnaNome();
        if (!$('lettura').hidden) mostraLettura();
      }, 150);
    });

    $('confronto').addEventListener('change', function () { stato.confronto = this.value; valutaProva(); salva(); });
    var prova = $('prova');
    prova.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') { // il lettore potrebbe inviare TAB: lo teniamo nella casella per segnalarlo
        e.preventDefault();
        var s = prova.selectionStart;
        prova.value = prova.value.slice(0, s) + '\t' + prova.value.slice(prova.selectionEnd);
        prova.selectionStart = prova.selectionEnd = s + 1;
        valutaProva();
      }
    });
    prova.addEventListener('input', valutaProva);
    $('btn-svuota-prova').addEventListener('click', function () { prova.value = ''; valutaProva(); prova.focus(); });
  }

  function applicaImpostazioni() {
    document.querySelectorAll('input[name=modo]').forEach(function (r) { r.checked = r.value === stato.modo; });
    $('dec-gra').value = stato.decGra;
    $('dec-dat').value = stato.decDat;
    var sel = $('coppie-blocco');
    if (!Array.prototype.some.call(sel.options, function (o) { return +o.value === stato.coppieBlocco; })) {
      var o = document.createElement('option'); o.value = o.textContent = stato.coppieBlocco; sel.appendChild(o);
    }
    sel.value = String(stato.coppieBlocco);
    $('invio-finale').checked = !!stato.invioFinale;
    $('barra-segno').checked = !!stato.barraSegno;
    $('mob-segno').hidden = !stato.barraSegno;
    $('programma').value = stato.programma;
    $('aggiunta-testa').value = stato.aggiuntaTesta;
    listeSalvate.aggiornaAggiunta();
    chiavetta.applicaImpostazioni();
    applicaTema();
    applicaLeggero();
  }

  carica();
  applicaImpostazioni();
  costruisciTabella();
  collega();
  dettatura.collega();
  aggiorna();
  mostraScheda();
  mostraVista();
  osservaCodici();
  registraSenzaRete();
})();
