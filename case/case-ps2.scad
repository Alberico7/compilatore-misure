// Scatola per la versione PS/2 della chiavetta: millefori 70 x 50 con Pico 2 W su pin femmina,
// modulo dei livelli, fusibile e diodo; tre pulsantini 6 x 6 fissati al coperchio con una barretta.
// Progetto: docs/2026-12-01-scatola-ps2-stampa-3d.md e docs/2026-12-02-scatola-ps2-piu-grande.md
// Istruzioni: case/LEGGIMI.md
// Licenza: PolyForm Noncommercial 1.0.0 (vedi LICENSE nella radice del repository).
//
// Uso: aprire in OpenSCAD, scegliere "parte" qui sotto, F6, poi File > Export > STL.
// Da riga di comando: openscad -o case-ps2-fondo.stl -D 'parte="fondo"' case-ps2.scad
//
// Coordinate: la basetta vista dal lato dei componenti, colonne A...X da sinistra a destra,
// righe 01...18 dal basso in alto. Origine nell'angolo in basso a sinistra della basetta,
// z = 0 sotto il fondo. Misure in millimetri.

parte = "insieme";   // "fondo", "coperchio" (gia' capovolto per la stampa), "barretta" (piatta),
                     // "insieme", "esploso", "ingombri", "controllo"

// ===================== Misure da adattare =====================

tolleranza   = 0.2;    // gioco tra pezzi che si incastrano
parete       = 2;      // spessore delle pareti
fondo_sp     = 2;      // spessore del fondo
coperchio_sp = 2;      // spessore del coperchio
raggio       = 3;      // raggio degli angoli esterni

// Aria tra la basetta e le pareti: a sinistra entrano i cavi
gioco_sx      = 15;
gioco_dx      = 4;
gioco_davanti = 6;     // lato della riga 01
gioco_dietro  = 4;

// Millefori
basetta      = [70, 50];
basetta_sp   = 1.6;
griglia0     = [5.8, 3.5];   // centro del foro A01 dal bordo sinistro e da quello in basso
passo        = 2.54;
fissaggio    = 2;      // centro dei fori di fissaggio dai due bordi
colonnina_h  = 5;      // colonnine sotto la basetta
colonnina_d  = 5;
foro_vite    = 1.6;    // viti autofilettanti M2 x 6 dall'alto, attraverso la basetta
spazio_sopra = 21.5;   // dalla basetta al coperchio

// Chiusura del coperchio, come nel case USB: a destra ganci fissi, a sinistra due viti M3
// in inserti filettati di ottone (si aggancia prima il lato destro, poi si abbassa il sinistro)
labbro_h     = 4;      // bordo interno del coperchio
labbro_sp    = 1.2;
gancio_w     = 7;
gancio_sp    = 0.7;
ganci_y      = [12, 40];
vite_dist    = 3;      // centro delle colonnine degli inserti dalle pareti (si fondono con loro)
inserto_foro = 4.0;
inserto_l    = 4;
colonna_d    = 7.2;
vite_foro    = 3.4;
vite_testa   = 6.2;    // testa svasata M3

// Pico 2 W su pin femmina: file in riga 09 (pin 1-20) e riga 16 (pin 40-21), colonne A...T, USB a sinistra
header_h     = 8.5;    // altezza dei pin femmina
pico_l = 51; pico_w = 21; pico_sp = 1;
pico_led      = [4.75, 4.6];    // dal datasheet: [dal lato dei pin 1-20, dal lato della USB]
pico_bootsel  = [6.93, 11.76];
usb_px        = 10.45;
usb_sporgenza = 1.3;
usb_alta      = 2.9;

// Cavi PS/2: tutti e due a sinistra, lontano dall'antenna (a destra)
cavo_d       = 4;
cavo_righe   = [3, 6];   // PC in riga 03, tastiera in riga 06
cavo_sopra   = 4;        // centro del cavo sopra la basetta
cavi_nome    = ["PC", "tastiera"];
scritte_y    = [7.4, 17.4];   // centro delle scritte (un po' allargate rispetto ai cavi)
scritta_h    = 6.5;

// Blocchetti per le fascette, uno per cavo, sfalsati: [distanza dalla parete sinistra, cavo]
fascetta_foro = [4.2, 2];     // larghezza x altezza del foro (fascette fino a 3,6 mm)
fascetta_tetto = 1.2;         // plastica sopra il foro
blocchetto    = [6.6, cavo_d + 2];
blocchetti    = [[7.5, 0], [0.5, 1]];   // PC piu' all'interno, tastiera vicino alla parete

// Pulsantini tattili da 8 mm, come nel case USB
tasto_lato   = 6;
tasto_corpo  = 3.5;
tasto_alto   = 8;      // altezza totale (corpo + pulsante)
tasto_d      = 3.5;
tasto_zampa  = 3.5;
tasti        = [[30, 11.12], [46, 11.12], [62, 11.12]];   // centri [x, y]: Scrivi, Ferma, Ricomincia (pin 20, 19, 17); y = riga 04
tasti_simbolo = ["play", "pausa", "ripeti"];
guida_l      = 3;      // linguette che tengono il corpo: solo al centro del lato
guida_h      = 2.2;
simbolo_lato = 10;
simbolo_dist = 10.8;   // dal centro del tasto al centro del simbolo (verso l'alto)
incisione    = 0.6;

// Barretta che tiene i tasti contro il coperchio, con due viti M2 x 6 autofilettanti
barra_largh  = 4.4;    // piu' stretta del corpo: le zampine restano libere
barra_sp     = 2.5;
barra_x      = [26.5, 65.5];
barra_viti_x = [38, 54];
barra_occhio = 6;      // larghezza intorno alle viti
barra_preme  = 0.2;    // le colonnine sono piu' basse del corpo dei tasti di tanto
barra_foro   = 2.4;
barra_vite_foro = 1.7;

// Calamite al neodimio sotto il fondo, lontane dall'antenna
calamita_d   = 10;
calamita_h   = 3;
calamite     = [["E", 9], ["L", 9]];   // per una sola calamita usare la seconda

// Prese d'aria: a destra, davanti e dietro (a sinistra ci sono cavi, USB e viti)
presa_largh  = 1.6;
presa_passo  = 3.5;
presa_alta   = 12;

// ===================== Misure derivate =====================

function F(c, r) = [griglia0[0] + (ord(c) - ord("A")) * passo, griglia0[1] + (r - 1) * passo];
function riga_y(r) = griglia0[1] + (r - 1) * passo;

basetta_z  = fondo_sp + colonnina_h;          // sotto della basetta
basetta_top = basetta_z + basetta_sp;
alto_fondo = basetta_top + spazio_sopra;      // dove finisce il fondo e appoggia il coperchio
fori_fiss  = [for (x = [fissaggio, basetta[0] - fissaggio], y = [fissaggio, basetta[1] - fissaggio]) [x, y]];

pico_x0 = F("A", 9)[0] - (pico_l - 19 * passo) / 2;   // bordo dalla parte della USB
pico_y0 = riga_y(9) - (pico_w - 7 * passo) / 2;       // bordo dalla parte dei pin 1-20
pico_z  = basetta_top + header_h;                     // sotto del Pico
function P(p) = [pico_x0 + p[1], pico_y0 + p[0]];
usb_y   = pico_y0 + usb_px;
usb_z   = pico_z + pico_sp + usb_alta / 2;

cavo_z  = basetta_top + cavo_sopra;
x_int0  = -gioco_sx;                  // pareti interne
x_int1  = basetta[0] + gioco_dx;
y_int0  = -gioco_davanti;
y_int1  = basetta[1] + gioco_dietro;

viti = [[x_int0 + vite_dist, y_int0 + vite_dist], [x_int0 + vite_dist, y_int1 - vite_dist]];
gancio_z = alto_fondo - labbro_h + 0.3;   // sotto dei ganci fissi
usb_tacca = [usb_z - 4.5, usb_z + 4.5];   // la tacca della USB, chiusa sopra dalla linguetta del coperchio
barra_z = alto_fondo - tasto_corpo + barra_preme;   // sopra della barretta montata

$fn = 48;
e = 0.01;

// ===================== Pezzi =====================

module blocco(x0, y0, w, l, h, r) {
    translate([x0, y0, 0]) hull() for (x = [r, w - r], y = [r, l - r]) translate([x, y, 0]) cylinder(r = r, h = h);
}

module guscio(h) { blocco(x_int0 - parete, y_int0 - parete, x_int1 - x_int0 + 2 * parete, y_int1 - y_int0 + 2 * parete, h, raggio); }

// fessura per un cavo nella parete sinistra, aperta in alto
module fessura(y, largh) {
    translate([x_int0 - parete - 1, y, cavo_z]) rotate([0, 90, 0]) cylinder(d = largh, h = parete + 2);
    translate([x_int0 - parete - 1, y - largh / 2, cavo_z]) cube([parete + 2, largh, alto_fondo]);
}

// blocchetto per la fascetta: il cavo ci appoggia sopra, la fascetta passa nel foro sotto il cavo
module blocchetto_fascetta(b) {
    y = riga_y(cavo_righe[b[1]]);
    x0 = x_int0 + b[0];
    top = cavo_z - cavo_d / 2;
    difference() {
        translate([x0, y - blocchetto[1] / 2, fondo_sp - e]) cube([blocchetto[0], blocchetto[1], top - fondo_sp + e]);
        translate([x0 + (blocchetto[0] - fascetta_foro[0]) / 2, y - blocchetto[1] / 2 - 1, top - fascetta_tetto - fascetta_foro[1]])
            cube([fascetta_foro[0], blocchetto[1] + 2, fascetta_foro[1]]);
    }
}

// prese d'aria: posizioni lungo le tre pareti
prese_dx = [for (y = [y_int0 + 4 : presa_passo : y_int1 - 4]) if (min([for (g = ganci_y) abs(y - g)]) > 6) y];
prese_x  = [for (x = [x_int0 + vite_dist + colonna_d / 2 + 3 : presa_passo : x_int1 - 4]) x];

module fondo() {
    difference() {
        union() {
            difference() {
                guscio(alto_fondo);
                translate([x_int0, y_int0, fondo_sp]) cube([x_int1 - x_int0, y_int1 - y_int0, alto_fondo]);
            }
            for (f = fori_fiss) translate([each f, fondo_sp - e]) cylinder(d = colonnina_d, h = colonnina_h + e);
            // rialzi per le sedi delle calamite
            for (c = calamite) translate([each F(c[0], c[1]), fondo_sp - e]) cylinder(d = calamita_d + 2.6, h = calamita_h + 1 - fondo_sp + e);
            // colonnine degli inserti, fuse con le pareti negli angoli di sinistra
            for (v = viti) translate([each v, fondo_sp - e]) cylinder(d = colonna_d, h = alto_fondo - fondo_sp + e);
            for (b = blocchetti) blocchetto_fascetta(b);
        }
        // viti della basetta, dall'alto
        for (f = fori_fiss) translate([each f, fondo_sp]) cylinder(d = foro_vite, h = colonnina_h + 1);
        // fori per gli inserti, e sotto un po' di spazio per la punta della vite
        for (v = viti) {
            translate([each v, alto_fondo - inserto_l - 1]) cylinder(d = inserto_foro, h = inserto_l + 2);
            translate([each v, alto_fondo - inserto_l - 5]) cylinder(d = vite_foro, h = 5);
        }
        // sedi delle calamite, aperte sotto
        for (c = calamite) translate([each F(c[0], c[1]), -e]) cylinder(d = calamita_d + 0.3, h = calamita_h + 0.2 + e);
        // fessure dei cavi
        for (r = cavo_righe) fessura(riga_y(r), cavo_d + 0.2);
        // tacca per la spina micro-USB, aperta in alto
        translate([x_int0 - parete - 1, usb_y - 6.5, usb_tacca[0]]) cube([parete + 2, 13, alto_fondo]);
        // sedi dei ganci: scavate nel lato interno della parete destra, da fuori non si vedono
        for (y = ganci_y)
            translate([x_int1 - 1, y - gancio_w / 2 - 0.5, gancio_z - 0.3]) cube([1 + gancio_sp + 0.2, gancio_w + 1, 2.5]);
        // prese d'aria sopra il piano della basetta
        for (y = prese_dx)
            translate([x_int1 - 1, y - presa_largh / 2, basetta_top + 3]) cube([parete + 2, presa_largh, presa_alta]);
        for (x = prese_x, yy = [y_int0 - parete - 1, y_int1 - 1])
            translate([x - presa_largh / 2, yy, basetta_top + 3]) cube([presa_largh, parete + 2, presa_alta]);
    }
}

// Simboli dei tasti, uguali al case USB: centrati e larghi circa "s" mm.
module simbolo(nome, s) {
    if (nome == "play")          // Scrivi
        polygon([[-s * 0.4, -s / 2], [-s * 0.4, s / 2], [s * 0.5, 0]]);
    else if (nome == "pausa")    // Ferma
        for (x = [-s * 0.3, s * 0.3]) translate([x - s * 0.14, -s / 2]) square([s * 0.28, s]);
    else if (nome == "ripeti") { // Ricomincia: freccia in giro, in senso orario
        r = s / 2; w = max(0.9, s * 0.14);
        difference() {
            circle(r = r);
            circle(r = r - w);
            translate([-0.01, -0.01]) square(r + 1);
        }
        translate([0, r - w / 2]) polygon([[0, w * 1.5], [0, -w * 1.5], [w * 2, 0]]);
    }
}

module gancio_profilo() {
    // sezione del gancio (x verso l'esterno, z verso l'alto, a coperchio montato):
    // smusso in basso per entrare, faccia piana in alto che aggancia la finestrella
    polygon([[0, 0], [gancio_sp, 1.5], [gancio_sp, 2], [0, 2]]);
}

module coperchio() {
    zl = alto_fondo;
    difference() {
        union() {
            translate([0, 0, zl]) guscio(coperchio_sp);
            // bordo interno, interrotto intorno alle colonnine degli inserti
            difference() {
                translate([x_int0 + tolleranza, y_int0 + tolleranza, zl - labbro_h])
                    cube([x_int1 - x_int0 - 2 * tolleranza, y_int1 - y_int0 - 2 * tolleranza, labbro_h + e]);
                translate([x_int0 + tolleranza + labbro_sp, y_int0 + tolleranza + labbro_sp, zl - labbro_h - 1])
                    cube([x_int1 - x_int0 - 2 * (tolleranza + labbro_sp), y_int1 - y_int0 - 2 * (tolleranza + labbro_sp), labbro_h + 2]);
                // intorno alle colonnine, fino all'angolo (se no restano pezzetti sottili)
                for (v = viti) hull() {
                    translate([each v, zl - labbro_h - 1]) cylinder(d = colonna_d + 2 * tolleranza, h = labbro_h + 1);
                    translate([x_int0 - 1, v[1] < 0 ? y_int0 - 1 : y_int1 - 1, zl - labbro_h - 1]) cube([2, 2, labbro_h + 1]);
                }
            }
            // a destra: ganci fissi sul bordo
            for (y = ganci_y)
                translate([x_int1 - tolleranza - e, y - gancio_w / 2, gancio_z])
                    rotate([90, 0, 0]) mirror([0, 0, 1]) linear_extrude(gancio_w) gancio_profilo();
            // linguette che chiudono le fessure dei cavi e li tengono fermi
            for (r = cavo_righe)
                translate([x_int0 - parete, riga_y(r) - (cavo_d + 0.2) / 2 + tolleranza, cavo_z + cavo_d / 2])
                    cube([parete, cavo_d + 0.2 - 2 * tolleranza, zl - (cavo_z + cavo_d / 2) + e]);
            // linguetta che chiude la tacca della USB sopra la spina
            translate([x_int0 - parete, usb_y - 6.5 + tolleranza, usb_tacca[1]])
                cube([parete, 13 - 2 * tolleranza, zl - usb_tacca[1] + e]);
            // linguette dei pulsantini, come nel case USB: tengono il corpo sui due lati senza zampine
            for (t = tasti, s = [-1, 1])
                translate([t[0] + s * (tasto_lato / 2 + 0.15) + (s < 0 ? -1.2 : 0), t[1] - guida_l / 2, zl - guida_h])
                    cube([1.2, guida_l, guida_h + e]);
            // colonnine della barretta
            for (x = barra_viti_x) translate([x, tasti[0][1], barra_z]) cylinder(d = barra_occhio, h = zl - barra_z + e);
            // tubetti sopra LED e BOOTSEL
            translate([each P(pico_led), pico_z + pico_sp + usb_alta + 0.6]) cylinder(d = 4.4, h = zl - (pico_z + pico_sp + usb_alta + 0.6) + e);
            translate([each P(pico_bootsel), pico_z + pico_sp + 3]) cylinder(d = 4, h = zl - (pico_z + pico_sp + 3) + e);
        }
        // fori svasati per le viti M3
        for (v = viti) {
            translate([each v, zl - 1]) cylinder(d = vite_foro, h = coperchio_sp + 2);
            translate([each v, zl + coperchio_sp - (vite_testa - vite_foro) / 2])
                cylinder(d1 = vite_foro, d2 = vite_testa, h = (vite_testa - vite_foro) / 2 + e);
        }
        // fori delle viti della barretta (ciechi: sopra resta 1 mm di coperchio)
        for (x = barra_viti_x) translate([x, tasti[0][1], barra_z - 1]) cylinder(d = barra_vite_foro, h = zl - barra_z + 1 + coperchio_sp - 1);
        // fori dei pulsanti, del LED e del BOOTSEL
        for (t = tasti) translate([each t, zl - 1]) cylinder(d = tasto_d + 0.6, h = coperchio_sp + 2);
        translate([each P(pico_led), 0]) cylinder(d = 3, h = 50);
        translate([each P(pico_bootsel), 0]) cylinder(d = 2.2, h = 50);
        // anelli, simboli e scritte incisi
        zt = zl + coperchio_sp - incisione;
        for (i = [0 : len(tasti) - 1]) {
            c = tasti[i];
            translate([each c, zt]) difference() { cylinder(d = 8.4, h = 1); translate([0, 0, -1]) cylinder(d = 7.2, h = 3); }
            translate([c[0], c[1] + simbolo_dist, zt]) linear_extrude(1) simbolo(tasti_simbolo[i], simbolo_lato);
        }
        for (i = [0 : len(cavi_nome) - 1])
            translate([x_int0 + 1.5, scritte_y[i], zt])
                linear_extrude(1) text(cavi_nome[i], size = scritta_h, font = "Liberation Sans:style=Bold", valign = "center");
    }
}

// Barretta, con il lato che tocca i tasti in basso (z = 0): si stampa cosi', piatta
module barretta() {
    y = tasti[0][1];
    difference() {
        linear_extrude(barra_sp) union() {
            hull() for (x = barra_x) translate([x + barra_largh / 2 * (x == barra_x[0] ? 1 : -1), y]) circle(d = barra_largh);
            for (x = barra_viti_x) translate([x, y]) circle(d = barra_occhio);
        }
        for (x = barra_viti_x) translate([x, y, -1]) cylinder(d = barra_foro, h = barra_sp + 2);
    }
}

module barretta_montata() { translate([0, 0, barra_z - barra_sp]) barretta(); }

// ===================== Controllo =====================
// Ingombri di basetta, pin femmina, Pico, presa e spina USB, pulsantini, cavi, calamite, viti e delle zone
// dei componenti: "controllo" mostra cosa tocca la scatola. Restano solo gli appoggi voluti: la basetta
// sulle colonnine, il cavo sui blocchetti e sotto le linguette, i tasti sotto il coperchio e sulla barretta.

module ingombri() {
    translate([0, 0, basetta_z]) difference() {
        cube([basetta[0], basetta[1], basetta_sp]);
        for (f = fori_fiss) translate([each f, -1]) cylinder(d = 2, h = 5);
    }
    // teste delle viti M2 della basetta
    for (f = fori_fiss) translate([each f, basetta_top]) cylinder(d = 4, h = 1.6);
    // pin femmina
    for (r = [9, 16]) translate([F("A", r)[0] - passo / 2, riga_y(r) - passo / 2, basetta_top]) cube([20 * passo, passo, header_h]);
    // Pico, presa e spina USB (guscio 11 x 7,5 mm, infilato fino alla presa, lungo fin fuori dalla scatola)
    translate([pico_x0, pico_y0, pico_z]) cube([pico_l, pico_w, pico_sp]);
    translate([pico_x0 - usb_sporgenza, usb_y - 4, pico_z + pico_sp]) cube([4.5 + usb_sporgenza, 8, usb_alta]);
    translate([pico_x0 - usb_sporgenza - 0.1 - 40, usb_y - 5.5, usb_z - 3.75]) cube([40, 11, 7.5]);
    // modulo, fusibile e diodo: colonne A...H, righe 01...07, fino a 14 mm
    translate([F("A", 1)[0] - passo / 2, riga_y(1) - passo / 2, basetta_top]) cube([8 * passo, 7 * passo, 14]);
    // sotto i tasti: colonne I...X, righe 01...07, fino a 7 mm
    translate([F("I", 1)[0] - passo / 2, riga_y(1) - passo / 2, basetta_top]) cube([16 * passo, 7 * passo, 7]);
    // pulsantini: corpo, pulsante e zampine dritte
    for (t = tasti) {
        c = t;
        zc = alto_fondo - tasto_corpo;
        translate([c[0] - tasto_lato / 2, c[1] - tasto_lato / 2, zc]) cube([tasto_lato, tasto_lato, tasto_corpo - e]);
        translate([each c, zc]) cylinder(d = tasto_d, h = tasto_alto);
        for (sx = [-2.25, 2.25], sy = [-1, 1]) translate([c[0] + sx - 0.4, c[1] + sy * 3.25 - 0.4, zc - tasto_zampa]) cube([0.8, 0.8, tasto_zampa]);
    }
    // cavi, da fuori fino al bordo della basetta
    for (r = cavo_righe) translate([x_int0 - parete - 10, riga_y(r), cavo_z]) rotate([0, 90, 0]) cylinder(d = cavo_d, h = parete + 10 + gioco_sx);
    // calamite
    for (c = calamite) translate([each F(c[0], c[1]), 0]) cylinder(d = calamita_d, h = calamita_h);
}

// ===================== Scelta della parte =====================

if (parte == "controllo") intersection() { union() { fondo(); coperchio(); barretta_montata(); } ingombri(); }
else if (parte == "ingombri") { color("SteelBlue", 0.4) fondo(); color("Gainsboro", 0.4) coperchio(); color("Orange") barretta_montata(); color("Green") ingombri(); }
else if (parte == "fondo") fondo();
else if (parte == "coperchio") translate([0, 0, alto_fondo + coperchio_sp]) rotate([180, 0, 0]) coperchio();
else if (parte == "barretta") barretta();
else if (parte == "esploso") { color("SteelBlue") fondo(); color("Gainsboro") translate([0, 0, 30]) { coperchio(); color("Orange") translate([0, 0, -12]) barretta_montata(); } }
else { color("SteelBlue") fondo(); color("Gainsboro") coperchio(); color("Orange") barretta_montata(); }
