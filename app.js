// Board per iPhone: data e ora, To do e Memo. Il resto della Board resta sul PC.
// I dati stanno nella memoria del browser di questo telefono; se è collegato (nucleo.js) sono la
// copia di quelli del repository privato, se no sono dati finti di prova.
'use strict';
const $ = (id) => document.getElementById(id);
const CHIAVE = 'board-chiave-github';
const DA_INVIARE = 'board-da-inviare';
const ULTIMA = 'board-ultima-sincronia';

// ---------- Dati ----------
const collegato = () => !!localStorage.getItem(CHIAVE);
const posto = () => (collegato() ? 'board-dati' : 'board-prova');
function leggiStato() {
  try { const s = JSON.parse(localStorage.getItem(posto())); if (nucleo.valido(s)) return s; } catch { /* si riparte */ }
  return collegato() ? nucleo.vuoto() : datiFinti();
}
const scriviStato = (s) => localStorage.setItem(posto(), JSON.stringify(s));

let stato = leggiStato();
scriviStato(stato);
let todo = nucleo.lista(stato, 'todo');
let memo = nucleo.lista(stato, 'memo');

const sincronia = nucleo.creaSincronia({
  api: 'https://api.github.com', repo: 'isybey/board-dati', file: 'board.json', messaggio: 'Board: modifiche dall\'iPhone', creaSeManca: false,
  chiave: () => localStorage.getItem(CHIAVE),
  locale: () => stato,
  accogli: (s) => {
    if (timerMemo) salvaMemo(); // prima si mette al sicuro il testo appena scritto
    stato = nucleo.unisci(s, stato);
    scriviStato(stato);
    mostraArrivate();
  },
  daInviare: () => !!localStorage.getItem(DA_INVIARE),
  segna: (si) => { if (si) localStorage.setItem(DA_INVIARE, '1'); else localStorage.removeItem(DA_INVIARE); },
  avvisa: () => { if (sincronia.ultima) localStorage.setItem(ULTIMA, sincronia.ultima); disegnaCollegamento(); },
});
sincronia.ultima = Number(localStorage.getItem(ULTIMA)) || 0;

// Porta nello stato quello che è cambiato nella lista a schermo.
function salva(tipo) {
  const nuova = tipo === 'todo' ? todo : memo;
  stato = nucleo.applica(stato, tipo, nucleo.lista(stato, tipo), nuova);
  scriviStato(stato);
  sincronia.modificato();
}

// Dal PC è arrivato qualcosa: le voci già a schermo restano gli stessi oggetti, così chi sta
// scrivendo non perde il filo; il riquadro in uso si ridisegna appena si finisce.
const sospesi = { todo: false, memo: false };
function adotta(mie, arrivate) {
  const perId = new Map(mie.map((v) => [v.id, v]));
  return arrivate.map((v) => {
    const mia = perId.get(v.id);
    if (!mia) return v;
    for (const k of Object.keys(mia)) if (!(k in v)) delete mia[k];
    return Object.assign(mia, v);
  });
}
function mostraArrivate() {
  const appenaCreati = memo.filter((m) => !m.testo && !stato.memo.some((v) => v.id === m.id));
  todo = adotta(todo, nucleo.lista(stato, 'todo'));
  memo = [...appenaCreati, ...adotta(memo, nucleo.lista(stato, 'memo'))];
  sospesi.todo = sospesi.memo = true;
  ridisegnaSospesi();
}
function ridisegnaSospesi() {
  if (sospesi.todo && !document.activeElement.closest('#todo-lista input:not([type=checkbox])')) disegnaTodo();
  if (sospesi.memo && !document.activeElement.closest('.postit textarea')) disegnaMemo();
}

const nuovoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6).padEnd(4, '0');

// ---------- Data e ora ----------
const giorno = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const due = (n) => String(n).padStart(2, '0');
const fmtData = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtBreve = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
let oggi = giorno();

function orologio() {
  const d = new Date();
  $('ore').textContent = `${due(d.getHours())}:${due(d.getMinutes())}`;
  $('sec').textContent = due(d.getSeconds());
  $('data').textContent = fmtData.format(d);
  if (giorno(d) !== oggi) { oggi = giorno(d); sospesi.todo = true; ridisegnaSospesi(); }
}

function etichettaData(iso) {
  const d = new Date(`${iso}T12:00`);
  const diff = Math.round((d - new Date(`${oggi}T12:00`)) / 86400000);
  if (diff === 0) return ['oggi', 'oggi'];
  if (diff === 1) return ['domani', ''];
  if (diff === -1) return ['ieri', 'scaduta'];
  return [fmtBreve.format(d).replace(/\./g, ''), diff < 0 ? 'scaduta' : ''];
}

// ---------- Avvisi ----------
let annulla = null;
let timerToast = null;
function toast(testo, rimedio) {
  $('toast-testo').textContent = testo;
  annulla = rimedio || null;
  $('toast-annulla').hidden = !rimedio;
  $('toast').hidden = false;
  clearTimeout(timerToast);
  timerToast = setTimeout(() => { $('toast').hidden = true; }, rimedio ? 6000 : 3500);
}
$('toast-annulla').addEventListener('click', () => { $('toast').hidden = true; annulla?.(); });

// ---------- To do ----------
const ICONA_CAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>';

// Le voci spuntate nei giorni scorsi le archivia il PC: qui si smette solo di mostrarle.
const visibile = (t) => !(t.fatto && t.fattaIl && t.fattaIl < oggi);

function disegnaTodo() {
  sospesi.todo = false;
  nucleo.ordinaTodo(todo);
  const viste = todo.filter(visibile);
  $('todo-lista').replaceChildren(...viste.map(rigaTodo));
  const fatte = viste.filter((t) => t.fatto).length;
  $('todo-conta').textContent = `${fatte}/${viste.length}`;
  $('todo-barra').style.width = viste.length ? `${(fatte / viste.length) * 100}%` : '0';
  $('todo-vuoto').hidden = viste.length > 0;
}

function rigaTodo(t) {
  const li = document.createElement('li');
  li.className = t.fatto ? 'todo fatto' : 'todo';
  li.dataset.id = t.id;

  const spunta = document.createElement('label');
  spunta.className = 'check';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = !!t.fatto;
  cb.setAttribute('aria-label', `Fatto: ${t.testo}`);
  cb.addEventListener('change', () => {
    t.fatto = cb.checked;
    if (t.fatto) t.fattaIl = oggi; else delete t.fattaIl;
    nucleo.ordinaTodo(todo);
    salva('todo');
    disegnaTodo();
  });
  spunta.append(cb);

  const testo = document.createElement('div');
  testo.className = 'todo-testo';
  testo.textContent = t.testo;
  testo.addEventListener('click', () => { if (!testo.querySelector('input')) modifica(t, testo); });
  li.append(spunta, testo);

  const nato = nucleo.natoIl(t.id);
  if (!t.data && !t.fatto && nato && giorno(nato) < oggi) {
    const e = document.createElement('span');
    e.className = 'ieri';
    e.textContent = 'da ieri';
    li.append(e);
  }

  const data = document.createElement('div');
  const aggiorna = () => {
    data.className = 'data-voce';
    if (t.data) {
      const [scritta, classe] = etichettaData(t.data);
      if (classe) data.classList.add(classe);
      const chip = document.createElement('span');
      chip.textContent = scritta;
      data.replaceChildren(chip, campo);
    } else { data.innerHTML = ICONA_CAL; data.append(campo); }
  };
  const campo = document.createElement('input');
  campo.type = 'date';
  campo.className = 'data-sopra';
  campo.value = t.data || '';
  campo.setAttribute('aria-label', `Data: ${t.testo}`);
  // iOS avvisa a ogni giorno toccato, con il calendario ancora aperto: la riga si riordina alla chiusura.
  campo.addEventListener('change', () => {
    if (campo.value) t.data = campo.value; else delete t.data;
    salva('todo');
    sospesi.todo = true;
    if (document.activeElement !== campo) ridisegnaSospesi();
  });
  campo.addEventListener('blur', () => setTimeout(ridisegnaSospesi));
  aggiorna();
  li.append(data);

  const via = document.createElement('button');
  via.type = 'button';
  via.className = 'via';
  via.textContent = '×';
  via.setAttribute('aria-label', `Elimina: ${t.testo}`);
  via.addEventListener('click', () => {
    const i = todo.indexOf(t);
    todo = todo.filter((v) => v !== t);
    salva('todo');
    disegnaTodo();
    toast('Voce eliminata', () => { if (!todo.some((v) => v.id === t.id)) { todo.splice(i, 0, t); salva('todo'); disegnaTodo(); } });
  });
  li.append(via);
  return li;
}

function modifica(t, el) {
  const input = document.createElement('input');
  input.value = t.testo;
  input.maxLength = 200;
  input.enterKeyHint = 'done';
  input.setAttribute('aria-label', 'Modifica la voce');
  el.replaceChildren(input);
  input.focus();
  let finito = false;
  const fine = (salvare, dopo) => {
    if (finito) return;
    finito = true;
    const v = input.value.trim();
    if (salvare && v && v !== t.testo) {
      t.testo = v;
      if (!todo.includes(t)) todo.push(t); // eliminata intanto dal PC: chi la sta scrivendo la tiene
      salva('todo');
    }
    if (dopo) setTimeout(disegnaTodo); else disegnaTodo();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) fine(true);
    if (e.key === 'Escape') fine(false);
  });
  // Si ridisegna un attimo dopo, così il tocco che ha tolto il fuoco arriva dove era diretto.
  input.addEventListener('blur', () => fine(true, true));
}

function mostraDataNuova() {
  const v = $('todo-data').value;
  $('todo-data-btn').classList.toggle('attiva', !!v);
  $('todo-data-testo').textContent = v ? etichettaData(v)[0] : '';
}
$('todo-data').addEventListener('change', mostraDataNuova);
$('todo-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const testo = $('todo-input').value.trim();
  if (!testo) { $('todo-input').focus(); return; }
  const voce = { id: nuovoId(), testo, fatto: false };
  if ($('todo-data').value) voce.data = $('todo-data').value;
  todo.push(voce);
  nucleo.ordinaTodo(todo);
  $('todo-input').value = $('todo-data').value = '';
  mostraDataNuova();
  salva('todo');
  disegnaTodo();
});

// ---------- Memo ----------
const COLORI = [['giallo', '#ffe08a'], ['rosa', '#ffb3c8'], ['menta', '#a8ecd4'], ['azzurro', '#a6dcff'], ['lilla', '#d6bcff'], ['pesca', '#ffc4a3']];
const indiceColore = (nome) => Math.max(0, COLORI.findIndex(([n]) => n === nome));
let timerMemo = null;
function salvaMemo() { clearTimeout(timerMemo); timerMemo = null; salva('memo'); }

function contaMemo() {
  $('memo-conta').textContent = memo.length;
  $('memo-vuoto').hidden = memo.length > 0;
}
function altezza(testo) { testo.style.height = 'auto'; testo.style.height = `${testo.scrollHeight}px`; }

function disegnaMemo() {
  sospesi.memo = false;
  $('memo-griglia').replaceChildren(...memo.map(postit));
  $('memo-griglia').querySelectorAll('textarea').forEach(altezza);
  contaMemo();
}

function postit(m) {
  const p = document.createElement('div');
  p.className = 'postit';
  p.dataset.id = m.id;
  const testo = document.createElement('textarea');
  testo.value = m.testo;
  testo.maxLength = 500;
  testo.rows = 2;
  testo.placeholder = 'Scrivi qui…';
  testo.setAttribute('aria-label', 'Testo del post-it');
  testo.addEventListener('input', () => {
    m.testo = testo.value;
    if (!memo.includes(m)) memo.unshift(m); // staccato intanto dal PC: chi lo sta scrivendo lo tiene
    altezza(testo);
    clearTimeout(timerMemo);
    timerMemo = setTimeout(salvaMemo, 400);
  });
  const stacca = () => { memo = memo.filter((v) => v !== m); salvaMemo(); disegnaMemo(); };
  testo.addEventListener('blur', () => {
    if (timerMemo) salvaMemo();
    if (!testo.value.trim() && memo.includes(m)) stacca(); // un post-it lasciato vuoto si stacca da solo
    setTimeout(ridisegnaSospesi);
  });

  const piede = document.createElement('div');
  piede.className = 'postit-piede';
  const colore = document.createElement('button');
  colore.type = 'button';
  colore.append(document.createElement('i'));
  const colora = () => {
    const i = indiceColore(m.colore);
    p.style.setProperty('--p', COLORI[i][1]);
    const prossimo = COLORI[(i + 1) % COLORI.length];
    colore.firstChild.style.background = prossimo[1];
    colore.setAttribute('aria-label', `Cambia colore: ${prossimo[0]}`);
  };
  colore.addEventListener('mousedown', (e) => e.preventDefault()); // non togliere il fuoco al testo
  colore.addEventListener('click', () => { m.colore = COLORI[(indiceColore(m.colore) + 1) % COLORI.length][0]; colora(); if (m.testo) salvaMemo(); });
  colora();
  const via = document.createElement('button');
  via.type = 'button';
  via.textContent = '×';
  via.setAttribute('aria-label', 'Elimina il post-it');
  via.addEventListener('mousedown', (e) => e.preventDefault());
  via.addEventListener('click', () => {
    const i = memo.indexOf(m);
    const pieno = !!m.testo.trim();
    stacca();
    if (pieno) toast('Post-it staccato', () => { if (!memo.some((v) => v.id === m.id)) { memo.splice(i, 0, m); salvaMemo(); disegnaMemo(); } });
  });
  piede.append(colore, via);
  p.append(testo, piede);
  return p;
}

$('memo-nuovo').addEventListener('click', () => {
  // In cima, con un colore diverso da quello prima. Il fuoco va dato subito: iOS apre la tastiera solo durante il tocco.
  const nuovo = { id: nuovoId(), testo: '', colore: COLORI[(indiceColore(memo[0]?.colore || 'pesca') + 1) % COLORI.length][0] };
  memo = [nuovo, ...memo.filter((m) => m.testo.trim())];
  disegnaMemo();
  $('memo-griglia').querySelector('textarea').focus();
});

// ---------- Collegamento con il PC ----------
function testoSincronia() {
  if (!collegato()) return 'Non collegato · dati finti';
  if (sincronia.inCorso) return 'Sincronizzo…';
  const attesa = localStorage.getItem(DA_INVIARE);
  if (sincronia.problema) return `${sincronia.problema}${attesa ? ' · modifiche da inviare' : ''}`;
  if (attesa) return 'Modifiche da inviare';
  if (!sincronia.ultima) return 'In attesa dei dati…';
  const q = new Date(sincronia.ultima);
  return `✓ Sincronizzato ${giorno(q) === oggi ? 'alle' : `${fmtBreve.format(q).replace(/\./g, '')},`} ${due(q.getHours())}:${due(q.getMinutes())}`;
}
function disegnaCollegamento() {
  const si = collegato();
  $('stato-sincronia').textContent = testoSincronia();
  $('apri-collegamento').textContent = si ? 'Collegamento' : 'Collega al PC';
  $('ricomincia').hidden = si;
  $('collegamento-testo').textContent = si ? testoSincronia()
    : 'Incolla la chiave che apre solo il repository board-dati. Resta su questo telefono, e i dati finti lasciano il posto a To do e Memo del PC.';
  $('chiave').hidden = $('collega-ora').hidden = si;
  $('sincronizza-ora').hidden = $('scollega').hidden = !si;
}
function errore(testo) { $('collegamento-errore').textContent = testo; $('collegamento-errore').hidden = !testo; }
function cambiaFonte() {
  stato = leggiStato();
  scriviStato(stato);
  todo = nucleo.lista(stato, 'todo');
  memo = nucleo.lista(stato, 'memo');
  disegnaTodo(); disegnaMemo(); disegnaCollegamento();
}

$('apri-collegamento').addEventListener('click', () => { errore(''); disegnaCollegamento(); $('collegamento').showModal(); });
$('chiudi-collegamento').addEventListener('click', () => $('collegamento').close());
$('collegamento').addEventListener('close', () => { $('chiave').value = ''; });
$('modulo-collegamento').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (collegato() || $('collega-ora').disabled) return;
  errore('');
  $('collega-ora').disabled = true;
  try {
    const { token, dati } = await sincronia.controlla($('chiave').value);
    // Si parte dai dati del repository: quelli finti non si mescolano mai con i veri.
    localStorage.setItem('board-dati', JSON.stringify(dati));
    localStorage.removeItem(DA_INVIARE);
    localStorage.setItem(CHIAVE, token);
    cambiaFonte();
    $('collegamento').close();
    toast('Telefono collegato');
    sincronia.adesso();
  } catch (x) {
    errore(`${x.message}.`);
  } finally { $('collega-ora').disabled = false; }
});
$('sincronizza-ora').addEventListener('click', () => sincronia.adesso());
$('scollega').addEventListener('click', () => {
  if (!confirm(localStorage.getItem(DA_INVIARE)
    ? 'Ci sono modifiche non ancora inviate: scollegando si perdono. Scollegare lo stesso?'
    : 'Togliere la chiave e la copia dei dati da questo telefono? Sul PC e nel repository resta tutto.')) return;
  for (const k of ['board-dati', CHIAVE, DA_INVIARE, ULTIMA]) localStorage.removeItem(k);
  sincronia.azzera();
  cambiaFonte();
  $('collegamento').close();
});
$('ricomincia').addEventListener('click', () => {
  if (!confirm('Rimettere i dati finti di partenza? Le modifiche di prova vanno perse.')) return;
  localStorage.removeItem('board-prova');
  cambiaFonte();
});

// ---------- Avvio ----------
orologio();
setInterval(orologio, 1000);
disegnaTodo();
disegnaMemo();
document.fonts?.ready.then(() => $('memo-griglia').querySelectorAll('textarea').forEach(altezza));
window.addEventListener('resize', () => $('memo-griglia').querySelectorAll('textarea').forEach(altezza));
disegnaCollegamento();
// Quando: all'apertura, tornando sull'app, quando torna la rete e ogni minuto mentre è aperta.
sincronia.adesso();
document.addEventListener('visibilitychange', () => {
  if (timerMemo) salvaMemo();
  if (!document.hidden) orologio();
  if (!document.hidden || localStorage.getItem(DA_INVIARE)) sincronia.adesso();
});
window.addEventListener('online', () => sincronia.adesso());
setInterval(() => { if (!document.hidden) sincronia.adesso(); }, 60000);
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});
