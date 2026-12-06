'use strict';
// Aiuti comuni ai test che aprono la pagina nel browser.

/* Chiavi della memoria del browser usate dalla pagina (src/app.js). */
const CHIAVE = 'compilatore-misure-v1';
const CHIAVE_LISTE = 'compilatore-misure-liste-v1';

/* I test sono scritti con 2 decimali per gradi e dati (i predefiniti sono 0 / 1: docs/2026-11-23-gradi-e-dati.md).
   I decimali stanno nella pagina Impostazioni: qui si cambiano senza aprirla. */
async function usaDecimali(page, [gradi, dati]) {
  await page.evaluate(([g, d]) => {
    [['dec-gra', g], ['dec-dat', d]].forEach(([id, v]) => {
      const el = document.getElementById(id);
      el.value = String(v);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, [gradi, dati]);
}

/* Pagina Impostazioni (docs/2026-12-06-pagina-impostazioni.md): si apre con l'ingranaggio, si torna con
   "Torna ai valori", come fa chi usa il sito. */
async function apriImpostazioni(page) {
  await page.click('#btn-impostazioni');
  await page.locator('#impostazioni').waitFor({ state: 'visible' });
}
async function tornaAiValori(page) {
  await page.click('#imp-torna');
  await page.locator('#principale').waitFor({ state: 'visible' });
}

module.exports = { CHIAVE, CHIAVE_LISTE, usaDecimali, apriImpostazioni, tornaAiValori };
