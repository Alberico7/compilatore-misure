// PS/2 sull'hardware (docs/2026-11-24-chiavetta-ps2.md): due programmi PIO di ps2x2pico
// e la parte pura (ps2.c) sul secondo core. Piedini: GP2 dati e GP3 clock verso la macchina,
// GP4 dati e GP5 clock verso la tastiera vera. Sulla chiavetta USB restano scollegati:
// con la resistenza interna verso l'alto la linea sta ferma e la PS/2 non fa niente.
#ifndef PS2_PIO_H
#define PS2_PIO_H

#include <stdbool.h>
#include <stdint.h>

#define PS2_PIN_MACCHINA 2u   // dati; il clock e' sul piedino dopo (lo chiede il programma PIO)
#define PS2_PIN_TASTIERA 4u

// Da chiamare per prima cosa nel main, prima del chip wireless: il BIOS manda il reset
// alla tastiera subito, e il chip wireless impiega centinaia di millisecondi.
void ps2_pio_avvia(void);
// La macchina ha parlato sulla PS/2 (almeno un comando valido).
bool ps2_pio_attiva(void);
// Si puo' mandare un tasto della chiavetta.
bool ps2_pio_pronta(void);
// Un tasto della chiavetta (codice USB HID). Chiamare solo se ps2_pio_pronta().
void ps2_pio_tasto(uint8_t hid, bool premuto);
// Per il cane da guardia: false se il secondo core e' fermo da piu' di un secondo
// (true se la PS/2 non e' partita). Da chiamare spesso dal primo core.
bool ps2_pio_vivo(uint32_t ora_ms);

#ifdef CHIAVETTA_DIAGNOSI
#include <stddef.h>
// Diagnosi (docs/2026-12-08-prova5-passante-ps2.md). Rilascio di Ctrl, Alt, Maiuscole e Windows verso
// la macchina, prima di scrivere la lettura (un modificatore rimasto premuto la rovinerebbe).
void ps2_pio_rilascia_modificatori(void);
// Ferma la raccolta e prepara il testo della lettura (cifre, "-" e a capo). 0 = non riuscito
// (la raccolta riprende da sola). Dopo un risultato diverso da 0 chiamare sempre ps2_pio_diag_fine.
size_t ps2_pio_diag_inizio(char *testo, size_t max);
// Riprende la raccolta; azzera = si riparte da zero (lettura arrivata fino in fondo).
void ps2_pio_diag_fine(bool azzera);
#endif

#endif
