// Chiavetta-tastiera per la macchina - Raspberry Pi Pico 2 W.
//
// All'accensione:
//  - pulsante NON premuto: tastiera USB (solo cifre, "-" del tastierino e
//    INVIO) e, se e' impostato un codice, Bluetooth per ricevere i valori;
//  - pulsante premuto: caricamento con il cavo (WebUSB). Niente tastiera,
//    niente Bluetooth.
// La scrittura parte solo dal pulsante. WiFi mai acceso.
// Sulla chiavetta PS/2 (docs/2026-11-24-chiavetta-ps2.md) la stessa scrittura va alla presa
// PS/2 della macchina; la PS/2 gira sempre, anche nel caricamento, perche' la tastiera della
// macchina passa dalla chiavetta.
#include <stdio.h>
#include <string.h>

#include "ble.h"
#include "dati.h"
#include "hardware/gpio.h"
#include "hardware/watchdog.h"
#include "memoria.h"
#include "motore.h"
#include "protocollo.h"
#include "ps2_pio.h"
#include "pico/cyw43_arch.h"
#include "pico/binary_info.h"
#include "pico/stdlib.h"
#include "pico/unique_id.h"
#include "tusb.h"
#include "usb.h"

// Tasti verso GND, resistenza interna verso l'alto. Ferma e Ricomincia sono facoltativi:
// scollegati restano alti, cioe' non premuti (docs/2026-11-14-tastiera-3-tasti.md).
#define PIN_PULSANTE   15   // Scrivi (il pulsante singolo)
#define PIN_FERMA      14
#define PIN_RICOMINCIA 13

static dati_t dati;           // valori in uso
static dati_t nuovi;          // valori appena ricevuti, controllati qui prima di usarli
static motore_t motore;
static memoria_t mem;
static ricevitore_t ric_ble, ric_usb;
static telaio_t telaio;
static bool caricamento;
static sistema_t sistema = { .dati = &dati, .nuovi = &nuovi, .motore = &motore };
static char id_chip[2 * PICO_UNIQUE_BOARD_ID_SIZE_BYTES + 1];   // per il codice di 4 cifre nel nome

static uint32_t ora_ms(void) { return to_ms_since_boot(get_absolute_time()); }

static bool pulsante_premuto(void) { return !gpio_get(PIN_PULSANTE); }

static void ingresso_tasto(uint pin) {
    gpio_init(pin);
    gpio_set_dir(pin, GPIO_IN);
    gpio_pull_up(pin);
}

static void carica_da_memoria(void) {
    memoria_leggi(&mem);
    uint32_t riga;
    if (mem.testo == NULL || dati_analizza(mem.testo, mem.lung, &dati, &riga) != DATI_OK) {
        memset(&dati, 0, sizeof(dati));
        mem.crc = 0;
    }
    sistema.crc = mem.crc;
    sistema.codice = mem.codice;
    memcpy(sistema.nome, mem.nome, sizeof(sistema.nome));
}

static bool salva_testo(const uint8_t *testo, uint32_t lung, void *ctx) {
    (void)ctx;
    return memoria_salva((const char *)testo, lung, sistema.codice);
}

static bool salva_codice(uint32_t codice, void *ctx) {
    (void)ctx;
    memoria_t m;
    memoria_leggi(&m);   // il testo attuale resta
    return memoria_salva(m.testo, m.testo ? m.lung : 0, codice) && memoria_cancella_abbinamenti();
}

// Nome scelto (docs/2026-12-11-nome-scelto-chiavetta.md): si salva tenendo testo e codice, e il
// Bluetooth lo usa subito; l'USB al prossimo collegamento (il PC legge il nome solo allora).
static bool salva_nome(const char *nome, void *ctx) {
    (void)ctx;
    if (!memoria_salva_nome(nome)) return false;
    usb_imposta_nome(nome);
    if (ble_attivo()) ble_cambia_nome(nome);
    return true;
}

// Pacchetto arrivato (dal Bluetooth o dal cavo). 'cavo' abilita il codice.
static size_t elabora(ricevitore_t *r, bool cavo, const uint8_t *p, size_t n, char *out, size_t max) {
    return protocollo_elabora(&sistema, r, cavo, p, n, out, max, ora_ms());
}

static size_t elabora_ble(const uint8_t *p, size_t n, char *out, size_t max) {
    return elabora(&ric_ble, false, p, n, out, max);
}

static void pacchetto_usb(const uint8_t *p, size_t n, void *ctx) {
    (void)ctx;
    char out[96];
    size_t k = elabora(&ric_usb, true, p, n, out, sizeof(out) - 1);
    if (k == 0) return;
    out[k++] = '\n';
    tud_vendor_write(out, (uint32_t)k);
    tud_vendor_write_flush();
}

#define PAUSA_NUOVO_INVIO_MS 1000u   // il sito manda ogni invio tutto di seguito
static uint32_t ultimo_dato_usb;
static bool ricevuto_usb;

static void ciclo_caricamento(uint32_t ora) {
    uint8_t buf[64];
    while (tud_vendor_available()) {
        uint32_t n = tud_vendor_read(buf, sizeof(buf));
        if (n == 0) break;
        // un invio interrotto a meta' non deve rovinare quello dopo
        if (ricevuto_usb && ora - ultimo_dato_usb > PAUSA_NUOVO_INVIO_MS) {
            telaio_azzera(&telaio);
            ric_azzera(&ric_usb);
        }
        ricevuto_usb = true;
        ultimo_dato_usb = ora;
        if (!telaio_aggiungi(&telaio, buf, n, pacchetto_usb, NULL)) {
            const char *e = "ERRORE PACCHETTO 0\n";
            tud_vendor_write(e, (uint32_t)strlen(e));
            tud_vendor_write_flush();
            ric_azzera(&ric_usb);
        }
    }
}

static bool wireless;

// I tasti vanno alla PS/2 solo se la macchina ha parlato sulla PS/2 e l'USB non e' collegato
// a un PC: la chiavetta USB (piedini PS/2 scollegati) resta com'era.
static bool usa_ps2(void) { return ps2_pio_attiva() && !tud_mounted(); }

static bool tastiera_pronta(void) { return usa_ps2() ? ps2_pio_pronta() : usb_tastiera_pronta(); }

static uint8_t tasto_giu;    // il rilascio va dove e' andata la pressione
static bool giu_ps2;

static void premi(uint8_t tasto) {
    giu_ps2 = usa_ps2();
    tasto_giu = tasto;
    if (giu_ps2) ps2_pio_tasto(tasto, true);
    else usb_tastiera_tasto(tasto);
}

static void rilascia(void) {
    if (giu_ps2) ps2_pio_tasto(tasto_giu, false);
    else usb_tastiera_tasto(0);
    giu_ps2 = false;
}

#ifdef CHIAVETTA_DIAGNOSI
#include "diagnosi.h"
// Lettura della diagnosi PS/2 (docs/2026-12-08-prova5-passante-ps2.md): Ferma tenuto 3 s a chiavetta
// ferma. Prima il rilascio dei modificatori, poi il testo con le cifre, il "-" del tastierino e INVIO.
// Ferma premuto di nuovo interrompe (i dati restano). Mentre scrive, il resto della chiavetta aspetta.
#define DIAG_FERMA_MS   3000u
#define DIAG_TASTO_MS   25u     // tasto giu' e poi su: una scrittura lenta, come quella normale
#define DIAG_ATTESA_MS  300u    // dopo il rilascio dei modificatori
static char diag_testo_buf[DIAG_TESTO_MAX];
static size_t diag_n, diag_i;
static bool diag_scrive, diag_giu, diag_rilasciato, ferma_prima, ferma_usato;
static uint32_t diag_prossimo, ferma_da;

static uint8_t diag_tasto(char c) {
    if (c >= '1' && c <= '9') return (uint8_t)(TASTO_1 + (uint8_t)(c - '1'));
    if (c == '0') return TASTO_0;
    if (c == '-') return TASTO_MENO_TN;
    return TASTO_INVIO;
}

static void diag_smetti(bool finita) {
    if (diag_giu) rilascia();
    diag_giu = diag_scrive = false;
    ps2_pio_diag_fine(finita);   // finita: si riparte da zero, cosi' la prova dopo comincia pulita
}
#endif

// Cane da guardia: se un core resta fermo, il Pico riparte da solo (la tastiera della
// macchina non resta morta). Largo: una scrittura nella flash ferma tutto per qualche decimo.
#define GUARDIA_MS 5000u

static void imposta_led(bool acceso) {
    static int ultimo = -1;
    if (!wireless) return;
    if (ultimo == (int)acceso) return;   // ogni scrittura passa dal chip wireless
    ultimo = acceso;
    cyw43_arch_gpio_put(CYW43_WL_GPIO_LED_PIN, acceso);
}

#ifdef CHIAVETTA_DIAGNOSI
// true mentre la lettura della diagnosi e' in corso.
static bool diag_passo(uint32_t ora) {
    // Stato stabile di Ferma (antirimbalzo di motore.c): un rimbalzo al rilascio non interrompe la lettura
    bool ferma = motore.tasto[MT_FERMA].liv;
    if (!diag_scrive) {
        if (!ferma) { ferma_prima = ferma_usato = false; return false; }
        if (!ferma_prima) { ferma_prima = true; ferma_da = ora; }
        if (ferma_usato || ora - ferma_da < DIAG_FERMA_MS || motore_occupato(&motore) || !usa_ps2()) return false;
        ferma_usato = true;   // una lettura per pressione
        diag_n = ps2_pio_diag_inizio(diag_testo_buf, sizeof(diag_testo_buf));
        if (!diag_n) return false;
        ps2_pio_rilascia_modificatori();
        diag_scrive = true;
        diag_giu = diag_rilasciato = false;
        diag_i = 0;
        diag_prossimo = ora + DIAG_ATTESA_MS;
        return true;
    }
    if (!ferma) diag_rilasciato = true;
    if ((ferma && diag_rilasciato) || !usa_ps2()) { diag_smetti(false); return false; }
    if ((int32_t)(ora - diag_prossimo) < 0) return true;
    if (diag_giu) {
        rilascia();
        diag_giu = false;
        diag_i++;
        diag_prossimo = ora + DIAG_TASTO_MS;
        return true;
    }
    if (diag_i >= diag_n) { diag_smetti(true); return false; }
    if (!tastiera_pronta()) return true;
    premi(diag_tasto(diag_testo_buf[diag_i]));
    diag_giu = true;
    diag_prossimo = ora + DIAG_TASTO_MS;
    return true;
}
#endif

int main(void) {
    // Per prima la PS/2: all'accensione il BIOS manda subito il reset alla tastiera.
    ps2_pio_avvia();

    bi_decl(bi_2pins_with_names(PS2_PIN_MACCHINA, "PS/2 macchina: dati", PS2_PIN_MACCHINA + 1, "PS/2 macchina: clock"));
    bi_decl(bi_2pins_with_names(PS2_PIN_TASTIERA, "PS/2 tastiera: dati", PS2_PIN_TASTIERA + 1, "PS/2 tastiera: clock"));
    bi_decl(bi_1pin_with_name(PIN_PULSANTE, "Scrivi (pulsante) verso GND"));
    bi_decl(bi_1pin_with_name(PIN_FERMA, "Ferma verso GND"));
    bi_decl(bi_1pin_with_name(PIN_RICOMINCIA, "Ricomincia verso GND"));
    ingresso_tasto(PIN_PULSANTE);
    ingresso_tasto(PIN_FERMA);
    ingresso_tasto(PIN_RICOMINCIA);
    sleep_ms(20);
    caricamento = pulsante_premuto();

    sistema.caricamento = caricamento;
    sistema.salva_testo = salva_testo;
    sistema.salva_codice = salva_codice;
    sistema.salva_nome = salva_nome;
    pico_get_unique_board_id_string(id_chip, sizeof(id_chip));
    sistema.id = id_chip;
    carica_da_memoria();
    ric_azzera(&ric_ble);
    ric_azzera(&ric_usb);
    telaio_azzera(&telaio);
    motore_init(&motore, &dati, ora_ms());

    // Prima il chip wireless (serve anche per il LED; il WiFi non viene mai
    // attivato), poi l'USB: l'avvio del chip dura centinaia di millisecondi e
    // nel frattempo l'USB non risponderebbe al PC.
    wireless = cyw43_arch_init() == 0;   // se non parte, la tastiera funziona lo stesso

    usb_imposta_modo(caricamento);
    usb_imposta_nome(sistema.nome);
    tusb_init();

    if (!caricamento && wireless) {
        ble_avvia(mem.codice, sistema.nome, elabora_ble);
        if (dati.n) motore_lampi(&motore, 2, ora_ms());   // "pronto"
    }

    watchdog_enable(GUARDIA_MS, true);

    uint32_t abbinamenti_visti = 0;
    for (;;) {
        tud_task();
        if (wireless) cyw43_arch_poll();
        uint32_t ora = ora_ms();
        if (ps2_pio_vivo(ora)) watchdog_update();

        if (caricamento) {
            ciclo_caricamento(ora);
            // un lampo al secondo in attesa; acceso fisso mentre arrivano dati dal sito
            bool riceve = ricevuto_usb && ora - ultimo_dato_usb < 3000u;
            imposta_led(riceve || (ora % 1000) < 250);
            continue;
        }
        // Ferma passa dall'antirimbalzo anche durante la lettura della diagnosi, che usa il suo stato stabile
        motore_tasto(&motore, MT_FERMA, !gpio_get(PIN_FERMA), ora);
#ifdef CHIAVETTA_DIAGNOSI
        if (diag_passo(ora)) { imposta_led((ora % 200u) < 100u); continue; }
#endif

        bool abbina = motore_pulsante(&motore, pulsante_premuto(), ora) == EV_ABBINA;
        abbina |= motore_tasto(&motore, MT_RICOMINCIA, !gpio_get(PIN_RICOMINCIA), ora) == EV_ABBINA;
        if (abbina && ble_attivo()) ble_apri_abbinamento(ora);
        motore.abbina_fino = ble_abbinamento_fino(ora);
        if (ble_abbinamenti_riusciti() != abbinamenti_visti) {
            abbinamenti_visti = ble_abbinamenti_riusciti();
            motore_lampi(&motore, 5, ora);
        }

        uint8_t tasto = 0;
        switch (motore_passo(&motore, ora, tastiera_pronta(), &tasto)) {
        case AZ_PREMI: premi(tasto); break;
        case AZ_RILASCIA: rilascia(); break;
        case AZ_NIENTE: break;
        }
        imposta_led(motore_led(&motore, ora));
    }
}
