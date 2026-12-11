// Test della diagnosi della PS/2 (docs/2026-12-08-prova5-passante-ps2.md), sul PC:
//   cc -std=c11 -Wall -Wextra -Werror -Isrc test/test_diagnosi.c src/diagnosi.c -o test_diagnosi && ./test_diagnosi
#include "../src/diagnosi.h"

#include <stdio.h>
#include <string.h>

static int fallimenti = 0, controlli = 0;
#define VERO(c) do { controlli++; if (!(c)) { fallimenti++; \
    printf("  FALLITO %s:%d: %s\n", __FILE__, __LINE__, #c); } } while (0)

static diag_t D;
static char testo[DIAG_TESTO_MAX];

static bool solo_cifre(const char *t, size_t n) {
    for (size_t i = 0; i < n; i++)
        if (!((t[i] >= '0' && t[i] <= '9') || t[i] == '-' || t[i] == '\n')) return false;
    return true;
}

static void test_avvio(void) {
    memset(&D, 0xA5, sizeof(D));   // memoria non inizializzata (prima accensione)
    diag_avvia(&D);
    diag_t vuota;
    diag_azzera(&vuota);
    VERO(memcmp(&D, &vuota, sizeof(D)) == 0);
    // dopo un riavvio i dati restano
    diag_conta(&D, DIAG_C_INIZIO);
    diag_evento(&D, DIAG_R_DAL_PC, 0xED, 100);
    diag_avvia(&D);
    VERO(D.contatori[DIAG_C_INIZIO] == 1 && D.n == 1);
    // indici fuori posto: si riparte da zero
    D.n = DIAG_REGISTRO + 1;
    diag_avvia(&D);
    VERO(D.n == 0 && D.contatori[DIAG_C_INIZIO] == 0);
    diag_conta(&D, 0);
    diag_conta(&D, DIAG_CONTATORI);   // fuori elenco: non scrive fuori
    VERO(D.contatori[0] == 1);
}

static void test_registro(void) {
    diag_azzera(&D);
    for (unsigned i = 0; i < 100; i++) diag_evento(&D, DIAG_R_AL_PC, (uint16_t)i, 1000u + i * 50u);
    VERO(D.n == DIAG_REGISTRO);
    VERO(D.registro[D.testa].valore == 100 - DIAG_REGISTRO);   // la piu' vecchia rimasta
    VERO(D.registro[D.testa].dt_us == 50);
    diag_evento(&D, DIAG_R_DAL_PC, 1, 1000u + 99u * 50u + 5000000u);
    VERO(D.registro[(D.testa + DIAG_REGISTRO - 1) % DIAG_REGISTRO].dt_us == 999999u);
    // fotografia: la prima ferma il registro, le altre non cambiano niente
    uint32_t f[DIAG_FOTO], g[DIAG_FOTO];
    for (unsigned i = 0; i < DIAG_FOTO; i++) { f[i] = i + 1; g[i] = 77; }
    diag_foto(&D, f);
    diag_t prima;
    memcpy(&prima, &D, sizeof(D));
    diag_evento(&D, DIAG_R_DAL_PC, 2, 999999999u);
    diag_foto(&D, g);
    VERO(memcmp(&D, &prima, sizeof(D)) == 0);
    diag_conta(&D, DIAG_C_SBLOCCHI);   // i contatori invece continuano
    VERO(D.contatori[DIAG_C_SBLOCCHI] == 1);
}

static void test_testo(void) {
    diag_azzera(&D);
    size_t n = diag_testo(&D, testo, sizeof(testo));
    VERO(n > 0 && strcmp(testo, "99-1\n0\n99-0\n") == 0);
    diag_conta(&D, DIAG_C_CONSEGNATI); diag_conta(&D, DIAG_C_CONSEGNATI);
    diag_conta(&D, DIAG_C_INIZIO);
    diag_evento(&D, DIAG_R_DALLA_TASTIERA, 0x1C, 10);
    diag_evento(&D, DIAG_R_TRAMA_TASTIERA, 0x7FF, 1210);
    n = diag_testo(&D, testo, sizeof(testo));
    VERO(strcmp(testo, "99-1\n1-2\n22-1\n0\n4-28-0\n10-2047-1200\n99-0\n") == 0);
    VERO(solo_cifre(testo, n));
    // la fotografia, tutta, prima dello 0
    uint32_t f[DIAG_FOTO] = { 0 };
    f[DIAG_F_CONDIZIONE] = 3; f[DIAG_F_SECONDI] = 125;
    diag_foto(&D, f);
    n = diag_testo(&D, testo, sizeof(testo));
    VERO(strstr(testo, "\n30-3\n31-0\n") != NULL && strstr(testo, "\n47-125\n") != NULL &&
         strstr(testo, "\n49-0\n0\n") != NULL);
    // uguale se lo si prepara due volte; troppo poco posto: 0
    char altro[DIAG_TESTO_MAX];
    VERO(diag_testo(&D, altro, sizeof(altro)) == n && memcmp(altro, testo, n) == 0);
    VERO(diag_testo(&D, altro, n) == 0);
    VERO(diag_testo(&D, altro, n + 1) == n);
    // il testo piu' lungo possibile ci sta
    diag_azzera(&D);
    for (unsigned i = 0; i < DIAG_CONTATORI; i++) D.contatori[i] = 0xFFFFFFFFu;
    for (unsigned i = 0; i < 200; i++) diag_evento(&D, 11, 0xFFFF, i * 2000000u);
    for (unsigned i = 0; i < DIAG_FOTO; i++) f[i] = 0xFFFFFFFFu;
    diag_foto(&D, f);
    n = diag_testo(&D, testo, sizeof(testo));
    VERO(n > 0 && n < DIAG_TESTO_MAX);
    VERO(solo_cifre(testo, n));
}

// Lettura e azzeramento ripetuti: niente cresce, si torna sempre allo stato di partenza.
static void test_niente_cresce(void) {
    diag_t vuota;
    diag_azzera(&vuota);
    size_t lung[3];
    for (int giro = 0; giro < 3; giro++) {
        diag_azzera(&D);
        for (unsigned i = 0; i < 300; i++) {
            diag_conta(&D, 1 + i % 27);
            diag_evento(&D, (uint8_t)(1 + i % 11), (uint16_t)i, i * 700u);
        }
        lung[giro] = diag_testo(&D, testo, sizeof(testo));
        diag_azzera(&D);
        VERO(memcmp(&D, &vuota, sizeof(D)) == 0);
    }
    VERO(lung[0] > 0 && lung[0] == lung[1] && lung[1] == lung[2]);
}

int main(void) {
    test_avvio();
    test_registro();
    test_testo();
    test_niente_cresce();
    printf("test_diagnosi: %d controlli, %d falliti\n", controlli, fallimenti);
    return fallimenti ? 1 : 0;
}
