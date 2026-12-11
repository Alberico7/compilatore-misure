// PS/2 (docs/2026-11-24-chiavetta-ps2.md): la chiavetta e' la tastiera della macchina.
// Risponde da sola ai comandi della macchina, fa il "PC" verso la tastiera vera (se c'e')
// e passa alla macchina i tasti di quella; i tasti della chiavetta entrano solo tra un
// tasto e l'altro della tastiera vera.
// Parte pura: niente hardware, il tempo arriva da fuori; si prova sul PC (test/test_ps2.c).
// La logica dei comandi viene da ps2x2pico di No0ne (MIT): vedi LICENZE-TERZE-PARTI.txt.
#ifndef PS2_H
#define PS2_H

#include <stdbool.h>
#include <stdint.h>

#define PS2_CODA_RISPOSTE  8u    // risposte ai comandi della macchina
#define PS2_CODA_TASTIERA  32u   // byte della tastiera vera da passare alla macchina
#define PS2_CODA_NOSTRI    8u    // tasti della chiavetta (premuto o rilasciato)
#define PS2_CODA_COMANDI   8u    // comandi per la tastiera vera

#define PS2_ATTESA_ARG_MS      100u   // la macchina manda l'argomento subito dopo il comando
#define PS2_ATTESA_RISPOSTA_MS 50u    // una tastiera risponde a un comando entro 20 ms
#define PS2_ATTESA_RESET_MS    1500u  // autotest della tastiera dopo il reset (di solito 0,5 s)
#define PS2_ATTESA_TASTO_MS    50u    // i byte di un tasto arrivano di seguito: oltre, non si aspetta piu'
#define PS2_SILENZIO_MS        3u     // un comando alla tastiera parte dopo questo silenzio dal suo ultimo tasto
#define PS2_TENTATIVI          3u     // rimandi di un comando alla tastiera (FE, errore, nessuna risposta)
#define PS2_ATTESA_AA_MS       500u   // dopo il reset, "pronta" (AA) arriva dopo l'autotest, come una tastiera vera
#define PS2_MAX_TASTO          8u     // byte di un tasto (il piu' lungo e' Pausa)

typedef struct { uint8_t n, b[3]; } ps2_unita_t;   // i byte di un tasto della chiavetta (E0 F0 xx al massimo)

typedef enum {
    PS2_KB_LIBERA = 0,
    PS2_KB_COMANDO,     // mandato un comando, aspetta FA
    PS2_KB_ARGOMENTO,   // mandato l'argomento, aspetta FA
    PS2_KB_RESET,       // mandato FF, aspetta FA e poi AA (autotest)
} ps2_kb_stato_t;

typedef struct { uint8_t cmd, arg; bool ha_arg; } ps2_comando_t;

typedef struct {
    // --- verso la macchina ---
    bool attiva;            // la macchina ha mandato almeno un comando valido
    uint8_t set;            // set di codici: 1, 2 (quello normale) o 3
    bool abilitata;         // F5 ferma i tasti, F4 li riattiva
    uint8_t attesa;         // comando che aspetta l'argomento (ED, F3, F0, FB = lista del set 3), o 0
    uint32_t t_attesa;
    uint8_t led;

    uint8_t risposte[PS2_CODA_RISPOSTE], r_testa, r_n;
    uint8_t tastiera[PS2_CODA_TASTIERA], t_testa, t_n;
    ps2_unita_t nostri[PS2_CODA_NOSTRI];
    uint8_t n_testa, n_n;

    uint8_t in_corso;       // tasto in corso verso la macchina: 0 nessuno, 1 della tastiera vera, 2 nostro
    // I byte del tasto in corso restano qui finche' l'ultimo non e' arrivato: se la macchina
    // interrompe o manda un comando a meta', il tasto riparte dal primo byte
    // (docs/2026-12-06-passante-tempi-pc.md: F0 FA 77 diventerebbe una pressione).
    uint8_t tasto[PS2_MAX_TASTO];
    uint8_t tasto_n;        // byte del tasto gia' presi dalla coda
    uint8_t tasto_pos;      // prossimo byte da mandare
    bool tasto_finito;      // presi tutti i byte del tasto
    bool tasto_da_capo;     // un comando e' arrivato con un byte del tasto in viaggio: deciso all'esito
    uint8_t resto;          // byte ancora attesi di un tasto lungo della tastiera (Pausa)
    uint32_t t_tasto;       // ultimo byte del tasto della tastiera in corso

    bool in_volo;           // byte consegnato all'hardware, in attesa dell'esito
    uint8_t volo, volo_fonte;   // fonte: 0 risposta, 1 tasto, 2 da non rimandare (dopo un reset)
    uint8_t ultimo;         // ultimo byte arrivato alla macchina (per FE)
    bool aa_attesa;         // reset: AA si manda a t_aa + PS2_ATTESA_AA_MS, intanto niente tasti
    uint32_t t_aa;

    // --- verso la tastiera vera ---
    ps2_kb_stato_t kb;
    uint32_t t_kb;
    uint8_t kb_tentativi;
    bool kb_presente;       // ha risposto (o ha mandato qualcosa); falso dopo un'attesa andata a vuoto
    bool kb_riavvia;        // l'hardware deve ripartire: la tastiera non ha risposto
    // Tasti in arrivo dalla tastiera: i comandi partono solo a tasto finito e dopo un po' di silenzio
    // (docs/2026-12-03-passante-bloc-num.md), per non accavallarsi con il resto di un tasto.
    bool kb_recente;        // e' arrivato un tasto da meno di PS2_ATTESA_TASTO_MS
    bool kb_a_meta;         // l'ultimo tasto non e' finito (dopo E0, F0, o a meta' di Pausa)
    uint8_t kb_resto;       // byte ancora attesi di Pausa
    uint32_t t_kb_tasto;    // ultimo byte di un tasto
    ps2_comando_t comandi[PS2_CODA_COMANDI];
    uint8_t c_testa, c_n;
    ps2_comando_t kb_cmd;   // comando in corso
    bool kb_da_mandare;     // c'e' un byte pronto per la tastiera
    uint8_t kb_byte;
} ps2_t;

// Trama di 11 bit per i programmi PIO (start, 8 bit, parita' dispari, stop), invertita:
// un 1 vuol dire "tira la linea a massa".
uint32_t ps2_trama(uint8_t byte);
// 9 bit ricevuti (8 di dati e la parita'): true se la parita' torna.
bool ps2_parita_ok(uint32_t nove_bit);
// 11 bit ricevuti dalla tastiera vera (bit 0 inizio, 1-8 dati, 9 parita', 10 fine):
// il byte si accetta solo con inizio 0, parita' giusta e fine 1
// (docs/2026-12-08-prova5-passante-ps2.md, come QMK e Linux).
typedef enum { PS2_TRAMA_OK = 0, PS2_TRAMA_INIZIO, PS2_TRAMA_PARITA, PS2_TRAMA_FINE } ps2_trama_esito_t;
ps2_trama_esito_t ps2_trama_esito(uint32_t undici_bit);

// All'accensione: dati di base e reset della tastiera vera.
void ps2_init(ps2_t *p, uint32_t ora);

// Dalla macchina: un byte con la parita' giusta, oppure un errore di parita'.
void ps2_da_macchina(ps2_t *p, uint8_t byte, uint32_t ora);
void ps2_errore_macchina(ps2_t *p);
// Prossimo byte da mandare alla macchina (la linea e' libera). false = niente da mandare.
bool ps2_per_macchina(ps2_t *p, uint32_t ora, uint8_t *byte);
// Esito dell'ultimo byte: false = la macchina l'ha interrotto (va rimandato).
void ps2_esito_macchina(ps2_t *p, bool arrivato);

// Dalla tastiera vera: un byte con la parita' giusta, oppure un errore di parita'.
void ps2_da_tastiera(ps2_t *p, uint8_t byte, uint32_t ora);
void ps2_errore_tastiera(ps2_t *p, uint32_t ora);
// Prossimo byte da mandare alla tastiera vera. false = niente.
bool ps2_per_tastiera(ps2_t *p, uint32_t ora, uint8_t *byte);
// C'e' posto per un altro byte della tastiera vera (se no, l'hardware la fa aspettare).
bool ps2_posto_tastiera(const ps2_t *p);

// Tasti della chiavetta, con i codici USB HID (cifre, INVIO, "-" del tastierino).
// false = coda piena (riprovare dopo). Un tasto che la PS/2 non conosce si ignora (true).
bool ps2_tasto(ps2_t *p, uint8_t hid, bool premuto);
bool ps2_posto_tasto(const ps2_t *p);
// Rilascio di Ctrl, Alt, Alt Gr, Maiuscole e dei tasti Windows, sinistri e destri (8 tasti), come
// tasti della chiavetta: toglie un modificatore rimasto premuto per il PC prima della lettura della
// diagnosi. Nel set 3 non fa niente. false = non c'e' posto per tutti (riprovare dopo).
bool ps2_rilascia_modificatori(ps2_t *p);
// C'e' qualcosa che aspetta di andare alla macchina (risposte, tasti, un tasto in corso).
bool ps2_da_mandare(const ps2_t *p);
// Niente in coda e niente in corso, verso la macchina e verso la tastiera.
bool ps2_vuoto(const ps2_t *p);

// Da chiamare spesso: attese finite.
void ps2_tempo(ps2_t *p, uint32_t ora);

#endif
