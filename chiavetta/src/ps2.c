// PS/2, parte pura: vedi ps2.h.
// Comandi della macchina e codici dei tasti come in ps2x2pico (src/ps2kb.c, src/ps2in.c, MIT,
// commit 3092b72b453c); la gestione delle code e l'inserimento tra i tasti sono della chiavetta.
#include "ps2.h"

#include <string.h>

#include "dati.h"

// Comandi della macchina e risposte (nomi come in ps2x2pico)
#define CMD_RESET       0xFFu
#define CMD_RIMANDA     0xFEu
#define CMD_SET3_TASTO  0xFDu   // FD, FC, FB: lista di tasti del set 3
#define CMD_SET3_TASTO2 0xFCu
#define CMD_SET3_TASTO3 0xFBu
#define CMD_SET3_TUTTI  0xFAu   // FA, F9, F8, F7: modo di tutti i tasti del set 3
#define CMD_SET3_TUTTI4 0xF7u
#define CMD_PREDEFINITI 0xF6u
#define CMD_FERMA       0xF5u
#define CMD_RIATTIVA    0xF4u
#define CMD_RIPETIZIONE 0xF3u
#define CMD_IDENTITA    0xF2u
#define CMD_SET         0xF0u
#define CMD_ECO         0xEEu
#define CMD_LED         0xEDu
#define CMD_MINIMO      0xEDu   // sotto, e' un argomento

#define R_OK            0xFAu
#define R_AUTOTEST_OK   0xAAu
#define R_AUTOTEST_NO   0xFCu
#define R_ID1           0xABu
#define R_ID2           0x83u
#define R_ECO           0xEEu
#define R_RIMANDA       0xFEu
#define R_ERRORE0       0x00u   // errore o troppi tasti
#define R_ERRORE1       0xFFu

#define PREFISSO_E0     0xE0u
#define PREFISSO_E1     0xE1u   // Pausa
#define RILASCIO        0xF0u   // set 2 e 3

// ---------------------------------------------------------------------------

uint32_t ps2_trama(uint8_t byte) {
    uint32_t parita = 1;
    for (int i = 0; i < 8; i++) parita ^= (byte >> i) & 1u;
    return ((1u << 10) | (parita << 9) | ((uint32_t)byte << 1)) ^ 0x7FFu;
}

bool ps2_parita_ok(uint32_t nove_bit) {
    uint32_t parita = 1;
    for (int i = 0; i < 8; i++) parita ^= (nove_bit >> i) & 1u;
    return parita == ((nove_bit >> 8) & 1u);
}

ps2_trama_esito_t ps2_trama_esito(uint32_t undici_bit) {
    if (undici_bit & 1u) return PS2_TRAMA_INIZIO;
    if (!ps2_parita_ok((undici_bit >> 1) & 0x1FFu)) return PS2_TRAMA_PARITA;
    if (!((undici_bit >> 10) & 1u)) return PS2_TRAMA_FINE;
    return PS2_TRAMA_OK;
}

static bool arrivato(uint32_t ora, uint32_t t) { return (int32_t)(ora - t) >= 0; }

// --- code ---

static bool metti_risposta(ps2_t *p, uint8_t b) {
    if (p->r_n >= PS2_CODA_RISPOSTE) return false;
    p->risposte[(p->r_testa + p->r_n) % PS2_CODA_RISPOSTE] = b;
    p->r_n++;
    return true;
}

static void risposta_davanti(ps2_t *p, uint8_t b) {   // rimandare prima di tutto il resto
    if (p->r_n >= PS2_CODA_RISPOSTE) p->r_n--;           // si perde l'ultima: meglio di quella in testa
    p->r_testa = (uint8_t)((p->r_testa + PS2_CODA_RISPOSTE - 1) % PS2_CODA_RISPOSTE);
    p->risposte[p->r_testa] = b;
    p->r_n++;
}

static uint8_t togli_risposta(ps2_t *p) {
    uint8_t b = p->risposte[p->r_testa];
    p->r_testa = (uint8_t)((p->r_testa + 1) % PS2_CODA_RISPOSTE);
    p->r_n--;
    return b;
}

static void metti_comando(ps2_t *p, uint8_t cmd, uint8_t arg, bool ha_arg) {
    ps2_comando_t *c;
    if (cmd == CMD_LED) {   // luci: basta l'ultimo stato, se ce n'e' gia' uno in coda lo si cambia
        for (uint8_t i = 0; i < p->c_n; i++) {
            c = &p->comandi[(p->c_testa + i) % PS2_CODA_COMANDI];
            if (c->cmd == CMD_LED) { c->arg = arg; return; }
        }
    }
    if (p->c_n >= PS2_CODA_COMANDI) return;   // la macchina li ripete: non si blocca niente
    c = &p->comandi[(p->c_testa + p->c_n) % PS2_CODA_COMANDI];
    c->cmd = cmd; c->arg = arg; c->ha_arg = ha_arg;
    p->c_n++;
}

static void chiudi_tasto(ps2_t *p) {
    p->in_corso = 0;
    p->tasto_n = p->tasto_pos = 0;
    p->tasto_finito = p->tasto_da_capo = false;
    p->resto = 0;
}

static void svuota_scambio_tasti(ps2_t *p) {
    p->t_n = p->t_testa = 0;
    p->n_n = p->n_testa = 0;
    chiudi_tasto(p);
}

// La macchina ha mandato qualcosa (le risposte passano davanti): un tasto a meta' riparte
// dal primo byte, perche' F0 FA 77 per alcuni controller e' una pressione e non un rilascio.
// Se un byte del tasto e' in viaggio, decide l'esito (arrivato l'ultimo: il tasto e' finito).
static void tasto_da_capo(ps2_t *p) {
    if (!p->in_corso) return;
    if (p->in_volo && p->volo_fonte == 1) p->tasto_da_capo = true;
    else p->tasto_pos = 0;
}

// Reset della tastiera vera: prima di tutto il resto.
static void reset_tastiera(ps2_t *p) {
    p->c_n = p->c_testa = 0;
    metti_comando(p, CMD_RESET, 0, false);
}

// --- tasti della chiavetta: dal codice USB HID a quello PS/2 ---

static uint8_t codice(uint8_t set, uint8_t hid) {
    static const uint8_t cifre1[10] = { 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B };
    static const uint8_t cifre2[10] = { 0x16, 0x1E, 0x26, 0x25, 0x2E, 0x36, 0x3D, 0x3E, 0x46, 0x45 };
    if (hid >= TASTO_1 && hid <= TASTO_0) {   // 1..9, 0
        unsigned i = (unsigned)(hid - TASTO_1);
        return set == 1 ? cifre1[i] : cifre2[i];   // il set 3 ha le cifre del set 2
    }
    if (hid == TASTO_INVIO) return set == 1 ? 0x1C : 0x5A;
    if (hid == TASTO_MENO_TN) return set == 1 ? 0x4A : set == 3 ? 0x84 : 0x7B;
    return 0;
}

bool ps2_tasto(ps2_t *p, uint8_t hid, bool premuto) {
    uint8_t c = codice(p->set, hid);
    if (!c) return true;
    if (p->n_n >= PS2_CODA_NOSTRI) return false;
    ps2_unita_t *u = &p->nostri[(p->n_testa + p->n_n) % PS2_CODA_NOSTRI];
    if (premuto) { u->n = 1; u->b[0] = c; }
    else if (p->set == 1) { u->n = 1; u->b[0] = (uint8_t)(c | 0x80u); }
    else { u->n = 2; u->b[0] = RILASCIO; u->b[1] = c; }
    p->n_n++;
    return true;
}

bool ps2_posto_tasto(const ps2_t *p) { return p->n_n < PS2_CODA_NOSTRI; }

bool ps2_rilascia_modificatori(ps2_t *p) {
    // Ctrl, Alt, Maiuscole sinistri; Ctrl, Alt Gr destri; Maiuscole destro; Windows sinistro e destro.
    // Il byte alto 0xE0 vuol dire "con il prefisso E0".
    static const uint16_t set2[8] = { 0x14, 0x11, 0x12, 0xE014, 0xE011, 0x59, 0xE01F, 0xE027 };
    static const uint16_t set1[8] = { 0x1D, 0x38, 0x2A, 0xE01D, 0xE038, 0x36, 0xE05B, 0xE05C };
    if (p->set == 3) return true;
    if (PS2_CODA_NOSTRI - p->n_n < 8u) return false;
    for (unsigned i = 0; i < 8u; i++) {
        uint16_t c = p->set == 1 ? set1[i] : set2[i];
        ps2_unita_t *u = &p->nostri[(p->n_testa + p->n_n) % PS2_CODA_NOSTRI];
        u->n = 0;
        if (c >> 8) u->b[u->n++] = PREFISSO_E0;
        if (p->set == 1) u->b[u->n++] = (uint8_t)((c & 0xFFu) | 0x80u);
        else { u->b[u->n++] = RILASCIO; u->b[u->n++] = (uint8_t)(c & 0xFFu); }
        p->n_n++;
    }
    return true;
}

bool ps2_da_mandare(const ps2_t *p) { return p->r_n || p->t_n || p->n_n || p->in_corso; }

bool ps2_posto_tastiera(const ps2_t *p) { return p->t_n < PS2_CODA_TASTIERA; }

bool ps2_vuoto(const ps2_t *p) {
    return !p->r_n && !p->t_n && !p->n_n && !p->in_corso && !p->in_volo && !p->aa_attesa &&
           !p->c_n && p->kb == PS2_KB_LIBERA && !p->kb_da_mandare;
}

// ---------------------------------------------------------------------------

void ps2_init(ps2_t *p, uint32_t ora) {
    memset(p, 0, sizeof(*p));
    p->set = 2;
    p->abilitata = true;
    p->kb_presente = true;   // finche' il reset non resta senza risposta
    p->t_kb = ora;
    reset_tastiera(p);
}

// --- dalla macchina ---

static void imposta_set(ps2_t *p, uint8_t set) {
    p->set = set;
    metti_comando(p, CMD_SET, set, true);   // anche la tastiera vera deve usare lo stesso set
}

void ps2_da_macchina(ps2_t *p, uint8_t b, uint32_t ora) {
    if (b != CMD_RIMANDA) tasto_da_capo(p);   // FE: si rimanda solo l'ultimo byte, come da regola
    // argomento di un comando (un byte da comando invece interrompe l'attesa)
    if (p->attesa && b < CMD_MINIMO) {
        uint8_t a = p->attesa;
        p->attesa = 0;
        switch (a) {
        case CMD_LED:
            p->led = b & 7u;
            metti_comando(p, CMD_LED, p->led, true);
            break;
        case CMD_RIPETIZIONE:
            metti_comando(p, CMD_RIPETIZIONE, b, true);
            break;
        case CMD_SET:
            metti_risposta(p, R_OK);
            if (b == 0) metti_risposta(p, p->set);   // domanda: quale set?
            else imposta_set(p, b <= 3 ? b : 2);     // set sconosciuto: il 2, come ps2x2pico
            return;
        case CMD_SET3_TASTO3:   // lista di tasti del set 3: si resta in attesa del prossimo
            p->attesa = a;
            p->t_attesa = ora;
            break;
        }
        metti_risposta(p, R_OK);
        return;
    }
    p->attesa = 0;
    bool noto = true;
    switch (b) {
    case CMD_RESET:
        // come una tastiera appena accesa; la tastiera vera fa il suo autotest
        svuota_scambio_tasti(p);
        p->r_n = p->r_testa = 0;
        if (p->in_volo) p->volo_fonte = 2;   // il byte in viaggio, se torna indietro, non si rimanda
        p->set = 2;
        p->abilitata = true;
        p->led = 0;
        metti_risposta(p, R_OK);
        p->aa_attesa = true;   // AA dopo l'autotest, come una tastiera vera (alcuni BIOS si bloccano se arriva subito)
        p->t_aa = ora;
        reset_tastiera(p);
        break;
    case CMD_RIMANDA:
        risposta_davanti(p, p->ultimo);
        break;
    case CMD_PREDEFINITI:
        p->abilitata = true;
        metti_risposta(p, R_OK);
        metti_comando(p, CMD_PREDEFINITI, 0, false);
        break;
    case CMD_FERMA:
        p->abilitata = false;
        metti_risposta(p, R_OK);
        break;
    case CMD_RIATTIVA:
        p->abilitata = true;
        metti_risposta(p, R_OK);
        break;
    case CMD_RIPETIZIONE:
    case CMD_SET:
    case CMD_LED:
        p->attesa = b;
        p->t_attesa = ora;
        metti_risposta(p, R_OK);
        break;
    case CMD_IDENTITA:
        metti_risposta(p, R_OK);
        metti_risposta(p, R_ID1);
        metti_risposta(p, R_ID2);
        break;
    case CMD_ECO:
        metti_risposta(p, R_ECO);
        break;
    case CMD_SET3_TASTO:
    case CMD_SET3_TASTO2:
    case CMD_SET3_TASTO3:
        p->attesa = CMD_SET3_TASTO3;   // stesso trattamento per i tre: si conferma e basta
        p->t_attesa = ora;
        metti_risposta(p, R_OK);
        break;
    default:
        if (b >= CMD_SET3_TUTTI4 && b <= CMD_SET3_TUTTI) {   // modi del set 3: si conferma e basta
            metti_risposta(p, R_OK);
        } else {
            noto = false;
            metti_risposta(p, R_RIMANDA);   // comando sconosciuto: "rimanda"
        }
        break;
    }
    if (noto) p->attiva = true;
}

void ps2_errore_macchina(ps2_t *p) {
    tasto_da_capo(p);   // anche FE va in mezzo al tasto
    metti_risposta(p, R_RIMANDA);
}

// Il tasto della tastiera vera e' finito con questo byte? (resto: byte ancora attesi di Pausa)
static bool fine_tasto(uint8_t set, uint8_t *resto, uint8_t b) {
    if (*resto) { (*resto)--; return *resto == 0; }
    if (b == PREFISSO_E1) { *resto = set == 1 ? 5 : 7; return false; }   // Pausa: tutto insieme
    if (b == PREFISSO_E0 && set != 3) return false;
    if (b == RILASCIO && set != 1) return false;
    return true;
}

// Prossimo byte del tasto in corso (o di un tasto nuovo). false = niente da mandare adesso.
static bool byte_del_tasto(ps2_t *p, uint32_t ora, uint8_t *b) {
    if (!p->in_corso) {
        if (p->t_n) {
            p->in_corso = 1;
            p->t_tasto = ora;
        } else if (p->n_n) {   // nostro tasto: tutti i byte subito
            ps2_unita_t *u = &p->nostri[p->n_testa];
            p->in_corso = 2;
            p->tasto_n = u->n;
            memcpy(p->tasto, u->b, u->n);
            p->tasto_finito = true;
            p->n_testa = (uint8_t)((p->n_testa + 1) % PS2_CODA_NOSTRI);
            p->n_n--;
        } else {
            return false;
        }
    }
    if (p->tasto_pos == p->tasto_n) {   // gia' mandato tutto quello che c'e': serve un byte nuovo della tastiera
        // tasto finito e mandato tutto: lo chiude l'esito dell'ultimo byte, qui non si arriva;
        // se succedesse, lo si chiude per non restare fermi
        if (p->tasto_finito) { chiudi_tasto(p); return byte_del_tasto(p, ora, b); }
        if (!p->t_n) {
            // tasto lungo a meta': si aspetta il resto, ma non per sempre
            if (!arrivato(ora, p->t_tasto + PS2_ATTESA_TASTO_MS)) return false;
            chiudi_tasto(p);
            return byte_del_tasto(p, ora, b);
        }
        uint8_t k = p->tastiera[p->t_testa];
        p->t_testa = (uint8_t)((p->t_testa + 1) % PS2_CODA_TASTIERA);
        p->t_n--;
        p->t_tasto = ora;
        p->tasto[p->tasto_n++] = k;
        // tasto finito; oltre PS2_MAX_TASTO byte non c'e' posto (una tastiera vera non li manda)
        p->tasto_finito = fine_tasto(p->set, &p->resto, k) || p->tasto_n >= PS2_MAX_TASTO;
    }
    p->t_tasto = ora;   // anche quando il tasto riparte da capo: l'attesa del resto conta da qui
    *b = p->tasto[p->tasto_pos++];
    return true;
}

bool ps2_per_macchina(ps2_t *p, uint32_t ora, uint8_t *byte) {
    // dopo il reset, AA arriva a fine autotest; intanto (sotto) niente tasti
    if (p->aa_attesa && arrivato(ora, p->t_aa + PS2_ATTESA_AA_MS) && metti_risposta(p, R_AUTOTEST_OK))
        p->aa_attesa = false;
    if (p->in_volo) return false;
    uint8_t b, fonte = 1;
    if (p->r_n) {
        b = togli_risposta(p);
        fonte = 0;
    } else if (!p->abilitata || p->attesa || p->aa_attesa) {
        return false;   // fermata, tra un comando e il suo argomento o nell'autotest: solo risposte
    } else if (!byte_del_tasto(p, ora, &b)) {
        return false;
    }
    p->in_volo = true;
    p->volo = b;
    p->volo_fonte = fonte;
    *byte = b;
    return true;
}

void ps2_esito_macchina(ps2_t *p, bool arrivato_ok) {
    if (!p->in_volo) return;
    p->in_volo = false;
    if (arrivato_ok) {
        p->ultimo = p->volo;
        if (p->volo_fonte != 1) return;
        if (p->tasto_finito && p->tasto_pos == p->tasto_n) chiudi_tasto(p);   // arrivato tutto il tasto
        else if (p->tasto_da_capo) { p->tasto_da_capo = false; p->tasto_pos = 0; }
        return;
    }
    // la macchina ha preso la linea per mandare un comando: la risposta si rimanda per prima,
    // il tasto riparte dal primo byte dopo le risposte
    if (p->volo_fonte == 0) risposta_davanti(p, p->volo);
    else if (p->volo_fonte == 1) { p->tasto_da_capo = false; p->tasto_pos = 0; }
}

// --- dalla tastiera vera ---

static void dopo_reset_tastiera(ps2_t *p) {
    p->kb = PS2_KB_LIBERA;
    p->kb_a_meta = false;
    p->kb_resto = 0;
    if (p->set != 2) metti_comando(p, CMD_SET, p->set, true);
    if (p->led) metti_comando(p, CMD_LED, p->led, true);
}

void ps2_da_tastiera(ps2_t *p, uint8_t b, uint32_t ora) {
    bool tornata = !p->kb_presente;   // era segnata assente: le luci che non ha avuto si rimandano
    p->kb_presente = true;
    switch (p->kb) {
    case PS2_KB_RESET:
        if (b == R_OK) { p->t_kb = ora; return; }          // ora l'autotest
        if (b == R_AUTOTEST_OK || b == R_AUTOTEST_NO) dopo_reset_tastiera(p);
        return;                                            // durante il reset non passa niente
    case PS2_KB_COMANDO:
    case PS2_KB_ARGOMENTO:
        if (b == R_OK) {
            if (p->kb == PS2_KB_COMANDO && p->kb_cmd.ha_arg) {
                p->kb = PS2_KB_ARGOMENTO;
                p->kb_byte = p->kb_cmd.arg;
                p->kb_da_mandare = true;
                p->t_kb = ora;
            } else {
                p->kb = PS2_KB_LIBERA;
            }
            return;
        }
        if (b == R_RIMANDA) {
            if (++p->kb_tentativi > PS2_TENTATIVI) { p->kb = PS2_KB_LIBERA; return; }
            p->kb_byte = p->kb == PS2_KB_COMANDO ? p->kb_cmd.cmd : p->kb_cmd.arg;
            p->kb_da_mandare = true;
            p->t_kb = ora;
            return;
        }
        break;   // un tasto arrivato prima della risposta: passa
    case PS2_KB_LIBERA:
        break;
    }
    // Nel set 1 AA e' un tasto (Maiuscole sinistro rilasciato); negli altri e' l'autotest:
    // la tastiera e' stata ricollegata, e si riaccendono le sue luci.
    if (b == R_AUTOTEST_OK && p->set != 1) { dopo_reset_tastiera(p); return; }
    if (tornata) metti_comando(p, CMD_LED, p->led, true);
    if (b == R_OK || b == R_RIMANDA || b == R_ECO || b == R_ERRORE0 || b == R_ERRORE1 || b == R_AUTOTEST_NO) return;
    // un tasto: i comandi aspettano che finisca (anche se la macchina ha fermato la tastiera)
    p->kb_recente = true;
    p->t_kb_tasto = ora;
    p->kb_a_meta = !fine_tasto(p->set, &p->kb_resto, b);
    if (!p->abilitata) return;   // la macchina ha fermato la tastiera
    if (p->t_n >= PS2_CODA_TASTIERA) return;   // non succede: l'hardware aspetta che ci sia posto
    p->tastiera[(p->t_testa + p->t_n) % PS2_CODA_TASTIERA] = b;
    p->t_n++;
}

// Byte rovinato: "rimanda" (FE), la tastiera ripete l'ultimo byte. Anche durante un comando:
// la risposta rimandata segue il percorso normale (FA chiude il comando, un tasto passa).
void ps2_errore_tastiera(ps2_t *p, uint32_t ora) {
    if (p->kb_da_mandare || p->kb == PS2_KB_RESET) return;
    if (p->kb != PS2_KB_LIBERA) {
        if (++p->kb_tentativi > PS2_TENTATIVI) return;   // poi decide l'attesa a vuoto
        p->t_kb = ora;
    }
    p->kb_byte = R_RIMANDA;
    p->kb_da_mandare = true;
}

// La tastiera non sta mandando un tasto: l'ultimo e' finito e da allora c'e' silenzio
// (un tasto rimasto a meta' non ferma i comandi oltre PS2_ATTESA_TASTO_MS).
static bool tastiera_ferma(const ps2_t *p, uint32_t ora) {
    if (!p->kb_recente) return true;
    if (p->kb_a_meta) return arrivato(ora, p->t_kb_tasto + PS2_ATTESA_TASTO_MS);
    return arrivato(ora, p->t_kb_tasto + PS2_SILENZIO_MS);
}

bool ps2_per_tastiera(ps2_t *p, uint32_t ora, uint8_t *byte) {
    if (p->kb_da_mandare) {
        p->kb_da_mandare = false;
        *byte = p->kb_byte;
        return true;
    }
    while (p->kb == PS2_KB_LIBERA && p->c_n && tastiera_ferma(p, ora)) {
        p->kb_cmd = p->comandi[p->c_testa];
        p->c_testa = (uint8_t)((p->c_testa + 1) % PS2_CODA_COMANDI);
        p->c_n--;
        // senza tastiera si prova solo il reset: le luci si rimandano quando si ricollega
        if (!p->kb_presente && p->kb_cmd.cmd != CMD_RESET) continue;
        p->kb = p->kb_cmd.cmd == CMD_RESET ? PS2_KB_RESET : PS2_KB_COMANDO;
        p->kb_tentativi = 0;
        p->t_kb = ora;
        *byte = p->kb_cmd.cmd;
        return true;
    }
    return false;
}

// ---------------------------------------------------------------------------

void ps2_tempo(ps2_t *p, uint32_t ora) {
    if (p->attesa && arrivato(ora, p->t_attesa + PS2_ATTESA_ARG_MS)) p->attesa = 0;
    if (p->kb_recente && arrivato(ora, p->t_kb_tasto + PS2_ATTESA_TASTO_MS)) {
        p->kb_recente = false;   // da qui in poi l'orario non serve piu' (e non conta il giro dell'orologio)
        p->kb_a_meta = false;
        p->kb_resto = 0;
    }
    if (p->kb != PS2_KB_LIBERA) {
        uint32_t limite = p->kb == PS2_KB_RESET ? PS2_ATTESA_RESET_MS : PS2_ATTESA_RISPOSTA_MS;
        if (!arrivato(ora, p->t_kb + limite)) return;
        if (p->kb != PS2_KB_RESET && ++p->kb_tentativi <= PS2_TENTATIVI) {
            // nessuna risposta: si rifa' il comando da capo (anche se mancava solo l'argomento)
            p->kb = PS2_KB_COMANDO;
            p->kb_byte = p->kb_cmd.cmd;
            p->kb_da_mandare = true;
            p->t_kb = ora;
        } else {
            p->kb = PS2_KB_LIBERA;
            p->kb_presente = false;
            p->kb_da_mandare = false;
            p->kb_riavvia = true;   // il programma PIO puo' essere fermo ad aspettare il clock
        }
    }
}
