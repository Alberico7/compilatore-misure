// Salvataggio nella flash: ultimo testo valido e codice Bluetooth.
#ifndef MEMORIA_H
#define MEMORIA_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "dati.h"

typedef struct {
    uint32_t codice;          // CODICE_NESSUNO = Bluetooth spento
    const char *testo;        // punta nella flash (sola lettura); NULL se non c'e'
    uint32_t lung;
    uint32_t crc;
    char nome[DATI_NOME_SCELTO_MAX + 1];   // nome scelto ("" = nome di fabbrica)
} memoria_t;

// Legge cio' che c'e'. Se la flash e' vuota o rovinata: niente testo, niente codice, niente nome.
void memoria_leggi(memoria_t *m);
// Salva testo e codice, tenendo il nome. Il testo puo' puntare nella flash stessa (viene copiato prima).
bool memoria_salva(const char *testo, uint32_t lung, uint32_t codice);
// Salva il nome scelto, tenendo testo e codice (docs/2026-12-11-nome-scelto-chiavetta.md).
bool memoria_salva_nome(const char *nome);
// Cancella gli abbinamenti Bluetooth salvati da BTstack.
bool memoria_cancella_abbinamenti(void);

#endif
