// Dati inventati per provare l'app senza collegarla al PC.
'use strict';
function datiFinti() {
  const giorno = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const id = (giorni, n) => (Date.now() - giorni * 86400000 + n).toString(36) + `fin${n}`;
  return nucleo.daZero({
    todo: [
      { id: id(2, 1), testo: 'Rispondere alla mail della libreria', data: giorno(-1) },
      { id: id(1, 2), testo: 'Innaffiare le piante', data: giorno(0) },
      { id: id(0, 3), testo: 'Comprare il regalo per la zia', data: giorno(1) },
      { id: id(0, 4), testo: 'Prenotare il treno per la gita al lago', data: giorno(6) },
      { id: id(1, 5), testo: 'Sistemare la scrivania' },
      { id: id(0, 6), testo: 'Fare la spesa', data: giorno(0), fatto: true, fattaIl: giorno(0) },
    ],
    memo: [
      { id: id(0, 7), testo: 'Ricetta dei biscotti: 200 g di farina, 100 g di burro, un pizzico di cannella', colore: 'giallo' },
      { id: id(1, 8), testo: 'Film da vedere:\n- quello sul faro\n- il musical', colore: 'rosa' },
      { id: id(3, 9), testo: 'Misure mensola: 80 × 25 cm', colore: 'menta' },
    ],
  });
}
