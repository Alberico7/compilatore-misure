// Diagnosi della PS/2, parte pura: vedi diagnosi.h.
#include "diagnosi.h"

#include <string.h>

#define DIAG_FIRMA (0xD1A60000u | DIAG_VERSIONE)
#define DIAG_DT_MAX 999999u

void diag_azzera(diag_t *d) {
    memset(d, 0, sizeof(*d));
    d->firma = DIAG_FIRMA;
}

void diag_avvia(diag_t *d) {
    // dati rimasti da prima: si tengono solo se sono sensati
    if (d->firma != DIAG_FIRMA || d->n > DIAG_REGISTRO || d->testa >= DIAG_REGISTRO) diag_azzera(d);
}

void diag_conta(diag_t *d, unsigned numero) {
    if (numero < DIAG_CONTATORI) d->contatori[numero]++;
}

void diag_evento(diag_t *d, uint8_t tipo, uint16_t valore, uint32_t ora_us) {
    if (d->fermo) return;
    uint32_t dt = d->c_e_ultimo ? ora_us - d->t_ultimo_us : 0;
    d->c_e_ultimo = true;
    d->t_ultimo_us = ora_us;
    diag_riga_t *r;
    if (d->n < DIAG_REGISTRO) {
        r = &d->registro[(d->testa + d->n) % DIAG_REGISTRO];
        d->n++;
    } else {   // pieno: si copre la piu' vecchia
        r = &d->registro[d->testa];
        d->testa = (uint8_t)((d->testa + 1u) % DIAG_REGISTRO);
    }
    r->tipo = tipo;
    r->valore = valore;
    r->dt_us = dt > DIAG_DT_MAX ? DIAG_DT_MAX : dt;
}

void diag_foto(diag_t *d, const uint32_t foto[DIAG_FOTO]) {
    if (d->foto_presente) return;
    memcpy(d->foto, foto, sizeof(d->foto));
    d->foto_presente = true;
    d->fermo = true;
}

// --- testo ---

typedef struct { char *out; size_t max, n; bool pieno; } scrittore_t;

static void car(scrittore_t *s, char c) {
    if (s->n + 1 >= s->max) { s->pieno = true; return; }
    s->out[s->n++] = c;
}

static void numero(scrittore_t *s, uint32_t v) {
    char cifre[10];
    int k = 0;
    do { cifre[k++] = (char)('0' + v % 10u); v /= 10u; } while (v);
    while (k) car(s, cifre[--k]);
}

static void riga2(scrittore_t *s, uint32_t a, uint32_t b) {
    numero(s, a); car(s, '-'); numero(s, b); car(s, '\n');
}

size_t diag_testo(const diag_t *d, char *out, size_t max) {
    scrittore_t s = { out, max, 0, false };
    riga2(&s, 99, DIAG_VERSIONE);                      // inizio
    for (unsigned i = 1; i < DIAG_CONTATORI; i++)
        if (d->contatori[i]) riga2(&s, i, d->contatori[i]);
    if (d->foto_presente)
        for (unsigned i = 0; i < DIAG_FOTO; i++) riga2(&s, 30u + i, d->foto[i]);
    numero(&s, 0); car(&s, '\n');                      // fine dei numeri, poi il registro
    for (unsigned i = 0; i < d->n; i++) {
        const diag_riga_t *r = &d->registro[(d->testa + i) % DIAG_REGISTRO];
        numero(&s, r->tipo); car(&s, '-'); numero(&s, r->valore); car(&s, '-'); numero(&s, r->dt_us); car(&s, '\n');
    }
    riga2(&s, 99, 0);                                  // fine
    if (s.pieno) return 0;
    out[s.n] = '\0';
    return s.n;
}
