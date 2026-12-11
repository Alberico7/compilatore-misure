// Diagnosi della PS/2 (docs/2026-12-06-diagnosi-passante-ps2.md, docs/2026-12-08-prova5-passante-ps2.md):
// contatori, registro degli ultimi 64 byte e fotografia del primo blocco, letti tenendo premuto Ferma.
// Parte pura: riceve gli eventi e prepara il testo (solo cifre, "-" e a capo); si prova sul PC
// (test/test_diagnosi.c). Nel firmware c'e' solo con l'opzione CHIAVETTA_DIAGNOSI.
#ifndef DIAGNOSI_H
#define DIAGNOSI_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define DIAG_REGISTRO  64u
#define DIAG_CONTATORI 28u   // numeri 1..27 (lo 0 non si usa)
#define DIAG_FOTO      20u   // numeri 30..49
#define DIAG_TESTO_MAX 2048u // il testo piu' lungo possibile ci sta (controllato nei test)
#define DIAG_VERSIONE  1u

// Contatori (numero = riga "NN-valore" nella lettura)
enum {
    DIAG_C_CONSEGNATI = 1,     // byte arrivati al PC
    DIAG_C_INTERROTTI = 2,     // invii interrotti dal PC
    DIAG_C_DAL_PC = 3,         // byte ricevuti dal PC
    DIAG_C_PARITA_PC = 4,      // errori di parita' dal PC
    DIAG_C_FE_DAL_PC = 5,      // "rimanda" dal PC
    DIAG_C_FF_DAL_PC = 6,      // reset dal PC
    DIAG_C_ED_DAL_PC = 7,      // comandi delle luci dal PC
    DIAG_C_ARG_PERSI = 8,      // argomenti attesi dal PC e mai arrivati
    DIAG_C_DALLA_TASTIERA = 11,
    DIAG_C_PARITA_TASTIERA = 12,
    DIAG_C_ALLA_TASTIERA = 13, // byte mandati alla tastiera (comandi, argomenti, FE)
    DIAG_C_FE_DALLA_TASTIERA = 14,
    DIAG_C_FE_ALLA_TASTIERA = 15,
    DIAG_C_COMANDI_RIFATTI = 16, // comando alla tastiera rifatto per nessuna risposta
    DIAG_C_TASTIERA_ASSENTE = 17,
    DIAG_C_CANE_DA_GUARDIA = 20, // riavvii della chiavetta dal cane da guardia
    DIAG_C_DATI_BASSI = 21,      // sblocchi per la linea dati del PC bassa
    DIAG_C_INIZIO = 22,          // byte della tastiera scartati per il bit di inizio
    DIAG_C_FINE = 23,            // ... per il bit di fine
    DIAG_C_A_META = 24,          // byte della tastiera rimasti a meta'
    DIAG_C_SBLOCCHI = 25,        // sblocchi del lato PC
    DIAG_C_RIPRESE = 26,         // richieste del PC riprese
    DIAG_C_NON_VISTI = 27,       // byte dati per consegnati senza averli visti partire
};

// Tipi delle righe del registro ("T-valore-microsecondi dal precedente")
enum {
    DIAG_R_DAL_PC = 1,
    DIAG_R_AL_PC = 2,            // consegnato
    DIAG_R_AL_PC_INTERROTTO = 3,
    DIAG_R_DALLA_TASTIERA = 4,
    DIAG_R_ALLA_TASTIERA = 5,
    DIAG_R_PARITA_PC = 6,        // valore: i 9 bit ricevuti
    DIAG_R_PARITA_TASTIERA = 7,  // valore: gli 11 bit ricevuti
    DIAG_R_RIPARTENZA_TASTIERA = 8, // valore: 1 tastiera assente, 2 byte a meta'
    DIAG_R_RIPRESA = 9,          // richiesta del PC ripresa
    DIAG_R_TRAMA_TASTIERA = 10,  // inizio o fine sbagliati; valore: gli 11 bit
    DIAG_R_SBLOCCO = 11,         // valore: condizione (1 byte senza esito, 2 clock basso, 3 dati bassi)
};

// Fotografia: numero = 30 + indice
enum {
    DIAG_F_CONDIZIONE = 0,    // 30: 1 byte senza esito, 2 clock del PC basso, 3 dati del PC bassi
    DIAG_F_PICO_DATI = 1,     // 31: 1 = il Pico tira la linea dati del PC
    DIAG_F_PICO_CLOCK = 2,    // 32: 1 = il Pico tira il clock del PC
    DIAG_F_DATI = 3,          // 33: livello della linea dati del PC
    DIAG_F_CLOCK = 4,         // 34: livello del clock del PC
    DIAG_F_PC_PIO = 5,        // 35: punto del programma PIO del lato PC
    DIAG_F_IRQ0 = 6,          // 36: "occupato"
    DIAG_F_IRQ4 = 7,          // 37: "invio interrotto"
    DIAG_F_IN_VOLO = 8,       // 38: byte in viaggio verso il PC
    DIAG_F_PARTITO = 9,       // 39: quel byte e' stato visto partire
    DIAG_F_MS_VOLO = 10,      // 40: millisecondi da quando il byte in viaggio e' stato dato al PIO
    DIAG_F_RISPOSTE = 11,     // 41: risposte in coda
    DIAG_F_TASTIERA = 12,     // 42: byte della tastiera in coda
    DIAG_F_NOSTRI = 13,       // 43: tasti della chiavetta in coda
    DIAG_F_IN_CORSO = 14,     // 44: tasto in corso (0, 1 tastiera, 2 chiavetta)
    DIAG_F_ABILITATA = 15,    // 45: il PC non ha fermato la tastiera (F5)
    DIAG_F_KB = 16,           // 46: stato verso la tastiera (0 libera, 1 comando, 2 argomento, 3 reset)
    DIAG_F_SECONDI = 17,      // 47: secondi dall'accensione
    DIAG_F_TX_VUOTA = 18,     // 48: coda di uscita del PIO del lato PC vuota
    DIAG_F_AA = 19,           // 49: in attesa di mandare AA dopo un reset
};

typedef struct {
    uint8_t tipo;
    uint16_t valore;
    uint32_t dt_us;
} diag_riga_t;

typedef struct {
    uint32_t firma;               // DIAG_FIRMA: i dati sono validi (dopo un riavvio restano)
    uint32_t contatori[DIAG_CONTATORI];
    diag_riga_t registro[DIAG_REGISTRO];
    uint8_t testa, n;             // riga piu' vecchia e numero di righe
    bool c_e_ultimo;
    uint32_t t_ultimo_us;
    bool fermo;                   // dopo la prima fotografia il registro non cambia piu'
    bool foto_presente;
    uint32_t foto[DIAG_FOTO];
} diag_t;

// All'accensione: se i dati non sono validi (prima accensione, corrente tolta) si riparte da zero.
void diag_avvia(diag_t *d);
void diag_azzera(diag_t *d);
void diag_conta(diag_t *d, unsigned numero);
void diag_evento(diag_t *d, uint8_t tipo, uint16_t valore, uint32_t ora_us);
// La prima volta salva la fotografia e ferma il registro; le volte dopo non fa niente.
void diag_foto(diag_t *d, const uint32_t foto[DIAG_FOTO]);
// Testo da scrivere: righe di sole cifre e "-", separate da '\n'. Restituisce la lunghezza
// (senza lo zero finale), oppure 0 se non ci sta in max.
size_t diag_testo(const diag_t *d, char *out, size_t max);

#endif
