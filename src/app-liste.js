/* Liste salvate e nome del programma (docs/2026-12-08-divisione-app.md): Salva, Salva come, Apri, Elimina,
   Esporta, Importa; il pulsante Salva accanto al nome e, in cima alla sezione 2, i codici a barre del nome.
   Stanno insieme perché il pulsante Salva confronta la tabella con le liste salvate.
   app.js la crea con AppListe.crea(ctx):
   ctx = { stato(), righeUsate(), salva(), chiedi(testo, etichettaSi), $, esc, plurale, moduloBarre, nomiNuovi,
           apriNellaTabella(lista), CHIAVE_LISTE, MAX_RIGHE, MAX_AGGIUNTA } */
var AppListe = (function () {
  'use strict';

  function crea(ctx) {
    var $ = ctx.$, esc = ctx.esc;
    function stato() { return ctx.stato(); }

    /* ---------- liste salvate (docs/2026-11-18-offline-liste-avvisi.md) ---------- */
    /* In memoria, così "modifiche non salvate" non rilegge tutto a ogni tasto; un'altra scheda che salva la svuota. */
    var listeLette = null;
    function leggiListe() {
      if (!listeLette) {
        try {
          var l = JSON.parse(localStorage.getItem(ctx.CHIAVE_LISTE) || '[]');
          listeLette = Array.isArray(l) ? l.map(ctx.nomiNuovi).filter(listaValida) : [];
        } catch (e) { listeLette = []; }
      }
      return listeLette.slice();
    }
    function scriviListe(l) {
      try { localStorage.setItem(ctx.CHIAVE_LISTE, JSON.stringify(l)); listeLette = l.slice(); return true; }
      catch (e) { listeLette = null; esitoListe('errore', 'Non riesco a salvare le liste in questo browser (memoria piena o non disponibile).'); return false; }
    }
    function listaValida(l) {
      return l && typeof l.nome === 'string' && l.nome.trim() && Array.isArray(l.righe) && l.righe.length <= ctx.MAX_RIGHE &&
        l.righe.every(function (r) { return Array.isArray(r) && r.length === 2 && typeof r[0] === 'string' && typeof r[1] === 'string'; }) &&
        (l.modo === 'separatore' || l.modo === 'macchina') &&
        [l.decGra, l.decDat].every(function (d) { return d === (d | 0) && d >= 0 && d <= 6; });
    }
    /* Quello che si salva di una lista: coppie (senza righe vuote in fondo, senza spazi), modo e decimali. */
    function contenutoAttuale() {
      return {
        righe: ctx.righeUsate().map(function (r) { return [r[0].trim(), r[1].trim()]; }),
        modo: stato().modo, decGra: stato().decGra, decDat: stato().decDat
      };
    }
    function stessoContenuto(a, b) {
      return a.modo === b.modo && a.decGra === b.decGra && a.decDat === b.decDat && JSON.stringify(a.righe) === JSON.stringify(b.righe);
    }
    function trovaLista(liste, nome) {
      var k = nome.trim().toLowerCase();
      for (var i = 0; i < liste.length; i++) if (liste[i].nome.trim().toLowerCase() === k) return i;
      return -1;
    }
    function htmlMessaggio(tipo, testo) { return testo ? '<div class="messaggio ' + tipo + '">' + esc(testo) + '</div>' : ''; }
    function esitoListe(tipo, testo) { $('esito-liste').innerHTML = htmlMessaggio(tipo, testo); }
    function dataBreve(iso) {
      var d = new Date(iso);
      if (isNaN(d)) return '';
      function due(x) { return (x < 10 ? '0' : '') + x; }
      return due(d.getDate()) + '/' + due(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + due(d.getHours()) + ':' + due(d.getMinutes());
    }

    /* docs/2026-11-23-casella-nome-programma.md: dopo ogni modifica dei valori o del nome.
       Il pulsante Salva accanto al nome dice se la tabella è salvata con quel nome (✓ Salvata) o no (Salva);
       sotto il nome, il carattere che non va nel codice a barre; in cima alla sezione 2, i codici del nome. */
    var ICONA_SALVA = $('btn-salva').querySelector('svg').outerHTML;   // il disegno sta solo nel template
    var avvisoNome = '';
    function aggiornaProgramma() {
      var nome = stato().programma.trim(), c = contenutoAttuale();
      var liste = nome ? leggiListe() : [], i = nome ? trovaLista(liste, nome) : -1;
      var salvata = i >= 0 && c.righe.length > 0 && stessoContenuto(liste[i], c);
      var b = $('btn-salva'), etichetta = salvata ? 'Salvata' : 'Salva';
      if (b.getAttribute('aria-label') !== etichetta) {
        b.innerHTML = (salvata ? '<span aria-hidden="true">✓</span>' : ICONA_SALVA) + ' <span class="testo">' + etichetta + '</span>';
        b.setAttribute('aria-label', etichetta);
        b.title = etichetta;
      }
      b.disabled = salvata || !c.righe.length;
      b.classList.toggle('primario', !b.disabled);
      var v = nome ? Logica.testoPerCodice(nome) : { ok: true };
      var avviso = v.ok ? '' : htmlMessaggio('avviso', v.messaggio);
      if (avviso !== avvisoNome) $('avviso-programma').innerHTML = avvisoNome = avviso;   // aggiorna() gira a ogni tasto
      mostraNomeProgramma(nome, v);
    }
    function scriviProgramma(nome) {
      stato().programma = nome;
      $('programma').value = nome;
    }
    /* Esito di Salva: sotto il nome, o nel riquadro Liste se è aperto. */
    var tempoEsito = null;
    function esitoSalva(tipo, testo) {
      if ($('liste').hidden) {
        $('esito-programma').innerHTML = htmlMessaggio(tipo, testo);
        clearTimeout(tempoEsito);
        tempoEsito = setTimeout(function () { $('esito-programma').innerHTML = ''; }, 4000);
      } else esitoListe(tipo, testo);
    }

    /* docs/2026-11-23-codice-da-testo.md: in cima alla sezione 2, il codice a barre del nome della lista aperta
       (il nome del programma), da leggere in macchina nella pagina del caricatore. */
    /* aggiorna() gira a ogni tasto: i codici si ridisegnano solo se cambiano il nome o la larghezza.
       La larghezza si misura una volta e di nuovo quando cambia la finestra (misurarla a ogni tasto
       costringe il browser a ricalcolare l'impaginazione di tutta la tabella). */
    var nomeMostrato = null, largNome = 0;
    /* docs/2026-11-24-aggiunta-affilatura-impostabile.md: l'aggiunta per l'affilatura in testa */
    function aggiuntaValida(a) { return !!a && Logica.testoPerCodice(a).ok; }
    function aggiornaAggiunta() {
      var a = stato().aggiuntaTesta, v = a ? Logica.testoPerCodice(a) : { ok: true };
      $('avviso-aggiunta').innerHTML = v.ok ? '' : htmlMessaggio('avviso', v.messaggio + ' Finché non la correggi, il secondo codice non c\'è.');
    }
    function mostraNomeProgramma(nome, controllo) {
      var box = $('nome-programma');
      if (!largNome) largNome = Math.min(($('sez-codici').clientWidth || 600) - 40, 700);
      var agg = stato().aggiuntaTesta, larg = largNome, chiave = nome + '|' + agg + '|' + larg;
      if (chiave === nomeMostrato) return;
      nomeMostrato = chiave;
      if (!nome) {
        box.innerHTML = '<p class="nota">Scrivi il <b>nome del programma</b> sopra la tabella per avere il suo codice a barre.</p>';
        return;
      }
      function codice(titolo, testo, id) {
        return '<div class="codice-nome"><div class="titolo-nome">' + titolo + '</div>' +
          '<div class="cornice" id="' + id + '">' + Logica.code128Svg(testo, ctx.moduloBarre(testo, larg, 4), 70) + '</div>' +
          '<div class="valore-nome">' + esc(testo) + '</div></div>';
      }
      var c = controllo || Logica.testoPerCodice(nome);
      if (!c.ok) {
        box.innerHTML = '<div class="titolo-nome">Programma</div><div class="valore-nome">' + esc(nome) + '</div>' +
          '<div class="messaggio avviso">' + esc(c.messaggio) + ' Cambia il nome sopra la tabella.</div>';
        return;
      }
      /* docs/2026-11-23-secondo-codice-punto-t.md e docs/2026-11-24-aggiunta-affilatura-impostabile.md: anche il
         programma per l'affilatura in testa, nome + aggiunta (di solito ".t"). Niente secondo codice se l'aggiunta
         è vuota o non va bene (l'avviso è qui e sotto la sua casella), o se il nome finisce già con l'aggiunta. */
      var h = codice('Programma', nome, 'codice-nome');
      var conT = aggiuntaValida(agg) && nome.slice(-agg.length).toLowerCase() !== agg.toLowerCase() ? nome + agg : '';
      /* l'aggiunta si cambia nelle Impostazioni (docs/2026-12-06-pagina-impostazioni.md): l'avviso porta lì */
      function avvisoAggiunta(testo) {
        return '<div class="codice-nome"><div class="titolo-nome">Affilatura in testa</div><div class="messaggio avviso">' +
          esc(testo) + ' <a href="#impostazioni">Apri le Impostazioni</a></div></div>';
      }
      if (conT) {
        // nome e aggiunta vanno bene, quindi insieme possono essere solo troppo lunghi
        h += conT.length <= Logica.MAX_TESTO_CODICE ? codice('Affilatura in testa', conT, 'codice-nome-t')
          : avvisoAggiunta('Con "' + agg + '" il nome ha ' + conT.length + ' caratteri: nel codice a barre ne stanno al massimo ' + Logica.MAX_TESTO_CODICE + '.');
      } else if (agg && !aggiuntaValida(agg)) {
        h += avvisoAggiunta('L\'aggiunta "' + agg + '" non va bene: ' + Logica.testoPerCodice(agg).messaggio + ' Finché non la correggi, il secondo codice non c\'è.');
      }
      h += '<p class="nota">In macchina, nella pagina del caricatore: ' +
        (conT ? 'cursore sul campo del programma o dell\'affilatura in testa, poi leggi il codice giusto.' : 'cursore sul campo del programma, poi leggi il codice.') +
        (Logica.segniDaProvare(conT || nome) ? ' Prova una volta che i segni escano giusti.' : '') + '</p>';
      box.innerHTML = h;
    }

    function mostraListe() {
      var liste = leggiListe(), cerca = $('lista-cerca');
      cerca.hidden = liste.length <= 8;
      var filtro = cerca.hidden ? '' : cerca.value.trim().toLowerCase();
      var visibili = liste.filter(function (l) { return !filtro || l.nome.toLowerCase().indexOf(filtro) >= 0; });
      var h = visibili.map(function (l) {
        var n = l.righe.length;
        var aperta = stato().listaNome && l.nome.toLowerCase() === stato().listaNome.toLowerCase();
        // un tocco sul nome apre la lista (docs/2026-11-23-apri-accanto-al-nome.md)
        return '<li><button type="button" class="info" data-apri="' + esc(l.nome) + '"><span class="nome">' + esc(l.nome) + (aperta ? ' <span class="aperta">· aperta</span>' : '') + '</span>' +
          '<span class="dettagli">' + ctx.plurale(n, 'coppia', 'coppie') + ' · ' + esc(dataBreve(l.salvata)) + '</span></button>' +
          '<button type="button" class="pericolo" data-elimina="' + esc(l.nome) + '">Elimina</button></li>';
      }).join('');
      if (!liste.length) h = '<li class="vuoto">Nessuna lista salvata. Scrivi il nome del programma e i valori, poi tocca Salva.</li>';
      else if (!visibili.length) h = '<li class="vuoto">Nessuna lista con questo nome.</li>';
      $('elenco-liste').innerHTML = h;
    }

    /* Riquadro per scrivere il nome. Ritorna una Promise<string|null>. */
    function chiediNome(testo, iniziale) {
      return new Promise(function (risolvi) {
        var velo = $('nome-lista'), campo = $('nome-lista-campo'), form = $('nome-lista-form');
        var prima = document.activeElement;
        $('nome-lista-testo').textContent = testo;
        campo.value = iniziale || '';
        velo.hidden = false;
        campo.focus(); campo.select();
        function fine(v) {
          velo.hidden = true;
          form.onsubmit = $('nome-lista-no').onclick = velo.onkeydown = null;
          if (prima && prima.focus) prima.focus();
          risolvi(v);
        }
        form.onsubmit = function (e) {
          e.preventDefault();
          var v = campo.value.trim();
          if (!v) { campo.focus(); return; }
          fine(v.slice(0, 60));
        };
        $('nome-lista-no').onclick = function () { fine(null); };
        velo.onkeydown = function (e) { if (e.key === 'Escape') fine(null); };
      });
    }

    function salvaCon(nome, chiediSeEsiste) {
      var c = contenutoAttuale();
      if (!c.righe.length) { esitoSalva('avviso', 'La tabella è vuota: non c\'è niente da salvare.'); return Promise.resolve(); }
      var liste = leggiListe(), i = trovaLista(liste, nome);
      var ok = i >= 0 && chiediSeEsiste
        ? ctx.chiedi('Esiste già una lista "' + liste[i].nome + '".\nSostituirla con i valori attuali?', 'Sostituisci')
        : Promise.resolve(true);
      return ok.then(function (si) {
        if (!si) return;
        liste = leggiListe(); i = trovaLista(liste, nome);
        if (i >= 0) { nome = liste[i].nome; liste.splice(i, 1); }
        liste.unshift({ nome: nome, righe: c.righe, modo: c.modo, decGra: c.decGra, decDat: c.decDat, salvata: new Date().toISOString() });
        if (!scriviListe(liste)) return;
        stato().listaNome = nome;
        scriviProgramma(nome);
        ctx.salva();
        esitoSalva('ok', 'Salvata "' + nome + '": ' + ctx.plurale(c.righe.length, 'coppia', 'coppie') + '.');
        mostraListe(); aggiornaProgramma();
      });
    }
    function chiudiListe() {
      $('liste').hidden = true;
      $('btn-apri').setAttribute('aria-expanded', 'false');
    }
    function salvaComeLista() {
      return chiediNome('Nome del programma (come in macchina)', stato().programma.trim() || stato().listaNome).then(function (nome) {
        if (nome) return salvaCon(nome, true);
      });
    }
    /* Salva con il nome scritto sopra la tabella, senza domande; chiede solo se il nome è vuoto
       o se c'è già un'altra lista con quel nome. */
    function salvaLista() {
      var nome = stato().programma.trim();
      if (!nome) return salvaComeLista();
      var aperta = stato().listaNome && stato().listaNome.toLowerCase() === nome.toLowerCase();
      return salvaCon(nome, !aperta);
    }

    function apriLista(nome) {
      var liste = leggiListe(), i = trovaLista(liste, nome);
      if (i < 0) { mostraListe(); return Promise.resolve(); }
      var l = liste[i], c = contenutoAttuale();
      var salvati = !c.righe.length || liste.some(function (x) { return stessoContenuto(x, c); });
      var ok = salvati ? Promise.resolve(true)
        : ctx.chiedi('Sostituire i valori attuali con la lista "' + l.nome + '"?\nI valori attuali non sono salvati in nessuna lista.', 'Sostituisci');
      return ok.then(function (si) {
        if (!si) return;
        stato().listaNome = l.nome;
        scriviProgramma(l.nome);
        ctx.apriNellaTabella(l);   // valori, modo e decimali nella tabella
        chiudiListe();
        esitoSalva('ok', 'Aperta "' + l.nome + '": ' + ctx.plurale(l.righe.length, 'coppia', 'coppie') + '.');
        mostraListe();
      });
    }

    function eliminaLista(nome) {
      var liste = leggiListe(), i = trovaLista(liste, nome);
      if (i < 0) { mostraListe(); return Promise.resolve(); }
      return ctx.chiedi('Eliminare la lista "' + liste[i].nome + '"?\nI valori nella tabella restano.', 'Elimina').then(function (si) {
        if (!si) return;
        liste = leggiListe(); i = trovaLista(liste, nome);
        if (i < 0) return;
        var tolta = liste.splice(i, 1)[0];
        if (!scriviListe(liste)) return;
        if (stato().listaNome && stato().listaNome.toLowerCase() === tolta.nome.toLowerCase()) { stato().listaNome = ''; ctx.salva(); }
        esitoListe('ok', 'Eliminata "' + tolta.nome + '".');
        mostraListe(); aggiornaProgramma();
      });
    }

    function esportaListe() {
      var liste = leggiListe();
      if (!liste.length) { esitoListe('avviso', 'Non ci sono liste da esportare.'); return; }
      var dati = JSON.stringify({ formato: 'compilatore-misure-liste', versione: 1, liste: liste }, null, 1);
      var d = new Date(), due = function (x) { return (x < 10 ? '0' : '') + x; };
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([dati], { type: 'application/json' }));
      a.download = 'liste-misure-' + d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
      esitoListe('ok', 'Esportate ' + ctx.plurale(liste.length, 'lista', 'liste') + ' nel file ' + a.download + '.');
    }

    /* Aggiunge le liste del file senza cancellare niente: le uguali si saltano, quelle con lo stesso nome
       ma coppie diverse prendono " (2)", " (3)"... */
    function importaListe(testo) {
      var dati;
      try { dati = JSON.parse(testo); } catch (e) { dati = null; }
      var nuove = dati && dati.formato === 'compilatore-misure-liste' && Array.isArray(dati.liste) ? dati.liste : null;
      if (!nuove) { esitoListe('errore', 'Questo file non contiene liste del Compilatore misure.'); return; }
      var liste = leggiListe(), aggiunte = 0, saltate = 0, scartate = 0;
      nuove.forEach(function (l) {
        if (!listaValida(ctx.nomiNuovi(l))) { scartate++; return; }
        var pulita = { nome: l.nome.trim().slice(0, 60), righe: l.righe, modo: l.modo, decGra: l.decGra, decDat: l.decDat,
          salvata: isNaN(new Date(l.salvata)) ? new Date().toISOString() : l.salvata };
        var i = trovaLista(liste, pulita.nome);
        // già presente: stesse coppie con lo stesso nome, o con il nome già cambiato da un'importazione ("Fresa (2)")
        var stessoNome = function (n) {
          n = n.toLowerCase(); var b = pulita.nome.toLowerCase();
          return n === b || (n.indexOf(b + ' (') === 0 && /^\d+\)$/.test(n.slice(b.length + 2)));
        };
        if (liste.some(function (x) { return stessoNome(x.nome) && stessoContenuto(x, pulita); })) { saltate++; return; }
        if (i >= 0) {
          var base = pulita.nome, k = 2;
          while (trovaLista(liste, base + ' (' + k + ')') >= 0) k++;
          pulita.nome = base + ' (' + k + ')';
        }
        liste.push(pulita);
        aggiunte++;
      });
      liste.sort(function (a, b) { return String(b.salvata).localeCompare(String(a.salvata)); });
      if (aggiunte && !scriviListe(liste)) return;
      esitoListe(aggiunte ? 'ok' : 'avviso', 'Importate ' + ctx.plurale(aggiunte, 'lista', 'liste') +
        (saltate ? ', ' + ctx.plurale(saltate, 'saltata perché già presente', 'saltate perché già presenti') : '') +
        (scartate ? ', ' + ctx.plurale(scartate, 'scartata perché non valida', 'scartate perché non valide') : '') + '.');
      mostraListe(); aggiornaProgramma();
    }

    function collega() {
      /* Un'altra scheda ha cambiato le liste: se ha eliminato quella aperta, qui si chiude. */
      window.addEventListener('storage', function (e) {
        if (e.key !== ctx.CHIAVE_LISTE && e.key !== null) return;
        listeLette = null;
        if (stato().listaNome && trovaLista(leggiListe(), stato().listaNome) < 0) stato().listaNome = '';
        aggiornaProgramma();
      });
      $('btn-apri').addEventListener('click', function () {
        if (!$('liste').hidden) { chiudiListe(); return; }
        $('liste').hidden = false;
        this.setAttribute('aria-expanded', 'true');
        esitoListe('', ''); mostraListe();
      });
      $('btn-salva').addEventListener('click', salvaLista);
      $('programma').addEventListener('input', function () {
        stato().programma = this.value;
        $('esito-programma').innerHTML = '';
        ctx.salva();
        aggiornaProgramma();
      });
      $('programma').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
      });
      $('aggiunta-testa').addEventListener('input', function () {
        stato().aggiuntaTesta = this.value.slice(0, ctx.MAX_AGGIUNTA);
        ctx.salva();
        aggiornaAggiunta();
        mostraNomeProgramma(stato().programma.trim());
      });
      $('aggiunta-testa').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
      });
      $('lista-salva-come').addEventListener('click', salvaComeLista);
      $('lista-cerca').addEventListener('input', mostraListe);
      $('elenco-liste').addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.apri !== undefined) apriLista(b.dataset.apri);
        else if (b.dataset.elimina !== undefined) eliminaLista(b.dataset.elimina);
      });
      $('lista-esporta').addEventListener('click', esportaListe);
      $('lista-importa').addEventListener('click', function () { $('lista-file').value = ''; $('lista-file').click(); });
      $('lista-file').addEventListener('change', function () {
        var f = this.files && this.files[0];
        if (!f) return;
        if (f.size > 5 * 1024 * 1024) { esitoListe('errore', 'Il file è troppo grande per essere un file di liste.'); return; }
        var r = new FileReader();
        r.onload = function () { importaListe(String(r.result)); };
        r.onerror = function () { esitoListe('errore', 'Non riesco a leggere il file.'); };
        r.readAsText(f);
      });
    }

    return {
      collega: collega,
      /* dopo ogni modifica dei valori o del nome */
      aggiorna: aggiornaProgramma,
      scriviNome: scriviProgramma,
      /* la larghezza della pagina è cambiata, o la pagina dei valori era nascosta */
      ridisegnaNome: function () { largNome = 0; mostraNomeProgramma(stato().programma.trim()); },
      aggiornaAggiunta: aggiornaAggiunta
    };
  }

  return { crea: crea };
})();
