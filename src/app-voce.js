/* Dettatura (docs/2026-12-08-divisione-app.md): il pulsante del microfono sul PC e nella barra del telefono, i modi
   "tieni premuto" e "più valori", la casella dove va il valore, i comandi detti e la preparazione all'apertura.
   Il motore è in voce.js (Vosk), le parole diventano valori in dettato.js.
   app.js la crea con AppVoce.crea(ctx):
   ctx = { stato(), analisi(), cellaAttiva(), vai, avanti, indietro, cella, aggiorna(), salva(), chiedi(testo, etichettaSi),
           leggero(), nascondiTastiera(), aggiornaBarraMobile(), $, esc, MAX_RIGHE } */
var AppVoce = (function () {
  'use strict';

  function crea(ctx) {
    var $ = ctx.$, esc = ctx.esc;
    function stato() { return ctx.stato(); }

    var motore = null, statoVoce = 'spento'; // spento | caricamento | pronto | ascolto
    var ascoltoContinuo = false, tastoPremuto = false, bufferAvanti = '', appenaScritto = false;
    var ultimaDettata = null, ultimiValori = [], timerSilenzio = null, avvisoLentezza = false;
    var preparazione = null;   // preparazione del motore in corso (Promise<boolean>)
    var attesaTocco = false;   // un tocco del microfono aspetta la fine della preparazione
    // il microfono piccolo dentro il testo dei messaggi: lo stesso disegno della guida, preso dal template
    var ICONA_MICROFONO = (document.querySelector('#sez-guida .icona-testo') || { outerHTML: '' }).outerHTML;
    var MSG_PREPARA = 'Preparazione della dettatura…';
    var SEPARATORI = ['avanti', 'poi', 'prossimo'];

    /* Nel modo leggero la dettatura non c'è: il modello occupa circa 91 MB (docs/2026-12-08-modo-leggero.md). */
    function voceAttiva() { return Voce.disponibile() && !ctx.leggero(); }
    function mostraVoce() {
      var si = voceAttiva();
      if (!si) { if (ascoltoContinuo) fermaContinuo(''); else if (tastoPremuto) finisciPremi(); }
      $('voce').hidden = $('voce-impostazioni').hidden = $('mob-voce').hidden = !si;
    }
    function mostraStatoVoce(html) { $('voce-stato').innerHTML = html; }
    function aggiornaPulsanteVoce() {
      var t = $('btn-voce-testo'), ascolto = statoVoce === 'ascolto';
      [$('btn-voce'), $('mob-voce')].forEach(function (x) {
        x.classList.toggle('ascolto', ascolto);
        x.classList.toggle('caricamento', statoVoce === 'caricamento');
      });
      if (statoVoce === 'caricamento') t.textContent = 'Preparazione…';
      else if (ascolto) t.textContent = stato().voceModo === 'continuo' ? 'Ascolto… tocca per fermare' : 'Ascolto… lascia per finire';
      else t.textContent = stato().voceModo === 'continuo' ? 'Tocca per dettare' : 'Tieni premuto e parla';
      $('campo-separatore').hidden = stato().voceModo !== 'continuo';
    }

    /* Casella dove va il prossimo valore: quella attiva, altrimenti la prima vuota.
       Si salta il dato vuoto che riempie la divisione (c'è il grado e il primo dato). */
    function cellaDestinazione() {
      var attiva = ctx.cellaAttiva();
      if (attiva) return attiva;
      var conDivisione = !!(stato().righe[0] && stato().righe[0][1].trim());
      for (var i = 0; i < stato().righe.length; i++) for (var c = 0; c < 2; c++) {
        if (stato().righe[i][c].trim()) continue;
        if (c === 1 && i > 0 && conDivisione && stato().righe[i][0].trim()) continue;
        return { r: i, c: c };
      }
      return { r: stato().righe.length - 1, c: 1 };
    }
    function nomeCella(p) { return (p.c === 0 ? 'Grado ' : 'Dato ') + (p.r + 1); }

    function scriviValore(p, testo) {
      var el = ctx.cella(p.r, p.c);
      if (!el) return;
      el.value = testo;
      stato().righe[p.r][p.c] = testo;
      ctx.aggiorna();
      if (!testo) return;
      ultimaDettata = { r: p.r, c: p.c };
      var ant = ctx.analisi().celle[p.r] && ctx.analisi().celle[p.r][p.c];
      var esito = ant && ant.stato === 'ok' ? ' → in macchina ' + esc(ant.display)
        : (ant ? ' → <span class="non-capito">' + esc(ant.messaggio) + '</span>' : '');
      mostraStatoVoce('Capito: ' + esc(testo) + ' (' + nomeCella(p) + ')' + esito);
      ultimiValori.push('<b>' + esc(nomeCella(p)) + '</b>: ' + esc(testo));
      ultimiValori = ultimiValori.slice(-6);
      $('voce-ultimi').innerHTML = ultimiValori.join(' · ');
    }

    /* Passa alla casella successiva; in ascolto continuo si ferma dopo l'ultima casella della tabella. */
    /* Come Avanti; all'ultima casella aggiunge una riga, fino al massimo di righe. */
    function avantiDettato(p) {
      if (ascoltoContinuo && p.r >= ctx.MAX_RIGHE - 1 && p.c === 1) {
        fermaContinuo('Raggiunte ' + ctx.MAX_RIGHE + ' righe: dettatura finita.');
        return;
      }
      ctx.avanti(p.r, p.c);
    }

    /* Applica le azioni riconosciute.
       valoreAvanza: true = ogni valore passa da solo alla casella dopo (pausa, tieni premuto);
                     false = si passa solo con "avanti". */
    function applicaAzioni(azioni, valoreAvanza) {
      azioni.forEach(function (a) {
        var p = cellaDestinazione();
        if (a.tipo === 'valore') {
          ctx.vai(p.r, p.c);
          scriviValore(p, a.testo);
          if (valoreAvanza) avantiDettato(p);
          appenaScritto = valoreAvanza;
          return;
        }
        var dopoValore = appenaScritto;
        appenaScritto = false;
        if (a.tipo === 'ignoto') { mostraStatoVoce('<span class="non-capito">Non ho capito: «' + esc(a.parole) + '»</span>'); return; }
        if (a.tipo === 'riga') {
          if (a.n <= stato().righe.length) { ctx.vai(a.n - 1, 0); mostraStatoVoce('<span class="info">Riga ' + a.n + '</span>'); }
          else mostraStatoVoce('<span class="non-capito">La riga ' + a.n + ' non c\'è (righe: ' + stato().righe.length + ')</span>');
          return;
        }
        if (a.comando === 'avanti') {
          if (!dopoValore) { ctx.vai(p.r, p.c); avantiDettato(p); } // "avanti" subito dopo un valore che è già passato oltre: niente
        } else if (a.comando === 'indietro') {
          ctx.vai(p.r, p.c); ctx.indietro(p.r, p.c);
        } else if (a.comando === 'cancella') {
          ctx.vai(p.r, p.c); scriviValore(p, ''); mostraStatoVoce('<span class="info">' + nomeCella(p) + ' svuotata</span>');
        } else if (a.comando === 'correggi') {
          if (ultimaDettata) {
            var u = ultimaDettata;
            ctx.vai(u.r, u.c); scriviValore(u, '');
            mostraStatoVoce('<span class="info">' + nomeCella(u) + ' svuotata: ridetta il valore.</span>');
          }
        } else if (a.comando === 'stop') {
          fermaContinuo('Dettatura finita.');
        }
      });
    }

    /* Frase chiusa da Vosk (a ogni pausa) durante l'ascolto continuo. */
    function risultatoContinuo(testo) {
      riarmaSilenzio();
      if (stato().voceSeparatore !== 'avanti') { applicaAzioni(Dettato.interpreta(testo), true); return; }
      /* separatore "avanti": le parole si accumulano finché non si dice "avanti";
         i comandi (stop, correggi, indietro, cancella, riga) valgono subito. */
      var tok = (bufferAvanti + ' ' + testo).trim().split(/\s+/);
      var k = -1;
      tok.forEach(function (t, i) { if (SEPARATORI.indexOf(t) >= 0) k = i; });
      var pronte = k >= 0 ? tok.slice(0, k + 1) : [];
      var resto = tok.slice(k + 1);
      var azioniResto = Dettato.interpreta(resto.join(' '));
      var comandoSubito = azioniResto.some(function (a) { return a.tipo === 'riga' || a.tipo === 'comando'; });
      if (comandoSubito) { pronte = tok; resto = []; }
      bufferAvanti = resto.join(' ');
      if (pronte.length) applicaAzioni(Dettato.interpreta(pronte.join(' ')), false);
      if (bufferAvanti) {
        var v = azioniResto.filter(function (a) { return a.tipo === 'valore'; }).pop();
        mostraStatoVoce(v ? 'In attesa di «avanti»: ' + esc(v.testo) + ' (' + nomeCella(cellaDestinazione()) + ')'
          : '<span class="provvisorio">' + esc(bufferAvanti) + '…</span>');
      }
    }

    function riarmaSilenzio() {
      clearTimeout(timerSilenzio);
      if (ascoltoContinuo) timerSilenzio = setTimeout(function () { fermaContinuo('Fermata dopo 30 secondi senza parlare.'); }, 30000);
    }

    function parziale(testo) {
      riarmaSilenzio();
      mostraStatoVoce('<span class="provvisorio">' + esc((bufferAvanti ? bufferAvanti + ' ' : '') + testo) + '…</span>');
    }

    /* Prepara il motore; la prima volta chiede di scaricare il modello. Restituisce true se è pronto.
       silenzioso: preparazione all'apertura (docs/2026-11-19-dettatura-pronta.md): solo con il modello già
       nel dispositivo, senza domande né errori a schermo. Un tocco durante la preparazione aspetta la stessa;
       se quella silenziosa non riesce, il tocco riprova mostrando l'errore. */
    function preparaVoce(silenzioso) {
      if (statoVoce === 'pronto' || statoVoce === 'ascolto') return Promise.resolve(true);
      if (preparazione) {
        var eraSilenziosa = preparazione.silenziosa;
        return preparazione.then(function (ok) { return ok || silenzioso || !eraSilenziosa ? ok : preparaVoce(false); });
      }
      var mio = function () { return !$('voce-stato').textContent || $('voce-stato').textContent === MSG_PREPARA; };
      var p = Voce.modelloScaricato().then(function (gia) {
        if (gia) return true;
        return silenzioso ? false : ctx.chiedi('Scaricare il riconoscimento vocale?\nCirca 50 MB, una volta sola: poi resta in questo dispositivo.', 'Scarica');
      }).then(function (si) {
        if (!si) return false;
        motore = motore || Voce.creaMotore();
        statoVoce = 'caricamento'; aggiornaPulsanteVoce();
        if (silenzioso && mio()) mostraStatoVoce('<span class="info">' + MSG_PREPARA + '</span>');
        return motore.prepara(function (testo, frazione) {
          if (silenzioso) return;
          mostraStatoVoce('<span class="info">' + esc(testo) + '</span>' +
            (frazione !== undefined ? '<progress max="1" value="' + frazione + '"></progress>' : ''));
        }).then(function () {
          statoVoce = 'pronto'; aggiornaPulsanteVoce();
          if (!silenzioso) mostraStatoVoce('<span class="info">Riconoscimento pronto.</span>');
          else if (mio()) mostraStatoVoce('<span class="info">Dettatura pronta.</span>');
          return true;
        }, function (e) {
          statoVoce = 'spento'; aggiornaPulsanteVoce();
          if (!silenzioso) mostraStatoVoce('<span class="non-capito">Riconoscimento non disponibile: ' + esc(e && e.message || e) + '</span>');
          else if (mio()) mostraStatoVoce('');
          return false;
        });
      }).catch(function () { return false; });
      p.silenziosa = !!silenzioso;
      preparazione = p;
      p.then(function () { preparazione = null; }); // prima delle attese dei tocchi: chi riprova non la ritrova
      return p;
    }

    /* All'apertura della pagina, se il modello è già nel dispositivo e la pagina è in primo piano. */
    var preparazioneRimandata = false;
    function preparaInAnticipo() {
      if (!stato().vocePrepara || statoVoce !== 'spento' || preparazione || !voceAttiva()) return;
      if (document.visibilityState === 'hidden') { preparazioneRimandata = true; return; }
      preparazioneRimandata = false;
      preparaVoce(true);
    }

    function erroreMicrofono(e) {
      statoVoce = 'pronto'; ascoltoContinuo = false; tastoPremuto = false; aggiornaPulsanteVoce();
      mostraStatoVoce('<span class="non-capito">' + (e && e.name === 'NotAllowedError'
        ? 'Microfono non permesso: consentilo nelle impostazioni del sito.'
        : 'Microfono non disponibile: ' + esc(e && e.message || e)) + '</span>');
    }

    /* Modo "tieni premuto". */
    function iniziaPremi() {
      if (tastoPremuto || !voceAttiva()) return;
      tastoPremuto = true;
      ctx.nascondiTastiera();
      if (attesaTocco) return; // la preparazione in corso vedrà il tasto premuto
      attesaTocco = true;
      preparaVoce().then(function (pronto) {
        attesaTocco = false;
        if (!pronto) { tastoPremuto = false; return; }
        if (!tastoPremuto) { mostraStatoVoce('<span class="info">Pronto: tieni premuto ' + ICONA_MICROFONO + ' e parla.</span>'); return; }
        return motore.avvia({ onParziale: parziale, onRisultato: function () {} }).then(function () {
          statoVoce = 'ascolto'; aggiornaPulsanteVoce();
          if (!tastoPremuto) { tastoPremuto = true; finisciPremi(); return; }
          mostraStatoVoce('<span class="provvisorio">Parla…</span>');
        }, erroreMicrofono);
      });
    }
    function finisciPremi() {
      if (!tastoPremuto) return;
      tastoPremuto = false;
      if (statoVoce !== 'ascolto') return;
      motore.ferma().then(function (r) {
        statoVoce = 'pronto'; aggiornaPulsanteVoce();
        if (!avvisoLentezza && r.audioMs > 0 && r.ms > Math.max(1500, r.audioMs)) {
          avvisoLentezza = true;
          $('voce-ultimi').innerHTML = 'Riconoscimento lento: su Vanadium attiva "JavaScript JIT" per questo sito, nelle impostazioni del sito.';
        }
        if (!r.testo) { mostraStatoVoce('<span class="non-capito">Non ho sentito niente.</span>'); return; }
        appenaScritto = false;
        /* un valore solo per pressione: se se ne sentono di più non si scrive niente
           (docs/2026-11-22-un-valore-per-pressione.md) */
        var azioni = Dettato.interpreta(r.testo, { unValore: true });
        var valori = azioni.filter(function (a) { return a.tipo === 'valore'; });
        if (valori.length > 1) {
          mostraStatoVoce('<span class="non-capito">Ho sentito più numeri: ' +
            valori.map(function (a) { return esc(a.testo); }).join(' · ') + '. Ridetta il valore.</span>');
          return;
        }
        applicaAzioni(azioni, true);
      });
    }

    /* Modo "più valori". */
    function avviaContinuo() {
      if (!voceAttiva()) return;
      ctx.nascondiTastiera();
      if (attesaTocco) return;
      attesaTocco = true;
      preparaVoce().then(function (pronto) {
        attesaTocco = false;
        if (!pronto || ascoltoContinuo || stato().voceModo !== 'continuo') return;
        bufferAvanti = ''; appenaScritto = false;
        var p = cellaDestinazione();
        return motore.avvia({ onParziale: parziale, onRisultato: risultatoContinuo }).then(function () {
          ascoltoContinuo = true; statoVoce = 'ascolto'; aggiornaPulsanteVoce();
          ctx.vai(p.r, p.c);
          mostraStatoVoce('<span class="info">Ascolto: detta i valori, a partire da ' + nomeCella(p) + '.</span>');
          riarmaSilenzio();
        }, erroreMicrofono);
      });
    }
    function fermaContinuo(messaggio) {
      if (!ascoltoContinuo) return;
      ascoltoContinuo = false;
      clearTimeout(timerSilenzio);
      motore.ferma().then(function (r) {
        statoVoce = 'pronto'; aggiornaPulsanteVoce();
        if (r.testo) risultatoContinuo(r.testo);
        clearTimeout(timerSilenzio);
        if (bufferAvanti) { applicaAzioni(Dettato.interpreta(bufferAvanti), false); bufferAvanti = ''; }
        if (messaggio) mostraStatoVoce('<span class="info">' + esc(messaggio) + '</span>');
        motore.chiudiMicrofono();
        ctx.aggiornaBarraMobile();
      });
    }

    function premiVoce() {
      if (stato().voceModo === 'continuo') {
        if (ascoltoContinuo) fermaContinuo('Dettatura finita.');
        else avviaContinuo();
      } else iniziaPremi();
    }

    function collega() {
      if (!Voce.disponibile()) return;
      mostraVoce();
      [$('btn-voce'), $('mob-voce')].forEach(function (b) {
        b.addEventListener('pointerdown', function (e) {
          e.preventDefault(); // il cursore resta nella casella
          if (e.button > 0) return;
          try { b.setPointerCapture(e.pointerId); } catch (x) {}
          premiVoce();
        });
        ['pointerup', 'pointercancel'].forEach(function (ev) {
          b.addEventListener(ev, function () { if (stato().voceModo === 'premi') finisciPremi(); });
        });
        b.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false }); // niente click fantasma
        b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        b.addEventListener('keydown', function (e) {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); premiVoce(); }
        });
        b.addEventListener('keyup', function (e) {
          if ((e.key === ' ' || e.key === 'Enter') && stato().voceModo === 'premi') { e.preventDefault(); finisciPremi(); }
        });
      });
      $('voce-modo').addEventListener('change', function () {
        if (ascoltoContinuo) fermaContinuo('');
        stato().voceModo = this.value; aggiornaPulsanteVoce(); ctx.salva();
      });
      $('voce-separatore').addEventListener('change', function () { stato().voceSeparatore = this.value; ctx.salva(); });
      $('voce-prepara').addEventListener('change', function () { stato().vocePrepara = this.checked; ctx.salva(); preparaInAnticipo(); });
      /* barra spaziatrice tenuta premuta nella tabella (modo "tieni premuto", sul PC) */
      $('corpo-tabella').addEventListener('keydown', function (e) {
        if (e.key === ' ' && stato().voceModo === 'premi' && voceAttiva()) { e.preventDefault(); if (!e.repeat) iniziaPremi(); }
      });
      $('corpo-tabella').addEventListener('keyup', function (e) {
        if (e.key === ' ' && stato().voceModo === 'premi' && voceAttiva()) { e.preventDefault(); finisciPremi(); }
      });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'hidden') { if (preparazioneRimandata) preparaInAnticipo(); return; }
        if (ascoltoContinuo) fermaContinuo('Fermata: la pagina è andata in secondo piano.');
        else if (tastoPremuto) finisciPremi();
        else if (motore) motore.chiudiMicrofono();
      });
      $('voce-modo').value = stato().voceModo;
      $('voce-separatore').value = stato().voceSeparatore;
      $('voce-prepara').checked = stato().vocePrepara;
      aggiornaPulsanteVoce();
      /* un paio di secondi dopo l'apertura, così prima si disegna la pagina */
      var dopoApertura = function () { setTimeout(preparaInAnticipo, 2000); };
      if (document.readyState === 'complete') dopoApertura(); else window.addEventListener('load', dopoApertura);
    }

    return {
      collega: collega,
      /* modo leggero acceso o spento: la dettatura compare o sparisce */
      mostra: mostraVoce,
      /* ascolto "più valori" in corso: la tastiera resta chiusa e la barra del telefono resta */
      inAscolto: function () { return ascoltoContinuo; },
      ferma: fermaContinuo
    };
  }

  return { crea: crea };
})();
