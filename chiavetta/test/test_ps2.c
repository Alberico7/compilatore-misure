// Test della parte pura della PS/2 (docs/2026-11-24-chiavetta-ps2.md), sul PC:
//   cc -std=c11 -Wall -Wextra -Werror -Isrc test/test_ps2.c src/ps2.c src/dati.c -o test_ps2 && ./test_ps2
#include "../src/dati.h"
#include "../src/ps2.h"

#include <stdio.h>
#include <string.h>

static int fallimenti = 0, controlli = 0;
#define VERO(c) do { controlli++; if (!(c)) { fallimenti++; \
    printf("  FALLITO %s:%d: %s\n", __FILE__, __LINE__, #c); } } while (0)

static ps2_t P;
static uint32_t ora;

// Tutto quello che la chiavetta manda alla macchina adesso (la linea non si interrompe).
static size_t alla_macchina(uint8_t *out, size_t max) {
    size_t n = 0;
    uint8_t b;
    while (n < max && ps2_per_macchina(&P, ora, &b)) { out[n++] = b; ps2_esito_macchina(&P, true); }
    return n;
}

static bool uguali(const uint8_t *a, size_t na, const uint8_t *b, size_t nb) {
    if (na != nb) {
        printf("    lunghezza %u invece di %u:", (unsigned)na, (unsigned)nb);
        for (size_t i = 0; i < na; i++) printf(" %02X", a[i]);
        printf("\n");
        return false;
    }
    for (size_t i = 0; i < na; i++) if (a[i] != b[i]) {
        printf("    ottenuto:"); for (size_t k = 0; k < na; k++) printf(" %02X", a[k]);
        printf("\n    atteso:  "); for (size_t k = 0; k < nb; k++) printf(" %02X", b[k]); printf("\n");
        return false; }
    return true;
}
#define MACCHINA(...) do { uint8_t att_[] = { __VA_ARGS__ }; uint8_t ott_[64]; \
    size_t n_ = alla_macchina(ott_, sizeof(ott_)); VERO(uguali(ott_, n_, att_, sizeof(att_))); } while (0)
#define NIENTE_ALLA_MACCHINA() do { uint8_t ott_[64]; VERO(alla_macchina(ott_, sizeof(ott_)) == 0); } while (0)

static int alla_tastiera(void) {   // prossimo byte per la tastiera vera, o -1
    uint8_t b;
    return ps2_per_tastiera(&P, ora, &b) ? b : -1;
}

// Accensione con la tastiera vera che risponde al reset.
static void accendi(void) {
    ora = 1000;
    ps2_init(&P, ora);
    VERO(alla_tastiera() == 0xFF);
    ps2_da_tastiera(&P, 0xFA, ora);
    ps2_da_tastiera(&P, 0xAA, ora += 400);
    VERO(P.kb == PS2_KB_LIBERA);
    VERO(alla_tastiera() == -1);
}

static void macchina(uint8_t b) { ps2_da_macchina(&P, b, ora); }

// Reset dalla macchina: FA subito, AA a fine autotest (docs/2026-12-06-passante-tempi-pc.md).
static void reset_macchina(void) {
    macchina(0xFF);
    MACCHINA(0xFA);
    ora += PS2_ATTESA_AA_MS - 1;
    NIENTE_ALLA_MACCHINA();
    ora += 1;
    MACCHINA(0xAA);
}

// ---------------------------------------------------------------------------

static void test_trama(void) {
    // 0x00: parita' 1. Trama: start 0, 8 zeri, parita' 1, stop 1 -> 0b11000000000, invertita
    VERO(ps2_trama(0x00) == (0x600u ^ 0x7FFu));
    // 0xFF: otto 1, parita' 1 (dispari in tutto); 0x01: parita' 0
    VERO(ps2_trama(0xFF) == ((0x400u | 0x200u | (0xFFu << 1)) ^ 0x7FFu));
    VERO(ps2_trama(0x01) == ((0x400u | (0x01u << 1)) ^ 0x7FFu));
    // il bit di start (il primo, il bit 0) e' sempre "tira a massa", lo stop mai
    for (unsigned b = 0; b < 256; b++) {
        uint32_t t = ps2_trama((uint8_t)b);
        VERO((t & 1u) == 1u);
        VERO((t & 0x400u) == 0u);
        uint32_t nove = ((t ^ 0x7FFu) >> 1) & 0x1FFu;   // come la ricevono i programmi PIO
        VERO(ps2_parita_ok(nove));
        VERO(!ps2_parita_ok(nove ^ 0x100u));
        VERO(!ps2_parita_ok(nove ^ 0x001u));
    }
}

static void test_comandi(void) {
    accendi();
    VERO(!P.attiva);
    reset_macchina();               // reset (il BIOS all'avvio)
    VERO(P.attiva);
    VERO(alla_tastiera() == 0xFF);  // anche la tastiera vera
    ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    NIENTE_ALLA_MACCHINA();         // le risposte della tastiera vera non passano

    macchina(0xF2); MACCHINA(0xFA, 0xAB, 0x83);
    macchina(0xEE); MACCHINA(0xEE);
    macchina(0xF4); MACCHINA(0xFA);
    macchina(0x01); MACCHINA(0xFE);          // sconosciuto: "rimanda"
    macchina(0xFE); MACCHINA(0xFE);          // rimanda l'ultimo
    macchina(0xF2); MACCHINA(0xFA, 0xAB, 0x83);
    macchina(0xFE); MACCHINA(0x83);
    ps2_errore_macchina(&P); MACCHINA(0xFE); // parita' sbagliata
    macchina(0xFA); MACCHINA(0xFA);          // modi del set 3: si conferma
    macchina(0xF7); MACCHINA(0xFA);

    // luci: FA al comando e all'argomento; poi alla tastiera vera, che conferma
    macchina(0xED); MACCHINA(0xFA);
    macchina(0x02); MACCHINA(0xFA);
    VERO(P.led == 2);
    VERO(alla_tastiera() == 0xED);
    VERO(alla_tastiera() == -1);             // aspetta FA prima dell'argomento
    ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x02);
    ps2_da_tastiera(&P, 0xFA, ora);
    VERO(P.kb == PS2_KB_LIBERA);
    NIENTE_ALLA_MACCHINA();

    // la tastiera vuole il comando di nuovo (FE)
    macchina(0xF3); macchina(0x20); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == 0xF3);
    ps2_da_tastiera(&P, 0xFE, ora);
    VERO(alla_tastiera() == 0xF3);
    ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x20);
    ps2_da_tastiera(&P, 0xFA, ora);
    VERO(P.kb == PS2_KB_LIBERA);

    // set di codici: domanda e cambio (anche la tastiera vera)
    macchina(0xF0); macchina(0x00); MACCHINA(0xFA, 0xFA, 0x02);
    macchina(0xF0); macchina(0x01); MACCHINA(0xFA, 0xFA);
    VERO(P.set == 1);
    VERO(alla_tastiera() == 0xF0); ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x01); ps2_da_tastiera(&P, 0xFA, ora);
    macchina(0xF0); macchina(0x09); MACCHINA(0xFA, 0xFA);   // sconosciuto: set 2
    VERO(P.set == 2);
    VERO(alla_tastiera() == 0xF0); ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x02); ps2_da_tastiera(&P, 0xFA, ora);

    // un comando al posto dell'argomento: vale il comando
    macchina(0xED); macchina(0xF2); MACCHINA(0xFA, 0xFA, 0xAB, 0x83);
    VERO(P.attesa == 0);
    // argomento mai arrivato: dopo un po' si smette di aspettare
    macchina(0xED); MACCHINA(0xFA);
    VERO(P.attesa == 0xED);
    ps2_tempo(&P, ora + PS2_ATTESA_ARG_MS);
    VERO(P.attesa == 0);
}

static const uint8_t CIFRE2[10] = { 0x16, 0x1E, 0x26, 0x25, 0x2E, 0x36, 0x3D, 0x3E, 0x46, 0x45 };

static void test_tasti_chiavetta(void) {
    accendi();
    reset_macchina();
    for (int i = 0; i < 10; i++) {   // 1..9, 0
        VERO(ps2_tasto(&P, (uint8_t)(TASTO_1 + i), true));
        VERO(ps2_tasto(&P, (uint8_t)(TASTO_1 + i), false));
        MACCHINA(CIFRE2[i], 0xF0, CIFRE2[i]);
    }
    ps2_tasto(&P, TASTO_INVIO, true); ps2_tasto(&P, TASTO_INVIO, false);
    MACCHINA(0x5A, 0xF0, 0x5A);
    ps2_tasto(&P, TASTO_MENO_TN, true); ps2_tasto(&P, TASTO_MENO_TN, false);
    MACCHINA(0x7B, 0xF0, 0x7B);
    VERO(ps2_tasto(&P, 0x04, true));   // "A": non lo manda mai, si ignora
    NIENTE_ALLA_MACCHINA();

    // set 1: rilascio = codice + 0x80
    macchina(0xF0); macchina(0x01); MACCHINA(0xFA, 0xFA);
    ps2_tasto(&P, TASTO_1, true); ps2_tasto(&P, TASTO_1, false);
    ps2_tasto(&P, TASTO_0, true); ps2_tasto(&P, TASTO_0, false);
    ps2_tasto(&P, TASTO_INVIO, true); ps2_tasto(&P, TASTO_INVIO, false);
    ps2_tasto(&P, TASTO_MENO_TN, true); ps2_tasto(&P, TASTO_MENO_TN, false);
    MACCHINA(0x02, 0x82, 0x0B, 0x8B, 0x1C, 0x9C, 0x4A, 0xCA);
    // set 3: come il set 2, ma "-" del tastierino 84
    macchina(0xF0); macchina(0x03); MACCHINA(0xFA, 0xFA);
    ps2_tasto(&P, TASTO_MENO_TN, true); ps2_tasto(&P, TASTO_MENO_TN, false);
    ps2_tasto(&P, TASTO_1, true); ps2_tasto(&P, TASTO_1, false);
    MACCHINA(0x84, 0xF0, 0x84, 0x16, 0xF0, 0x16);

    // coda piena: si aspetta, non si perde niente
    macchina(0xF0); macchina(0x02); MACCHINA(0xFA, 0xFA);
    int messi = 0;
    while (ps2_posto_tasto(&P)) { VERO(ps2_tasto(&P, TASTO_1, (messi % 2) == 0)); messi++; }
    VERO(messi == (int)PS2_CODA_NOSTRI);
    VERO(!ps2_tasto(&P, TASTO_1, true));
    uint8_t out[64];
    VERO(alla_macchina(out, sizeof(out)) == (size_t)(PS2_CODA_NOSTRI / 2 * 3));
}

static void test_tra_i_tasti(void) {
    accendi();
    reset_macchina();
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);

    // tasto semplice della tastiera vera: passa
    ps2_da_tastiera(&P, 0x1C, ora); MACCHINA(0x1C);
    // "Freccia giu'" rilasciata: E0 F0 72, arriva un byte alla volta; il nostro tasto aspetta la fine
    ps2_da_tastiera(&P, 0xE0, ora);
    ps2_tasto(&P, TASTO_1, true);
    MACCHINA(0xE0);
    ps2_da_tastiera(&P, 0xF0, ora += 1);
    MACCHINA(0xF0);
    ps2_da_tastiera(&P, 0x72, ora += 1);
    MACCHINA(0x72, 0x16);
    // il contrario: nostro rilascio (F0 16) a meta', la tastiera aspetta
    ps2_tasto(&P, TASTO_1, false);
    uint8_t b;
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0); ps2_esito_macchina(&P, true);
    ps2_da_tastiera(&P, 0x1C, ora);
    MACCHINA(0x16, 0x1C);

    // Pausa (E1 14 77 E1 F0 14 F0 77): tutta insieme
    const uint8_t pausa[8] = { 0xE1, 0x14, 0x77, 0xE1, 0xF0, 0x14, 0xF0, 0x77 };
    for (int i = 0; i < 4; i++) ps2_da_tastiera(&P, pausa[i], ora);
    ps2_tasto(&P, TASTO_INVIO, true);
    MACCHINA(0xE1, 0x14, 0x77, 0xE1);
    for (int i = 4; i < 8; i++) ps2_da_tastiera(&P, pausa[i], ora);
    MACCHINA(0xF0, 0x14, 0xF0, 0x77, 0x5A);
    ps2_tasto(&P, TASTO_INVIO, false); MACCHINA(0xF0, 0x5A);

    // tasto lungo rimasto a meta' (la tastiera e' stata staccata): dopo un po' passa il nostro
    ps2_da_tastiera(&P, 0xE0, ora);
    MACCHINA(0xE0);
    ps2_tasto(&P, TASTO_0, true);
    NIENTE_ALLA_MACCHINA();
    ora += PS2_ATTESA_TASTO_MS;
    MACCHINA(0x45);
    ps2_tasto(&P, TASTO_0, false); MACCHINA(0xF0, 0x45);

    // la macchina ferma la tastiera (F5): solo risposte; i nostri tasti aspettano,
    // quelli della tastiera vera si perdono (come una tastiera ferma)
    macchina(0xF5); MACCHINA(0xFA);
    ps2_tasto(&P, TASTO_1, true);
    ps2_da_tastiera(&P, 0x1C, ora);
    NIENTE_ALLA_MACCHINA();
    macchina(0xF2); MACCHINA(0xFA, 0xAB, 0x83);
    macchina(0xF4); MACCHINA(0xFA, 0x16);
    ps2_tasto(&P, TASTO_1, false); MACCHINA(0xF0, 0x16);

    // tra un comando e il suo argomento niente tasti
    macchina(0xED); MACCHINA(0xFA);
    ps2_tasto(&P, TASTO_1, true);
    NIENTE_ALLA_MACCHINA();
    macchina(0x00); MACCHINA(0xFA, 0x16);
    ps2_tasto(&P, TASTO_1, false); MACCHINA(0xF0, 0x16);
    while (alla_tastiera() >= 0) ps2_da_tastiera(&P, 0xFA, ora);
}

static void test_interrotto(void) {
    accendi();
    reset_macchina();
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    uint8_t b;
    // la macchina interrompe il nostro F0 per mandare un comando: prima la risposta, poi F0 di nuovo
    ps2_tasto(&P, TASTO_1, false);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0);
    VERO(!ps2_per_macchina(&P, ora, &b));   // uno alla volta
    ps2_esito_macchina(&P, false);
    macchina(0xF2);
    MACCHINA(0xFA, 0xAB, 0x83, 0xF0, 0x16);
    // interrotta una risposta: si rimanda per prima
    macchina(0xF2);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xFA);
    ps2_esito_macchina(&P, false);
    MACCHINA(0xFA, 0xAB, 0x83);
    // reset con un tasto in viaggio: se torna indietro non si rimanda
    ps2_tasto(&P, TASTO_1, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0x16);
    macchina(0xFF);
    ps2_esito_macchina(&P, false);
    MACCHINA(0xFA);
    ora += PS2_ATTESA_AA_MS;
    MACCHINA(0xAA);
}

static void test_senza_tastiera(void) {
    ora = 5000;
    ps2_init(&P, ora);
    VERO(alla_tastiera() == 0xFF);   // reset: nessuna risposta
    ps2_tempo(&P, ora + PS2_ATTESA_RESET_MS - 1);
    VERO(P.kb == PS2_KB_RESET);
    ps2_tempo(&P, ora += PS2_ATTESA_RESET_MS);
    VERO(P.kb == PS2_KB_LIBERA && !P.kb_presente && P.kb_riavvia);
    P.kb_riavvia = false;   // l'hardware riparte
    // la chiavetta risponde da sola
    reset_macchina();
    VERO(alla_tastiera() == 0xFF);   // si riprova il reset
    ps2_tempo(&P, ora += PS2_ATTESA_RESET_MS);
    P.kb_riavvia = false;
    macchina(0xED); macchina(0x02); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == -1);     // le luci non si mandano a una tastiera che non c'e'
    ps2_tasto(&P, TASTO_1, true); ps2_tasto(&P, TASTO_1, false);
    MACCHINA(0x16, 0xF0, 0x16);
    // la tastiera viene collegata: autotest AA, e si riaccendono le luci
    ps2_da_tastiera(&P, 0xAA, ora);
    VERO(P.kb_presente);
    VERO(alla_tastiera() == 0xED); ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x02); ps2_da_tastiera(&P, 0xFA, ora);
    NIENTE_ALLA_MACCHINA();
    ps2_da_tastiera(&P, 0x1C, ora); MACCHINA(0x1C);
    // comando senza risposta: la tastiera e' stata staccata. Prima si riprova, poi e' assente
    macchina(0xED); macchina(0x00); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == -1);             // il comando aspetta il silenzio dopo il tasto
    ora += PS2_SILENZIO_MS;
    VERO(alla_tastiera() == 0xED);
    for (unsigned i = 0; i < PS2_TENTATIVI; i++) {
        ps2_tempo(&P, ora += PS2_ATTESA_RISPOSTA_MS);
        VERO(P.kb_presente && !P.kb_riavvia);
        VERO(alla_tastiera() == 0xED);
    }
    ps2_tempo(&P, ora += PS2_ATTESA_RISPOSTA_MS);
    VERO(!P.kb_presente && P.kb_riavvia && P.kb == PS2_KB_LIBERA);
    VERO(alla_tastiera() == -1);
    // nel set 1 AA e' un tasto (Maiuscole sinistro rilasciato), non l'autotest
    P.kb_riavvia = false;
    macchina(0xF0); macchina(0x01); MACCHINA(0xFA, 0xFA);
    ps2_da_tastiera(&P, 0xAA, ora);
    MACCHINA(0xAA);
    while (alla_tastiera() >= 0) ps2_da_tastiera(&P, 0xFA, ora);
}

// --- passante e luci (docs/2026-12-03-passante-bloc-num.md) ---

// Accensione, reset della macchina e della tastiera vera.
static void accendi_con_tastiera(void) {
    accendi();
    reset_macchina();
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
}

// La tastiera vera fa un comando con argomento fino in fondo.
static void tastiera_conferma(uint8_t cmd, uint8_t arg) {
    VERO(alla_tastiera() == cmd); ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == arg); ps2_da_tastiera(&P, 0xFA, ora);
    VERO(P.kb == PS2_KB_LIBERA);
}

// Bloc Num premuto in fretta: a ogni pressione la macchina cambia le luci, e il rilascio
// della tastiera arriva mentre il comando e' in coda. Alla macchina arriva tutto, in ordine.
static void test_bloc_num_in_fretta(void) {
    accendi_con_tastiera();
    uint8_t led = 0;
    for (int i = 0; i < 10; i++) {
        ps2_da_tastiera(&P, 0x77, ora); MACCHINA(0x77);   // premuto
        ora += 2;
        led ^= 2;
        macchina(0xED); MACCHINA(0xFA);
        macchina(led); MACCHINA(0xFA);
        ps2_da_tastiera(&P, 0xF0, ora);                   // rilasciato, a meta'
        VERO(alla_tastiera() == -1);                      // il comando aspetta la fine del tasto
        MACCHINA(0xF0);
        ps2_da_tastiera(&P, 0x77, ora += 1);
        MACCHINA(0x77);
        VERO(alla_tastiera() == -1);                      // e un po' di silenzio
        ora += PS2_SILENZIO_MS - 1;
        VERO(alla_tastiera() == -1);
        ora += 1;
        tastiera_conferma(0xED, led);
        ora += 20;
        ps2_tempo(&P, ora);
    }
    VERO(alla_tastiera() == -1);
    NIENTE_ALLA_MACCHINA();
    VERO(ps2_vuoto(&P));
}

// Tasto rimasto a meta' (F0 senza seguito): il comando non resta fermo oltre PS2_ATTESA_TASTO_MS.
static void test_comando_dopo_tasto_a_meta(void) {
    accendi_con_tastiera();
    ps2_da_tastiera(&P, 0xF0, ora); MACCHINA(0xF0);
    // il tasto a meta' riparte da capo dopo le risposte (docs/2026-12-06-passante-tempi-pc.md)
    macchina(0xED); macchina(0x04); MACCHINA(0xFA, 0xFA, 0xF0);
    ora += PS2_ATTESA_TASTO_MS - 1;
    VERO(alla_tastiera() == -1);
    ora += 1;
    tastiera_conferma(0xED, 0x04);
    NIENTE_ALLA_MACCHINA();   // il tasto rimasto a meta' si abbandona
    VERO(P.in_corso == 0);
    // Pausa a meta' (E1 14): anche qui si aspetta la fine
    ps2_tempo(&P, ora);
    ps2_da_tastiera(&P, 0xE1, ora); ps2_da_tastiera(&P, 0x14, ora);
    macchina(0xED); macchina(0x00); MACCHINA(0xFA, 0xFA, 0xE1, 0x14);
    ora += 10;
    VERO(alla_tastiera() == -1);
    const uint8_t resto[6] = { 0x77, 0xE1, 0xF0, 0x14, 0xF0, 0x77 };
    for (int i = 0; i < 6; i++) ps2_da_tastiera(&P, resto[i], ora);
    MACCHINA(0x77, 0xE1, 0xF0, 0x14, 0xF0, 0x77);
    VERO(alla_tastiera() == -1);
    ora += PS2_SILENZIO_MS;
    tastiera_conferma(0xED, 0x00);
}

// Tre cambi di luce mentre un comando e' in corso: alla tastiera va solo l'ultimo stato.
static void test_luci_solo_ultimo_stato(void) {
    accendi_con_tastiera();
    macchina(0xED); macchina(0x00); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == 0xED);                     // in corso
    macchina(0xED); macchina(0x01); macchina(0xED); macchina(0x03); macchina(0xED); macchina(0x04);
    MACCHINA(0xFA, 0xFA, 0xFA, 0xFA, 0xFA, 0xFA);
    VERO(P.c_n == 1);
    ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x00); ps2_da_tastiera(&P, 0xFA, ora);
    tastiera_conferma(0xED, 0x04);
    VERO(alla_tastiera() == -1);
    // con altri comandi in coda l'ordine resta, e le luci restano una sola
    macchina(0xED); macchina(0x02); macchina(0xF3); macchina(0x20); macchina(0xED); macchina(0x06);
    MACCHINA(0xFA, 0xFA, 0xFA, 0xFA, 0xFA, 0xFA);
    tastiera_conferma(0xED, 0x06);
    tastiera_conferma(0xF3, 0x20);
    VERO(alla_tastiera() == -1);
}

// Byte rovinato mentre si aspetta la conferma: si chiede di rimandarlo.
static void test_errore_durante_comando(void) {
    accendi_con_tastiera();
    macchina(0xED); macchina(0x02); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == 0xED);
    ps2_errore_tastiera(&P, ora);                       // la conferma arriva rovinata
    VERO(alla_tastiera() == 0xFE);
    ps2_da_tastiera(&P, 0xFA, ora);                     // rimandata
    VERO(alla_tastiera() == 0x02);
    ps2_errore_tastiera(&P, ora);                       // un tasto arrivato rovinato, prima della conferma
    VERO(alla_tastiera() == 0xFE);
    ps2_da_tastiera(&P, 0x1C, ora);                     // rimandato: passa
    MACCHINA(0x1C);
    VERO(P.kb == PS2_KB_ARGOMENTO);
    ps2_da_tastiera(&P, 0xFA, ora);
    VERO(P.kb == PS2_KB_LIBERA);
    // sempre rovinato: dopo PS2_TENTATIVI non si chiede piu', decide l'attesa a vuoto
    ora += PS2_SILENZIO_MS;
    macchina(0xED); macchina(0x00); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == 0xED);
    for (unsigned i = 0; i < PS2_TENTATIVI; i++) { ps2_errore_tastiera(&P, ora); VERO(alla_tastiera() == 0xFE); }
    ps2_errore_tastiera(&P, ora);
    VERO(alla_tastiera() == -1);
    ps2_tempo(&P, ora += PS2_ATTESA_RISPOSTA_MS);
    VERO(!P.kb_presente && P.kb_riavvia);
}

// Nessuna conferma: si rifa' il comando da capo; la tastiera che torna riceve di nuovo le luci.
static void test_nessuna_risposta(void) {
    accendi_con_tastiera();
    macchina(0xED); macchina(0x02); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == 0xED); ps2_da_tastiera(&P, 0xFA, ora);
    VERO(alla_tastiera() == 0x02);                      // la conferma dell'argomento non arriva
    ps2_tempo(&P, ora += PS2_ATTESA_RISPOSTA_MS - 1);
    VERO(alla_tastiera() == -1);
    ps2_tempo(&P, ora += 1);
    tastiera_conferma(0xED, 0x02);                      // di nuovo da capo
    VERO(P.kb_presente && !P.kb_riavvia);
    // tastiera staccata: dopo i tentativi e' assente, le luci non le vanno piu'
    macchina(0xED); macchina(0x03); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == 0xED);
    for (unsigned i = 0; i < PS2_TENTATIVI; i++) {
        ps2_tempo(&P, ora += PS2_ATTESA_RISPOSTA_MS);
        VERO(alla_tastiera() == 0xED);
    }
    ps2_tempo(&P, ora += PS2_ATTESA_RISPOSTA_MS);
    VERO(!P.kb_presente && P.kb_riavvia && P.kb == PS2_KB_LIBERA);
    P.kb_riavvia = false;
    macchina(0xED); macchina(0x01); MACCHINA(0xFA, 0xFA);
    VERO(alla_tastiera() == -1);
    // torna e manda un tasto: il tasto passa e le luci giuste ripartono
    ps2_da_tastiera(&P, 0x1C, ora);
    VERO(P.kb_presente);
    MACCHINA(0x1C);
    ora += PS2_SILENZIO_MS;
    tastiera_conferma(0xED, 0x01);
    VERO(alla_tastiera() == -1);
    VERO(ps2_vuoto(&P));
}

// Tante scritture di seguito, con la tastiera vera che scrive intanto: alla fine tutto vuoto.
static void test_niente_si_accumula(void) {
    accendi();
    reset_macchina();
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    unsigned mandati = 0, attesi = 0;
    uint8_t out[64];
    for (int giro = 0; giro < 3; giro++) {
        for (int i = 0; i < 1000; i++) {
            uint8_t hid = (uint8_t)(TASTO_1 + (i % 10));
            while (!ps2_tasto(&P, hid, true)) mandati += (unsigned)alla_macchina(out, sizeof(out));
            while (!ps2_tasto(&P, hid, false)) mandati += (unsigned)alla_macchina(out, sizeof(out));
            attesi += 3;
            if (i % 7 == 0) { ps2_da_tastiera(&P, 0xE0, ora); ps2_da_tastiera(&P, 0x74, ora); attesi += 2; }
            if (i % 50 == 0) { macchina(0xED); macchina((uint8_t)(i & 7)); attesi += 2;
                while (alla_tastiera() >= 0) ps2_da_tastiera(&P, 0xFA, ora); }
            ora += 3;
            ps2_tempo(&P, ora);
        }
        mandati += (unsigned)alla_macchina(out, sizeof(out));
        VERO(ps2_vuoto(&P));
        VERO(P.r_n == 0 && P.t_n == 0 && P.n_n == 0 && P.c_n == 0);
    }
    VERO(mandati == attesi);
}

// --- tempi verso il PC (docs/2026-12-06-passante-tempi-pc.md) ---

// Un comando della macchina a meta' di un tasto: dopo le risposte il tasto riparte dal primo byte.
static void test_tasto_da_capo(void) {
    accendi_con_tastiera();
    uint8_t b;

    // Bloc Num rilasciato: F0 arrivato, la macchina cambia le luci, poi 77. Mai F0 FA 77.
    ps2_da_tastiera(&P, 0xF0, ora); MACCHINA(0xF0);
    macchina(0xED); macchina(0x02);
    ps2_da_tastiera(&P, 0x77, ora += 1);
    MACCHINA(0xFA, 0xFA, 0xF0, 0x77);
    ora += PS2_SILENZIO_MS;
    tastiera_conferma(0xED, 0x02);

    // tasto arrivato tutto: un comando dopo non lo rimanda
    ps2_da_tastiera(&P, 0x77, ora); MACCHINA(0x77);
    macchina(0xF2); MACCHINA(0xFA, 0xAB, 0x83);

    // "Freccia giu'" rilasciata (E0 F0 72), interrotta sul secondo byte da un comando
    ps2_da_tastiera(&P, 0xE0, ora); ps2_da_tastiera(&P, 0xF0, ora); ps2_da_tastiera(&P, 0x72, ora);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xE0); ps2_esito_macchina(&P, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0); ps2_esito_macchina(&P, false);
    macchina(0xF2);
    MACCHINA(0xFA, 0xAB, 0x83, 0xE0, 0xF0, 0x72);

    // interrotta sull'ultimo byte (la macchina ferma la linea senza comando): da capo
    ps2_da_tastiera(&P, 0xE0, ora); ps2_da_tastiera(&P, 0xF0, ora); ps2_da_tastiera(&P, 0x72, ora);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xE0); ps2_esito_macchina(&P, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0); ps2_esito_macchina(&P, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0x72); ps2_esito_macchina(&P, false);
    MACCHINA(0xE0, 0xF0, 0x72);

    // comando arrivato con F0 in viaggio, e F0 arriva: il tasto non e' finito, da capo
    ps2_da_tastiera(&P, 0xF0, ora);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0);
    macchina(0xF2);
    ps2_esito_macchina(&P, true);
    ps2_da_tastiera(&P, 0x77, ora);
    MACCHINA(0xFA, 0xAB, 0x83, 0xF0, 0x77);

    // comando arrivato con l'ultimo byte in viaggio, che arriva: il tasto e' finito, niente da rimandare
    ps2_da_tastiera(&P, 0xF0, ora); ps2_da_tastiera(&P, 0x77, ora);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0); ps2_esito_macchina(&P, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0x77);
    macchina(0xF2);
    ps2_esito_macchina(&P, true);
    MACCHINA(0xFA, 0xAB, 0x83);

    // tasto della chiavetta (F0 16) interrotto sul secondo byte
    ps2_tasto(&P, TASTO_1, true); MACCHINA(0x16);
    ps2_tasto(&P, TASTO_1, false);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0); ps2_esito_macchina(&P, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0x16); ps2_esito_macchina(&P, false);
    macchina(0xEE);
    MACCHINA(0xEE, 0xF0, 0x16);

    // FE dalla macchina: si rimanda solo l'ultimo byte, il tasto continua
    ps2_da_tastiera(&P, 0xF0, ora); MACCHINA(0xF0);
    macchina(0xFE);
    ps2_da_tastiera(&P, 0x77, ora);
    MACCHINA(0xF0, 0x77);

    // parita' sbagliata dalla macchina a meta' tasto: FE, poi il tasto da capo
    ps2_da_tastiera(&P, 0xF0, ora); MACCHINA(0xF0);
    ps2_errore_macchina(&P);
    ps2_da_tastiera(&P, 0x77, ora);
    MACCHINA(0xFE, 0xF0, 0x77);

    // Pausa (8 byte) interrotta a meta': ripartono tutti e 8
    const uint8_t pausa[8] = { 0xE1, 0x14, 0x77, 0xE1, 0xF0, 0x14, 0xF0, 0x77 };
    for (int i = 0; i < 8; i++) ps2_da_tastiera(&P, pausa[i], ora);
    for (int i = 0; i < 4; i++) { VERO(ps2_per_macchina(&P, ora, &b) && b == pausa[i]); ps2_esito_macchina(&P, true); }
    VERO(ps2_per_macchina(&P, ora, &b) && b == pausa[4]); ps2_esito_macchina(&P, false);
    macchina(0xF2);
    MACCHINA(0xFA, 0xAB, 0x83, 0xE1, 0x14, 0x77, 0xE1, 0xF0, 0x14, 0xF0, 0x77);

    // ripetuto: il tasto da parte si svuota ogni volta
    uint8_t led = 0;
    for (int giro = 0; giro < 3; giro++) {
        ora += PS2_ATTESA_TASTO_MS;
        ps2_tempo(&P, ora);
        led ^= 2;
        ps2_da_tastiera(&P, 0xF0, ora); MACCHINA(0xF0);
        macchina(0xED); macchina(led);
        ps2_da_tastiera(&P, 0x77, ora += 1);
        MACCHINA(0xFA, 0xFA, 0xF0, 0x77);
        ora += PS2_SILENZIO_MS;
        tastiera_conferma(0xED, led);
        VERO(P.in_corso == 0 && P.tasto_n == 0 && P.tasto_pos == 0 && !P.tasto_da_capo);
    }
    VERO(ps2_vuoto(&P));
}

// Reset: FA subito, AA a fine autotest; intanto niente tasti, ma i comandi hanno risposta.
static void test_aa_dopo_autotest(void) {
    accendi_con_tastiera();
    macchina(0xFF); MACCHINA(0xFA);
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    ps2_tasto(&P, TASTO_1, true); ps2_tasto(&P, TASTO_1, false);
    ps2_da_tastiera(&P, 0x1C, ora);
    ora += 200;
    NIENTE_ALLA_MACCHINA();
    VERO(!ps2_vuoto(&P));
    macchina(0xF2); MACCHINA(0xFA, 0xAB, 0x83);
    // un altro reset fa ripartire il mezzo secondo (e svuota, come una tastiera vera)
    ora += 200;
    macchina(0xFF); MACCHINA(0xFA);
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    ps2_tasto(&P, (uint8_t)(TASTO_1 + 1), true); ps2_tasto(&P, (uint8_t)(TASTO_1 + 1), false);   // "2"
    ora += PS2_ATTESA_AA_MS - 1;
    NIENTE_ALLA_MACCHINA();
    ora += 1;
    MACCHINA(0xAA, 0x1E, 0xF0, 0x1E);
    VERO(ps2_vuoto(&P));
}

// --- prova5 (docs/2026-12-08-prova5-passante-ps2.md) ---

// Trama di 11 bit come la legge il PIO della tastiera (bit 0 inizio ... bit 10 fine), non invertita.
static uint32_t undici(uint8_t b) { return (ps2_trama(b) ^ 0x7FFu) & 0x7FFu; }

static void test_trama_undici_bit(void) {
    for (unsigned b = 0; b < 256; b++) {
        uint32_t t = undici((uint8_t)b);
        VERO(ps2_trama_esito(t) == PS2_TRAMA_OK);
        VERO((uint8_t)(t >> 1) == b);
        VERO(ps2_trama_esito(t ^ 0x001u) == PS2_TRAMA_INIZIO);
        VERO(ps2_trama_esito(t ^ 0x200u) == PS2_TRAMA_PARITA);
        VERO(ps2_trama_esito(t ^ 0x400u) == PS2_TRAMA_FINE);
        for (unsigned k = 1; k <= 8; k++) VERO(ps2_trama_esito(t ^ (1u << k)) == PS2_TRAMA_PARITA);
    }
    // Byte "scivolati" di un colpo di clock: due trame di seguito lette un bit avanti o indietro.
    // Con la sola parita' ne passa circa la meta'; con inizio, parita' e fine molti meno.
    unsigned solo_parita = 0, tutti = 0, prove = 0;
    for (unsigned a = 0; a < 256; a++) for (unsigned c = 0; c < 256; c += 7) {
        uint32_t due = undici((uint8_t)a) | (undici((uint8_t)c) << 11);
        uint32_t avanti = (due >> 1) & 0x7FFu;            // un colpo perso
        uint32_t indietro = ((due << 1) | 1u) & 0x7FFu;   // un colpo in piu' (la linea era alta)
        uint32_t letti[2] = { avanti, indietro };
        for (int i = 0; i < 2; i++) {
            prove++;
            if (ps2_parita_ok((letti[i] >> 1) & 0x1FFu)) solo_parita++;
            if (ps2_trama_esito(letti[i]) == PS2_TRAMA_OK) tutti++;
        }
    }
    VERO(solo_parita * 10u > prove * 4u);   // oltre il 40%
    VERO(tutti * 8u < prove);               // meno di uno su otto
}

static void test_rilascia_modificatori(void) {
    accendi();
    reset_macchina();
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    VERO(!ps2_da_mandare(&P));
    VERO(ps2_rilascia_modificatori(&P));
    VERO(ps2_da_mandare(&P));
    MACCHINA(0xF0, 0x14, 0xF0, 0x11, 0xF0, 0x12, 0xE0, 0xF0, 0x14, 0xE0, 0xF0, 0x11,
             0xF0, 0x59, 0xE0, 0xF0, 0x1F, 0xE0, 0xF0, 0x27);
    VERO(!ps2_da_mandare(&P));
    // serve posto per tutti e otto: con un tasto in coda si aspetta, e non si mette niente
    VERO(ps2_tasto(&P, TASTO_1, true));
    VERO(!ps2_rilascia_modificatori(&P));
    MACCHINA(0x16);
    VERO(ps2_rilascia_modificatori(&P));
    uint8_t out[64];
    VERO(alla_macchina(out, sizeof(out)) == 20u);
    // set 1: codice + 0x80 (Maiuscole sinistro rilasciato = AA)
    macchina(0xF0); macchina(0x01); MACCHINA(0xFA, 0xFA);
    VERO(ps2_rilascia_modificatori(&P));
    MACCHINA(0x9D, 0xB8, 0xAA, 0xE0, 0x9D, 0xE0, 0xB8, 0xB6, 0xE0, 0xDB, 0xE0, 0xDC);
    // set 3: niente
    macchina(0xF0); macchina(0x03); MACCHINA(0xFA, 0xFA);
    VERO(ps2_rilascia_modificatori(&P));
    NIENTE_ALLA_MACCHINA();
}

// Sblocco del lato PC: per la parte pura e' un invio interrotto. Il tasto riparte da capo,
// una risposta in viaggio torna davanti, e non si perde niente.
static void test_sblocco(void) {
    accendi();
    reset_macchina();
    VERO(alla_tastiera() == 0xFF); ps2_da_tastiera(&P, 0xFA, ora); ps2_da_tastiera(&P, 0xAA, ora);
    uint8_t b;
    ps2_da_tastiera(&P, 0xE0, ora); ps2_da_tastiera(&P, 0xF0, ora); ps2_da_tastiera(&P, 0x75, ora);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xE0); ps2_esito_macchina(&P, true);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xF0);
    ora += 1000;                          // fermo da un secondo: sblocco
    ps2_esito_macchina(&P, false);
    VERO(ps2_da_mandare(&P));
    MACCHINA(0xE0, 0xF0, 0x75);
    macchina(0xEE);
    VERO(ps2_per_macchina(&P, ora, &b) && b == 0xEE);
    ora += 1000;
    ps2_esito_macchina(&P, false);
    MACCHINA(0xEE);
    VERO(!ps2_da_mandare(&P));
    VERO(ps2_vuoto(&P));
}

int main(void) {
    test_trama();
    test_trama_undici_bit();
    test_rilascia_modificatori();
    test_sblocco();
    test_comandi();
    test_tasti_chiavetta();
    test_tra_i_tasti();
    test_interrotto();
    test_senza_tastiera();
    test_bloc_num_in_fretta();
    test_comando_dopo_tasto_a_meta();
    test_luci_solo_ultimo_stato();
    test_errore_durante_comando();
    test_nessuna_risposta();
    test_niente_si_accumula();
    test_tasto_da_capo();
    test_aa_dopo_autotest();
    printf("test_ps2: %d controlli, %d falliti\n", controlli, fallimenti);
    return fallimenti ? 1 : 0;
}
