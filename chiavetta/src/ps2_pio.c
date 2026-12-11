// PS/2 sull'hardware: vedi ps2_pio.h. Avvio dei programmi PIO adattato da ps2x2pico
// (ps2out_program_init e ps2in_program_init, MIT): stessi tempi, calcolati dal clock vero.
//
// I piedini non portano mai la linea a 5 V (e nemmeno a 3,3 V): il valore di uscita resta 0
// e i programmi cambiano solo la direzione (uscita = tira a massa, ingresso = lascia libera).
// La linea alta la danno le resistenze del traslatore e della macchina.
#include "ps2_pio.h"

#include "hardware/clocks.h"
#include "hardware/gpio.h"
#include "hardware/pio.h"
#include "pico/multicore.h"
#include "pico/stdlib.h"
#include "pico/util/queue.h"
#include "ps2.h"
#ifdef CHIAVETTA_DIAGNOSI
#include "diagnosi.h"
#include "hardware/watchdog.h"
#include "pico/platform.h"
#endif
#include "ps2in.pio.h"
#include "ps2out.pio.h"

// Il chip wireless cerca un PIO libero partendo dal pio2 (pio_claim_free_sm_and_add_program_for_gpio_range
// prova pio2, pio1, pio0) e accende e spegne il suo programma a ogni trasferimento riscrivendo il registro
// CTRL del PIO, che e' comune a tutti i programmi del PIO. Per questo la PS/2, che parte prima, prende pio0
// e pio1: il pio2 resta tutto al chip wireless e nessun registro e' in comune.
// ps2out occupa tutte le 32 istruzioni del suo PIO.
#define PIO_MACCHINA pio1
#define PIO_TASTIERA pio0

// Accende o spegne un programma toccando solo il suo bit (scrittura atomica): pio_sm_set_enabled
// legge e riscrive tutto il registro, e potrebbe cancellare il bit di un altro programma.
static void accendi_sm(PIO pio, uint sm, bool acceso) {
    if (acceso) hw_set_bits(&pio->ctrl, 1u << sm);
    else hw_clear_bits(&pio->ctrl, 1u << sm);
}

// Tempi di ps2x2pico, scritti per 125 MHz: divisore 320 (2,56 us) per la macchina.
// La tastiera gira 4 volte piu' veloce di ps2x2pico (240 invece di 960: 1,92 us), con i ritardi
// di ps2in.pio moltiplicati per 4: il giro di attesa vede in tempo il primo colpo di clock
// (docs/2026-12-11-lettura-tastiera-piu-veloce.md). A 150 MHz il divisore e' 288, intero.
#define HZ_MACCHINA (125000000.0f / 320.0f)
#define HZ_TASTIERA (125000000.0f / 240.0f)

#define CODA_TASTI 16u
#define TASTO_RILASCI 0x200u    // nella coda dei tasti: rilascio di tutti i modificatori (diagnosi)

static ps2_t P;                 // solo il secondo core
static queue_t coda_tasti;      // dal primo core: codice HID | premuto << 8
static volatile bool attiva;
static volatile uint32_t battito;
static bool avviata;
static uint sm_m, sm_t, off_m, off_t;

static uint32_t ora_ms(void) { return to_ms_since_boot(get_absolute_time()); }

static float divisore(float hz) { return (float)clock_get_hz(clk_sys) / hz; }

// Dati e clock (dat, dat + 1): verso l'alto se scollegati, uscita sempre 0, ingressi.
static void prepara_linee(PIO pio, uint sm, uint dat) {
    for (uint pin = dat; pin <= dat + 1; pin++) {
        gpio_pull_up(pin);
        pio_gpio_init(pio, pin);
    }
    pio_sm_set_pins_with_mask(pio, sm, 0, 3u << dat);
    pio_sm_set_pindirs_with_mask(pio, sm, 0, 3u << dat);
}

static void avvia_macchina(void) {
    pio_sm_config c = ps2out_program_get_default_config(off_m);
    uint dat = PS2_PIN_MACCHINA, clk = dat + 1;
    sm_config_set_clkdiv(&c, divisore(HZ_MACCHINA));
    sm_config_set_jmp_pin(&c, clk);
    sm_config_set_set_pins(&c, clk, 1);
    sm_config_set_sideset_pins(&c, dat);
    sm_config_set_out_pins(&c, dat, 1);
    sm_config_set_out_shift(&c, true, true, 11);
    sm_config_set_in_pins(&c, dat);
    sm_config_set_in_shift(&c, true, true, 9);
    pio_sm_init(PIO_MACCHINA, sm_m, off_m, &c);
    prepara_linee(PIO_MACCHINA, sm_m, dat);
    pio_interrupt_clear(PIO_MACCHINA, sm_m);
    pio_interrupt_clear(PIO_MACCHINA, sm_m + 4);
    accendi_sm(PIO_MACCHINA, sm_m, true);
}

static void avvia_tastiera(void) {
    pio_sm_config c = ps2in_program_get_default_config(off_t);
    uint dat = PS2_PIN_TASTIERA, clk = dat + 1;
    sm_config_set_clkdiv(&c, divisore(HZ_TASTIERA));
    sm_config_set_jmp_pin(&c, clk);
    sm_config_set_set_pins(&c, clk, 1);
    sm_config_set_out_pins(&c, dat, 1);
    sm_config_set_out_shift(&c, true, true, 11);
    sm_config_set_in_pins(&c, dat);
    sm_config_set_in_shift(&c, true, false, 0);
    pio_sm_init(PIO_TASTIERA, sm_t, off_t, &c);
    prepara_linee(PIO_TASTIERA, sm_t, dat);
    accendi_sm(PIO_TASTIERA, sm_t, true);
}

// --- diagnosi (docs/2026-12-08-prova5-passante-ps2.md): solo con CHIAVETTA_DIAGNOSI ---
#ifdef CHIAVETTA_DIAGNOSI
// Resta dopo un riavvio del cane da guardia (non dopo aver tolto la corrente): diag_avvia controlla.
static diag_t __uninitialized_ram(diag);
// Il primo core legge solo con il secondo fermo: chiede la pausa e aspetta che il secondo la veda
// all'inizio di un giro (le scritture del giro prima sono finite).
static volatile bool diag_pausa, diag_pausa_vista;
static bool diag_libera;   // secondo core: in questo giro si puo' scrivere
#define DIAG_CONTA(n) do { if (diag_libera) diag_conta(&diag, (n)); } while (0)
#define DIAG_EVENTO(t, v) do { if (diag_libera) diag_evento(&diag, (t), (uint16_t)(v), time_us_32()); } while (0)
#else
#define DIAG_CONTA(n) do { } while (0)
#define DIAG_EVENTO(t, v) do { (void)(v); } while (0)
#endif

// Byte arrivati dalla tastiera vera, finche' c'e' posto: se la coda e' piena il byte resta
// nel PIO, che tiene il clock a massa, e la tastiera aspetta. Il byte passa solo con inizio,
// parita' e fine giusti; se no si scarta e si chiede di rimandarlo (FE), come per la parita'.
static void leggi_tastiera(uint32_t ora) {
    while (ps2_posto_tastiera(&P) && !pio_sm_is_rx_fifo_empty(PIO_TASTIERA, sm_t)) {
        uint32_t undici = pio_sm_get(PIO_TASTIERA, sm_t) >> 21;
        ps2_trama_esito_t esito = ps2_trama_esito(undici);
        if (esito == PS2_TRAMA_OK) {
            uint8_t b = (uint8_t)(undici >> 1);
            DIAG_EVENTO(DIAG_R_DALLA_TASTIERA, b);
            DIAG_CONTA(DIAG_C_DALLA_TASTIERA);
            if (b == 0xFEu) DIAG_CONTA(DIAG_C_FE_DALLA_TASTIERA);
            ps2_da_tastiera(&P, b, ora);
            continue;
        }
        if (esito == PS2_TRAMA_PARITA) {
            DIAG_EVENTO(DIAG_R_PARITA_TASTIERA, undici);
            DIAG_CONTA(DIAG_C_PARITA_TASTIERA);
        } else {
            DIAG_EVENTO(DIAG_R_TRAMA_TASTIERA, undici);
            DIAG_CONTA(esito == PS2_TRAMA_INIZIO ? DIAG_C_INIZIO : DIAG_C_FINE);
        }
        ps2_errore_tastiera(&P, ora);
    }
}

// La tastiera vera non ha risposto, o un byte e' rimasto a meta': il programma puo' essere fermo
// ad aspettare il suo clock, con la linea dei dati tirata a massa. Si riparte da capo, con le linee libere.
// svuota: si buttano anche i byte rimasti nelle code del PIO (tastiera che non risponde); dopo un byte
// a meta' no, perche' quelli gia' arrivati sono buoni e un comando in uscita deve ancora partire.
static void riavvia_tastiera(bool svuota) {
    accendi_sm(PIO_TASTIERA, sm_t, false);
    if (svuota) pio_sm_clear_fifos(PIO_TASTIERA, sm_t);
    pio_sm_restart(PIO_TASTIERA, sm_t);
    pio_sm_set_pindirs_with_mask(PIO_TASTIERA, sm_t, 0, 3u << PS2_PIN_TASTIERA);
    pio_sm_exec(PIO_TASTIERA, sm_t, pio_encode_jmp(off_t));
    accendi_sm(PIO_TASTIERA, sm_t, true);
}

static bool tastiera_nel_byte(void) {
    uint pc = pio_sm_get_pc(PIO_TASTIERA, sm_t) - off_t;
    return pc >= ps2in_offset_receiveloop && pc <= ps2in_offset_receiveloop + 3u;
}

// Programma del lato PC nella parte che manda un byte (da "send" in poi): il byte e' partito.
static bool macchina_manda(void) {
    return pio_sm_get_pc(PIO_MACCHINA, sm_m) - off_m >= ps2out_offset_sendcheck + 2u;
}

// Il programma e' tornato all'istruzione dopo "sendcheck" (jmp receivecheck): ci arriva solo con il
// registro di uscita vuoto. Se la macchina interrompe, il programma resta fermo sull'IRQ 4 finche'
// non lo si toglie. Subito dopo pio_sm_put c'e' un momento in cui il byte e' gia' nel registro ma il
// programma e' ancora li': per questo conta solo dopo averlo visto partire (docs/2026-12-08-prova5-passante-ps2.md).
static bool di_nuovo_in_attesa(void) {
    return pio_sm_is_tx_fifo_empty(PIO_MACCHINA, sm_m) &&
           pio_sm_get_pc(PIO_MACCHINA, sm_m) == off_m + ps2out_offset_sendcheck + 1u;
}

// Tempi verso la macchina (docs/2026-12-06-passante-tempi-pc.md, docs/2026-12-08-prova5-passante-ps2.md).
#define PAUSA_BYTE_US       1000u    // dopo ogni byte, come HIDman (ps2x2pico #42, ps2pico #7)
#define RICHIESTA_PERSA_US  1000u    // clock alto e dati bassi da tanto: la richiesta non e' stata vista
#define RIPRESA_OGNI_US     10000u   // non piu' spesso di cosi', se la linea dati e' guasta
#define PARTENZA_US         20000u   // byte mai visto partire: si guarda solo se il programma e' tornato fermo
#define SBLOCCO_US          1000000u // fermo da tanto verso la macchina: si riparte (al massimo una volta al secondo)
// Tempi verso la tastiera: un byte dura al massimo 1,1 ms (clock da 10 kHz)
#define BYTE_A_META_US      3000u

// Dati e clock della macchina tutti e due alti: si puo' trasmettere (manuale IBM PC AT).
// Clock basso: la macchina ferma la tastiera. Clock alto e dati bassi: vuole mandare un comando.
static bool macchina_libera(void) {
    return gpio_get(PS2_PIN_MACCHINA) && gpio_get(PS2_PIN_MACCHINA + 1u);
}

// Programma fermo nel suo giro di attesa (non sta ricevendo ne' mandando).
static bool macchina_in_attesa(void) {
    uint pc = pio_sm_get_pc(PIO_MACCHINA, sm_m) - off_m;
    return pc == ps2out_offset_receivecheck || pc == ps2out_offset_sendcheck || pc == ps2out_offset_sendcheck + 1u;
}

// La macchina chiede di parlare ma il programma non l'ha vista (la vede solo se coglie il clock
// che scende): lo si manda a ricevere, come se l'avesse vista. "Occupato" (IRQ 0) come nel percorso normale.
static void riprendi_richiesta(void) {
    accendi_sm(PIO_MACCHINA, sm_m, false);
    pio_sm_exec(PIO_MACCHINA, sm_m, pio_encode_mov(pio_isr, pio_null));
    pio_sm_exec(PIO_MACCHINA, sm_m, pio_encode_irq_set(true, 0));
    pio_sm_exec(PIO_MACCHINA, sm_m, pio_encode_jmp(off_m + ps2out_offset_receive));
    accendi_sm(PIO_MACCHINA, sm_m, true);
}

// Sblocco: il programma del lato PC riparte dall'inizio, con le linee libere e i segnali azzerati.
static void riavvia_macchina(void) {
    accendi_sm(PIO_MACCHINA, sm_m, false);
    pio_sm_clear_fifos(PIO_MACCHINA, sm_m);
    pio_sm_restart(PIO_MACCHINA, sm_m);
    pio_sm_set_pindirs_with_mask(PIO_MACCHINA, sm_m, 0, 3u << PS2_PIN_MACCHINA);
    pio_interrupt_clear(PIO_MACCHINA, sm_m);
    pio_interrupt_clear(PIO_MACCHINA, sm_m + 4);
    pio_sm_exec(PIO_MACCHINA, sm_m, pio_encode_jmp(off_m));
    accendi_sm(PIO_MACCHINA, sm_m, true);
}

// Una condizione che deve durare: true quando e' vera da almeno 'durata' microsecondi.
typedef struct { bool vera; uint32_t da; } durata_t;
static bool dura(durata_t *d, bool vera, uint32_t us, uint32_t durata) {
    if (!vera) { d->vera = false; return false; }
    if (!d->vera) { d->vera = true; d->da = us; }
    return us - d->da >= durata;
}

static void core1(void) {
    multicore_lockout_victim_init();   // la scrittura nella flash ferma questo core un momento
    bool in_volo = false, partito = false;
    uint8_t volo = 0;
    uint32_t t_volo = 0;           // us: byte dato al PIO
    uint32_t fine_byte = 0;        // us: fine dell'ultimo byte con la macchina (mandato o ricevuto)
    uint32_t ultima_ripresa = 0;
    bool ripresa_fatta = false;
    durata_t chiede_d = { 0 }, clock_basso_d = { 0 }, dati_bassi_d = { 0 }, nel_byte_d = { 0 };
    for (;;) {
        battito++;
        uint32_t ora = ora_ms();
        uint32_t us = time_us_32();
#ifdef CHIAVETTA_DIAGNOSI
        __sync_synchronize();
        diag_pausa_vista = diag_pausa;
        diag_libera = !diag_pausa;
        __sync_synchronize();
#endif

        // --- macchina ---
        while (!pio_sm_is_rx_fifo_empty(PIO_MACCHINA, sm_m)) {
            uint32_t nove = pio_sm_get(PIO_MACCHINA, sm_m) >> 23;
            if (ps2_parita_ok(nove)) {
                uint8_t c = (uint8_t)nove;
                DIAG_EVENTO(DIAG_R_DAL_PC, c);
                DIAG_CONTA(DIAG_C_DAL_PC);
                if (c == 0xFEu) DIAG_CONTA(DIAG_C_FE_DAL_PC);
                if (c == 0xFFu) DIAG_CONTA(DIAG_C_FF_DAL_PC);
                if (c == 0xEDu) DIAG_CONTA(DIAG_C_ED_DAL_PC);
                ps2_da_macchina(&P, c, ora);
            } else {
                DIAG_EVENTO(DIAG_R_PARITA_PC, nove);
                DIAG_CONTA(DIAG_C_PARITA_PC);
                ps2_errore_macchina(&P);
            }
            fine_byte = us;   // anche la risposta aspetta un attimo
        }
        if (in_volo && !partito && macchina_manda()) partito = true;
        if (pio_interrupt_get(PIO_MACCHINA, sm_m + 4)) {   // la macchina ha interrotto l'invio
            if (in_volo) {
                DIAG_EVENTO(DIAG_R_AL_PC_INTERROTTO, volo);
                DIAG_CONTA(DIAG_C_INTERROTTI);
                ps2_esito_macchina(&P, false);
                in_volo = false;
                fine_byte = us;
            }
            pio_interrupt_clear(PIO_MACCHINA, sm_m + 4);
        } else if (in_volo && di_nuovo_in_attesa() && (partito || us - t_volo >= PARTENZA_US)) {
            if (!partito) DIAG_CONTA(DIAG_C_NON_VISTI);
            DIAG_EVENTO(DIAG_R_AL_PC, volo);
            DIAG_CONTA(DIAG_C_CONSEGNATI);
            ps2_esito_macchina(&P, true);
            in_volo = false;
            fine_byte = us;
        }
        attiva = P.attiva;

        // Richiesta della macchina non vista: clock alto e dati bassi per piu' di 1 ms,
        // con il programma fermo ad aspettare. Al massimo una volta ogni 10 ms.
        bool chiede = !in_volo && gpio_get(PS2_PIN_MACCHINA + 1u) && !gpio_get(PS2_PIN_MACCHINA) &&
                      macchina_in_attesa();
        if (dura(&chiede_d, chiede, us, RICHIESTA_PERSA_US) &&
            (!ripresa_fatta || us - ultima_ripresa >= RIPRESA_OGNI_US)) {
            DIAG_EVENTO(DIAG_R_RIPRESA, 0);
            DIAG_CONTA(DIAG_C_RIPRESE);
            riprendi_richiesta();
            ripresa_fatta = true;
            ultima_ripresa = us;
            chiede_d.vera = false;
            fine_byte = us;
        }

        // Sblocco (docs/2026-12-08-prova5-passante-ps2.md): fermo da piu' di un secondo verso la macchina.
        bool clk = gpio_get(PS2_PIN_MACCHINA + 1u), dat = gpio_get(PS2_PIN_MACCHINA);
        uint8_t condizione = 0;
        if (in_volo && us - t_volo >= SBLOCCO_US) condizione = 1;
        if (dura(&clock_basso_d, !clk && (in_volo || ps2_da_mandare(&P)), us, SBLOCCO_US)) condizione = 2;
        if (dura(&dati_bassi_d, clk && !dat, us, SBLOCCO_US)) condizione = 3;
        if (condizione) {
#ifdef CHIAVETTA_DIAGNOSI
            if (diag_libera) {
                uint32_t foto[DIAG_FOTO] = { 0 };
                uint32_t oe = PIO_MACCHINA->dbg_padoe;
                foto[DIAG_F_CONDIZIONE] = condizione;
                foto[DIAG_F_PICO_DATI] = (oe >> PS2_PIN_MACCHINA) & 1u;
                foto[DIAG_F_PICO_CLOCK] = (oe >> (PS2_PIN_MACCHINA + 1u)) & 1u;
                foto[DIAG_F_DATI] = dat;
                foto[DIAG_F_CLOCK] = clk;
                foto[DIAG_F_PC_PIO] = pio_sm_get_pc(PIO_MACCHINA, sm_m) - off_m;
                foto[DIAG_F_IRQ0] = pio_interrupt_get(PIO_MACCHINA, sm_m);
                foto[DIAG_F_IRQ4] = pio_interrupt_get(PIO_MACCHINA, sm_m + 4);
                foto[DIAG_F_IN_VOLO] = in_volo;
                foto[DIAG_F_PARTITO] = partito;
                foto[DIAG_F_MS_VOLO] = in_volo ? (us - t_volo) / 1000u : 0;
                foto[DIAG_F_RISPOSTE] = P.r_n;
                foto[DIAG_F_TASTIERA] = P.t_n;
                foto[DIAG_F_NOSTRI] = P.n_n;
                foto[DIAG_F_IN_CORSO] = P.in_corso;
                foto[DIAG_F_ABILITATA] = P.abilitata;
                foto[DIAG_F_KB] = (uint32_t)P.kb;
                foto[DIAG_F_SECONDI] = ora / 1000u;
                foto[DIAG_F_TX_VUOTA] = pio_sm_is_tx_fifo_empty(PIO_MACCHINA, sm_m);
                foto[DIAG_F_AA] = P.aa_attesa;
                DIAG_EVENTO(DIAG_R_SBLOCCO, condizione);
                diag_foto(&diag, foto);
            }
#endif
            DIAG_CONTA(DIAG_C_SBLOCCHI);
            if (condizione == 3) DIAG_CONTA(DIAG_C_DATI_BASSI);
            riavvia_macchina();
            if (in_volo) ps2_esito_macchina(&P, false);   // il tasto riparte da capo, la risposta davanti
            in_volo = partito = false;
            clock_basso_d.vera = dati_bassi_d.vera = chiede_d.vera = false;
            fine_byte = us;
        }

        // tasti della chiavetta dal primo core (TASTO_RILASCI: rilascio dei modificatori)
        uint16_t e;
        while (ps2_posto_tasto(&P) && queue_try_peek(&coda_tasti, &e)) {
            if (e == TASTO_RILASCI) {
                if (!ps2_rilascia_modificatori(&P)) break;   // aspetta che la coda si vuoti
            } else {
                ps2_tasto(&P, (uint8_t)e, (e >> 8) != 0);
            }
            queue_try_remove(&coda_tasti, &e);
        }

        // Un byte parte solo con le linee libere e dopo la pausa dall'ultimo
        // (docs/2026-12-06-passante-tempi-pc.md).
        uint8_t b;
        if (!in_volo && !pio_interrupt_get(PIO_MACCHINA, sm_m) && us - fine_byte >= PAUSA_BYTE_US &&
            macchina_libera() && ps2_per_macchina(&P, ora, &b)) {
            pio_sm_put(PIO_MACCHINA, sm_m, ps2_trama(b));
            in_volo = true;
            partito = false;
            volo = b;
            t_volo = time_us_32();
        }

        // --- tastiera vera ---
        leggi_tastiera(ora);
        if (dura(&nel_byte_d, tastiera_nel_byte(), us, BYTE_A_META_US)) {
            // Byte rimasto a meta': quasi sempre un colpo di clock perso, e per la tastiera il byte e'
            // gia' finito, quindi da sola non lo rimanda. Si riparte da capo (tenendo i byte gia' arrivati)
            // e le si chiede di rimandare l'ultimo (FE), come per la parita'
            // (docs/2026-12-11-lettura-tastiera-piu-veloce.md, "Aggiunta").
            DIAG_EVENTO(DIAG_R_RIPARTENZA_TASTIERA, 2);
            DIAG_CONTA(DIAG_C_A_META);
            leggi_tastiera(ora);
            riavvia_tastiera(false);
            nel_byte_d.vera = false;
            ps2_errore_tastiera(&P, ora);
        } else if (pio_sm_is_tx_fifo_empty(PIO_TASTIERA, sm_t) && ps2_per_tastiera(&P, ora, &b)) {
            DIAG_EVENTO(DIAG_R_ALLA_TASTIERA, b);
            DIAG_CONTA(DIAG_C_ALLA_TASTIERA);
            if (b == 0xFEu) DIAG_CONTA(DIAG_C_FE_ALLA_TASTIERA);
            pio_sm_put(PIO_TASTIERA, sm_t, ps2_trama(b));
        }

        uint8_t attesa_prima = P.attesa, tentativi_prima = P.kb_tentativi;
        ps2_kb_stato_t kb_prima = P.kb;
        ps2_tempo(&P, ora);
        if (attesa_prima && !P.attesa) DIAG_CONTA(DIAG_C_ARG_PERSI);   // qui l'attesa finisce solo per tempo
        if (kb_prima != PS2_KB_LIBERA && P.kb_tentativi != tentativi_prima && P.kb_da_mandare)
            DIAG_CONTA(DIAG_C_COMANDI_RIFATTI);
        if (P.kb_riavvia) {
            P.kb_riavvia = false;
            DIAG_EVENTO(DIAG_R_RIPARTENZA_TASTIERA, 1);
            DIAG_CONTA(DIAG_C_TASTIERA_ASSENTE);
            // Sempre, come prima: il programma puo' essere fermo anche a meta' di un byte ricevuto
            // (all'accensione la tastiera tiene basso il clock e sembra l'inizio di un byte).
            // Prima pero' si leggono i byte gia' arrivati.
            leggi_tastiera(ora);
            riavvia_tastiera(true);
            nel_byte_d.vera = false;
        }
    }
}

void ps2_pio_avvia(void) {
    queue_init(&coda_tasti, sizeof(uint16_t), CODA_TASTI);
    ps2_init(&P, ora_ms());
#ifdef CHIAVETTA_DIAGNOSI
    diag_avvia(&diag);
    if (watchdog_enable_caused_reboot()) diag_conta(&diag, DIAG_C_CANE_DA_GUARDIA);
#endif
    if (!pio_can_add_program(PIO_MACCHINA, &ps2out_program) || !pio_can_add_program(PIO_TASTIERA, &ps2in_program))
        return;   // non succede: i due PIO sono liberi all'avvio. Senza PS/2 la chiavetta USB va lo stesso
    off_m = pio_add_program(PIO_MACCHINA, &ps2out_program);
    off_t = pio_add_program(PIO_TASTIERA, &ps2in_program);
    sm_m = (uint)pio_claim_unused_sm(PIO_MACCHINA, true);
    sm_t = (uint)pio_claim_unused_sm(PIO_TASTIERA, true);
    avvia_macchina();
    avvia_tastiera();
    avviata = true;
    multicore_launch_core1(core1);
}

bool ps2_pio_attiva(void) { return avviata && attiva; }

bool ps2_pio_pronta(void) { return ps2_pio_attiva() && queue_get_level(&coda_tasti) < CODA_TASTI / 2; }

void ps2_pio_tasto(uint8_t hid, bool premuto) {
    uint16_t e = (uint16_t)(hid | (premuto ? 0x100u : 0u));
    queue_try_add(&coda_tasti, &e);
}

bool ps2_pio_vivo(uint32_t ora) {
    static uint32_t visto, t_visto;
    if (!avviata) return true;
    uint32_t b = battito;
    if (b != visto) { visto = b; t_visto = ora; }
    return ora - t_visto < 1000u;
}

#ifdef CHIAVETTA_DIAGNOSI
void ps2_pio_rilascia_modificatori(void) {
    uint16_t e = TASTO_RILASCI;
    queue_try_add(&coda_tasti, &e);
}

size_t ps2_pio_diag_inizio(char *testo, size_t max) {
    diag_pausa = true;
    __sync_synchronize();
    if (avviata) {   // il secondo core gira: si aspetta che veda la pausa, al massimo 50 ms
        uint32_t t0 = time_us_32();
        while (!diag_pausa_vista) {
            if (time_us_32() - t0 > 50000u) { diag_pausa = false; return 0; }
            tight_loop_contents();
        }
    }
    __sync_synchronize();
    size_t n = diag_testo(&diag, testo, max);
    if (!n) diag_pausa = false;
    return n;
}

void ps2_pio_diag_fine(bool azzera) {
    if (azzera) diag_azzera(&diag);
    __sync_synchronize();
    diag_pausa = false;
}
#endif
