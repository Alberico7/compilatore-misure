# Case per la chiavetta

Case stampabile in 3D per il Pico 2 W e i tre tasti **Scrivi**, **Ferma** e **Ricomincia**. È in due pezzi che si chiudono con due ganci e due viti M3, con calamite sotto.

Il progetto è in [docs/2026-11-15-case-chiavetta.md](../docs/2026-11-15-case-chiavetta.md), il collegamento dei tasti in [docs/2026-11-14-tastiera-3-tasti.md](../docs/2026-11-14-tastiera-3-tasti.md).

| File | Cosa contiene |
|---|---|
| `case-chiavetta.scad` | il disegno, con tutte le misure in cima come parametri |
| `case-fondo.stl` | il fondo, pronto da stampare |
| `case-coperchio.stl` | il coperchio, già capovolto per la stampa |
| `anteprima.png` | i due pezzi, con il coperchio sollevato |

![Anteprima del case](anteprima.png)

Misure: circa 34 × 62 × 16 mm, più i pulsanti che sporgono di circa 2,5 mm.

Sul coperchio ogni tasto ha il suo simbolo inciso, grande 10 mm: **▶ Scrivi**, **⏸ Ferma**, **↻ Ricomincia**.

## Cosa serve

- Pico 2 W **senza pin** saldati;
- 3 pulsantini tattili **6 × 6 mm, alti 8 mm** (pulsante Ø 3,5 mm);
- 2 calamite al neodimio **Ø 10 × 3 mm**;
- 2 o 4 viti autofilettanti **M2 × 5**, per il Pico;
- 2 **inserti filettati in ottone M3**, lunghi fino a 4 mm, per un foro da Ø 4 mm (se i tuoi vogliono un altro foro, vedi *Adattare le misure*);
- 2 viti **M3 × 6 o M3 × 8 a testa svasata** (DIN 7991 / ISO 10642), per il coperchio;
- filo sottile, colla istantanea, colla a caldo, saldatore.

## Stampa

- Senza supporti:
  - il fondo dritto;
  - il coperchio capovolto, con i simboli sul piatto, come negli STL.
- **PETG** consigliato: regge caldo e olio. Va bene anche il PLA.
- Strato 0,2 mm, riempimento 20 %, 3 perimetri.
- Le sedi delle calamite sono sotto il fondo: il loro tetto si stampa a ponte. Se esce un po' cadente non importa.

## Montaggio

0. **Inserti filettati:** vanno nelle due colonnine sul lato sinistro del fondo e si mettono a caldo, con il saldatore:
   - saldatore a **220–240 °C** per il PETG, 200–220 °C per il PLA, con una punta conica pulita;
   - si appoggia l'inserto sul foro, dritto, con il lato più largo in alto;
   - si appoggia la punta dentro il filetto dell'inserto e lo si lascia scendere **senza spingere forte**: la plastica si scioglie intorno e lui entra da solo in 5–10 secondi;
   - ci si ferma quando è a filo con la colonnina, si toglie il saldatore e si preme subito sopra qualcosa di piatto e freddo (il lato di una chiave, una piastrina) per qualche secondo, così resta dritto e a filo;
   - se è entrato storto, si riscalda e si raddrizza finché la plastica è ancora morbida;
   - è meglio farlo prima di montare il Pico, così il calore non lo raggiunge.
1. **Calamite:**
   - una goccia di colla istantanea in ognuna delle due sedi sotto il fondo, poi si spinge dentro la calamita;
   - mettile **tutte e due con lo stesso polo verso l'esterno**: così non si respingono tra loro sulla macchina.
2. **Pulsantini:**
   - dall'interno del coperchio, si spinge ognuno tra le sue due linguette, con il pulsante nel foro;
   - **le zampine vanno verso i lati senza linguette**, cioè verso le viti;
   - le linguette tengono solo il centro e la parte alta del pulsantino, così le zampine si possono piegare **di lato** (verso il Pico o verso la parete) senza toccarle. Non piegarle verso le viti: lì toccherebbero le colonnine;
   - un punto di colla a caldo sul retro lo tiene fermo.
3. **Fili:**
   - si collega **un piedino di ogni pulsantino al comune**, cioè un filo che va al pin **18 (GND)** del Pico;
   - l'altro piedino va al suo pin:

   | Tasto | Pin del Pico |
   |---|---|
   | ▶ Scrivi (in alto) | 20 (GP15) |
   | ⏸ Ferma (al centro) | 19 (GP14) |
   | ↻ Ricomincia (in basso) | 17 (GP13) |

   - In un pulsantino 6 × 6 i due piedini dello stesso lato sono separati, quelli uno di fronte all'altro sono uniti: usa **due piedini in diagonale** e vai sul sicuro.
   - Lascia i fili lunghi circa 6 cm, così il coperchio si apre senza strapparli.
4. **Pico:** si appoggia sulle colonnine con la presa USB verso l'apertura e si fissa con le viti M2. Non stringere troppo: la scheda non deve piegarsi.
5. **Chiusura:**
   - il coperchio va tenuto con i fori delle viti a sinistra, sopra le colonnine, e il simbolo ▶ dalla parte della presa USB;
   - si infila inclinato, prima il lato destro (quello del Pico), così i due ganci entrano nelle loro sedi, scavate in alto sul lato interno della parete;
   - poi si abbassa il lato sinistro e si avvitano le due viti svasate, senza forzare: basta che la testa sia a filo.

**Per riaprire:** si tolgono le due viti, si solleva il lato sinistro e si sfila il coperchio verso sinistra. Gli inserti di ottone reggono tutte le aperture che servono.

## Cosa c'è sul coperchio

- **Tubetto LED:** si vede la luce del LED del Pico, compresi i tre lampi di Ricomincia.
- **Forellino accanto:** è sopra il tasto BOOTSEL del Pico. Serve solo in caso di emergenza per ricaricare il firmware: si collega il cavo tenendolo premuto con una graffetta.

## Adattare le misure

In cima a `case-chiavetta.scad` ci sono tutti i parametri:

- tolleranza;
- spessori;
- misure dei pulsantini;
- posizione dei tasti;
- calamite;
- ganci, viti e inserti.

Se i pezzi entrano troppo stretti, alza `tolleranza` (es. 0,3).

Se i tuoi inserti vogliono un foro diverso da 4 mm, o sono più lunghi di 4 mm, cambia `inserto_foro` e `inserto_l` con le misure del venditore. La colonnina deve avere almeno 1,6 mm di plastica intorno al foro: se il foro supera 4 mm, alza anche `colonna_d`.

Per rifare gli STL serve [OpenSCAD](https://openscad.org): scegli `parte` (`"fondo"` o `"coperchio"`), premi F6, poi *File → Export → STL*. Da riga di comando:

```
openscad -o case-fondo.stl -D "parte=\"fondo\"" case-chiavetta.scad
openscad -o case-coperchio.stl -D "parte=\"coperchio\"" case-chiavetta.scad
```

**Dopo aver cambiato le misure, fai il controllo.** Con `parte = "ingombri"` si vedono in verde il Pico, la presa USB, la spina e i pulsantini dentro il case. Con `parte = "controllo"` si vede solo dove toccano il case. Deve restare solo il contatto piatto del Pico sulle colonnine, nient'altro.

Il file è stato provato con OpenSCAD 2021.01.

---

# Scatola per la versione PS/2

Scatola per la versione PS/2 della chiavetta: millefori 5 × 7 cm con il Pico 2 W su pin femmina, il modulo dei livelli, il fusibile e il diodo. I tre tasti sono fissati al coperchio con una barretta avvitata, con gli stessi simboli del case USB: **▶ Scrivi**, **⏸ Ferma**, **↻ Ricomincia**.

Il progetto, con la disposizione dei pezzi sulla basetta, è in [docs/2026-12-01-scatola-ps2-stampa-3d.md](../docs/2026-12-01-scatola-ps2-stampa-3d.md). La scatola è stata poi ingrandita, con il bordo e i ganci del case USB: [docs/2026-12-02-scatola-ps2-piu-grande.md](../docs/2026-12-02-scatola-ps2-piu-grande.md).

| File | Cosa contiene |
|---|---|
| `case-ps2.scad` | il disegno, con tutte le misure in cima come parametri |
| `case-ps2-fondo.stl` | il fondo, pronto da stampare |
| `case-ps2-coperchio.stl` | il coperchio, già capovolto per la stampa |
| `case-ps2-barretta.stl` | la barretta che tiene i tasti |
| `anteprima-ps2.png` | i pezzi, con il coperchio sollevato |

![Anteprima della scatola PS/2](anteprima-ps2.png)

Misure: circa 93 × 64 × 32 mm, più i pulsanti che sporgono di circa 2,5 mm. A sinistra, dove entrano i cavi, fra la basetta e la parete ci sono 15 mm.

## Cosa serve

- millefori 70 × 50 mm, colonne A…X e righe 01…18;
- 2 file da 20 di **pin femmina** per il Pico (alti 8,5 mm);
- 3 pulsantini tattili **6 × 6 mm, alti 8 mm**, come nel case USB;
- 1 o 2 calamite al neodimio **Ø 10 × 3 mm**;
- 4 viti autofilettanti **M2 × 6** per la basetta (testa fino a Ø 4 mm);
- 2 viti autofilettanti **M2 × 5 o M2 × 6** per la barretta;
- 2 **inserti filettati in ottone M3** e 2 viti **M3 × 6 o M3 × 8 a testa svasata**, gli stessi del case USB;
- 2 fascette **larghe fino a 3,6 mm**, una per cavo;
- filo sottile, colla istantanea, saldatore.

## Disposizione sulla basetta

La scatola è disegnata su questa disposizione: va rispettata quando si salda. La basetta si guarda dal lato dei componenti, con **A a sinistra e 01 in basso**.

- **Pico** con la **USB a sinistra**: pin femmina in **riga 09** (pin 1 in A09 … pin 20 in T09) e in **riga 16** (pin 40 in A16 … pin 21 in T16).
- **Modulo, fusibile e diodo** in **colonne A…H, righe 01…07**, alti al massimo 14 mm.
- **Colonne I…X, righe 01…07** vuote, o solo fili stesi sotto i 7 mm: da lì scendono i pulsantini del coperchio.
- **Zona dell'antenna**, colonne P…X righe 10…15: niente componenti né fili, neanche sotto la basetta.
- **Cavi**: tutti e due entrano da **sinistra**, il cavo del PC all'altezza della riga 03, quello della tastiera della riga 06.
- **Angoli** liberi per circa 4 mm attorno ai fori di fissaggio.

## Stampa

- Senza supporti: il fondo dritto, il coperchio capovolto con i simboli sul piatto, la barretta piatta, come negli STL.
- **PETG** consigliato, va bene anche il PLA. **Niente filamenti con carbonio o polvere di metallo**, che schermano il Bluetooth.
- Strato 0,2 mm, riempimento 20 %, 3 perimetri.
- Le sedi delle calamite sono sotto il fondo e il foro dei blocchetti per le fascette è orizzontale: i loro tetti si stampano a ponte. Se escono un po' cadenti non importa.

## Montaggio

1. **Calamite:** una goccia di colla istantanea in ogni sede sotto il fondo, poi si spinge dentro la calamita. Con due calamite vanno **con lo stesso polo verso l'esterno**. Con una sola, si usa la sede più vicina al centro.
2. **Inserti:** si mettono i due inserti M3 nelle colonnine degli angoli a sinistra, col saldatore, come nel case USB (vedi sopra).
3. **Basetta:** si appoggia sulle 4 colonnine e si fissa dall'alto con le 4 viti M2 × 6. Non stringere troppo.
4. **Cavi:**
   - si appoggiano nelle due fessure della parete sinistra e sopra i loro blocchetti;
   - per ogni cavo una **fascetta** passa nel foro del blocchetto, sotto il cavo, e si stringe attorno al cavo. Il cavo resta legato al fondo: se si tira, la forza va sul blocchetto e non sulle saldature;
   - il blocchetto più vicino alla parete è quello della tastiera (riga 06), quello più all'interno è del PC (riga 03).
5. **Pulsantini:**
   - dall'interno del coperchio si spinge ognuno tra le sue due linguette, con il pulsante nel foro;
   - **le zampine vanno verso i lati senza linguette**;
   - si appoggia sopra la **barretta**, che passa sotto i tre pulsantini fra le zampine, e la si avvita con 2 viti M2 nelle due colonnine. La barretta tiene i pulsantini premuti contro il coperchio: la colla a caldo non serve;
   - un piedino di ogni pulsantino va al **GND in R09** (pin 18), l'altro al suo pin: Scrivi T09 (pin 20), Ferma S09 (pin 19), Ricomincia Q09 (pin 17). Usa **due piedini in diagonale**;
   - lascia i fili lunghi circa 6 cm, così il coperchio si apre senza strapparli.
6. **Chiusura:** si aggancia prima il lato destro del coperchio (i due ganci entrano nelle finestrelle della parete destra), poi si abbassa il lato sinistro, con le linguette nelle fessure dei cavi e nella tacca della USB, e si avvitano le 2 viti M3.

**Per riaprire:** si tolgono le due viti M3, si solleva il lato sinistro e si sfila il coperchio verso sinistra. La basetta e i cavi restano fermi.

## Cosa c'è sulla scatola

- **Tacca sulla parete sinistra** per la spina micro-USB: il firmware si aggiorna senza aprire. Sopra la spina la chiude una linguetta del coperchio.
- **Tubetto LED** e **forellino del BOOTSEL** sul coperchio, come nel case USB.
- **Scritte "PC" e "tastiera"** sopra le fessure dei cavi.
- **Prese d'aria** su tre lati: destra, davanti e dietro.

## Adattare le misure

In cima a `case-ps2.scad` ci sono tutti i parametri:
- basetta e griglia dei fori;
- aria fra la basetta e le pareti, altezze, viti, inserti e ganci, Pico e pin femmina;
- cavi e blocchetti delle fascette, tasti e barretta, calamite, prese d'aria.

Per rifare gli STL:

```
openscad -o case-ps2-fondo.stl -D "parte=\"fondo\"" case-ps2.scad
openscad -o case-ps2-coperchio.stl -D "parte=\"coperchio\"" case-ps2.scad
openscad -o case-ps2-barretta.stl -D "parte=\"barretta\"" case-ps2.scad
```

**Dopo aver cambiato le misure, fai il controllo:**
- `parte = "ingombri"` mostra in verde, dentro la scatola, basetta, viti, pin femmina, Pico, spina USB, pulsantini, cavi, calamite e le zone dei componenti;
- `parte = "controllo"` mostra solo dove toccano la scatola. Devono restare solo i contatti piatti della basetta sulle colonnine e tre lastrine da 0,2 mm sotto i pulsantini, dove la barretta li preme. Nient'altro.

Il file è stato provato con OpenSCAD 2021.01.
