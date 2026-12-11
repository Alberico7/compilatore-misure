'use strict';
// Compila e avvia il Pico simulato (chiavetta/test/simulatore.c) con un compilatore C del PC.
// Compilatore: variabile CC_CHIAVETTA (es. "python -m ziglang cc"), altrimenti gcc, cc o clang.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const CHIAVETTA = path.join(__dirname, '..', 'chiavetta');
const SORGENTI = ['src/dati.c', 'src/motore.c', 'src/protocollo.c', 'src/ps2.c', 'src/diagnosi.c'].map((f) => path.join(CHIAVETTA, f));

/* Versione del firmware: l'unico posto in cui si scrive e' project(... VERSION x.y.z ...) in CMakeLists.txt */
function versioneFirmware() {
  const m = /project\(chiavetta VERSION (\d+\.\d+\.\d+)/.exec(fs.readFileSync(path.join(CHIAVETTA, 'CMakeLists.txt'), 'utf8'));
  if (!m) throw new Error('Versione non trovata in chiavetta/CMakeLists.txt');
  return m[1];
}

function trovaCompilatore() {
  const candidati = [];
  if (process.env.CC_CHIAVETTA) candidati.push(process.env.CC_CHIAVETTA.split(' '));
  candidati.push(['gcc'], ['cc'], ['clang']);
  for (const c of candidati) {
    const r = spawnSync(c[0], c.slice(1).concat(['--version']), { encoding: 'utf8' });
    if (r.status === 0) return c;
  }
  return null;
}

/* Compilatore e motivo per saltare i test che lo usano. In CI non si salta mai:
   un test saltato in silenzio nasconderebbe un firmware non provato. */
function compilatoreOSalta() {
  const cc = trovaCompilatore();
  if (!cc && process.env.CI) throw new Error('In CI serve un compilatore C per i test della chiavetta (gcc).');
  return { cc, salta: cc ? false : 'nessun compilatore C (gcc, cc, clang o CC_CHIAVETTA)' };
}

const cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'chiavetta-'));
process.on('exit', () => { try { fs.rmSync(cartella, { recursive: true, force: true }); } catch (e) { /* in uso */ } });
const estensione = process.platform === 'win32' ? '.exe' : '';

/* Compila; restituisce il percorso dell'eseguibile, oppure lancia un errore con l'output del compilatore. */
function compila(cc, nome, principale) {
  const uscita = path.join(cartella, nome + estensione);
  const argomenti = cc.slice(1).concat(['-std=c11', '-O1', '-Wall', '-Wextra', '-Werror',
    '-I' + path.join(CHIAVETTA, 'src'), '-DFIRMWARE_VERSIONE="' + versioneFirmware() + '"', principale].concat(SORGENTI, ['-o', uscita]));
  const r = spawnSync(cc[0], argomenti, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('Compilazione di ' + nome + ' non riuscita:\n' + r.stdout + r.stderr);
  return uscita;
}

/* Avvia il simulatore: { comando(riga) -> Promise<righe di risposta>, chiudi() } */
function avviaSimulatore(eseguibile) {
  const p = spawn(eseguibile, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  const righe = [], attese = [];
  readline.createInterface({ input: p.stdout }).on('line', (l) => {
    righe.push(l);
    sveglia();
  });
  function sveglia() {
    while (attese.length) {
      const a = attese[0];
      const fine = a.multiple ? righe.indexOf('.') : (righe.length ? 0 : -1);
      if (fine < 0) return;
      attese.shift();
      a.ok(righe.splice(0, fine + 1).filter((l) => l !== '.'));
    }
  }
  return {
    comando(riga) {
      return new Promise((ok) => {
        attese.push({ ok, multiple: riga.startsWith('CAVO ') });
        p.stdin.write(riga + '\n');
      });
    },
    chiudi() { p.stdin.end(); p.kill(); },
  };
}

const esa = (byte) => Buffer.from(byte).toString('hex');

module.exports = { versioneFirmware, compilatoreOSalta, compila, avviaSimulatore, esa, CHIAVETTA };
