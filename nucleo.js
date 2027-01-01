// Board — nucleo della sincronizzazione, IDENTICO sul PC (Board/electron/nucleo.cjs) e sull'iPhone
// (Board iPhone/nucleo.js). Se si cambia uno, va copiato nell'altro.
//
// Stato condiviso: { versione, todo, memo, ordine: { todo, memo }, eliminati }
// - ogni voce ha "modificato": tra due versioni della stessa voce vince la più recente;
// - "eliminati" ricorda per 90 giorni le voci tolte, così non tornano dall'altro dispositivo;
// - "ordine" è la sequenza scelta trascinando sul PC: anche qui vince la più recente.
// L'unione dà lo stesso risultato in qualunque ordine la si faccia, quindi i dispositivi arrivano
// sempre allo stesso file e poi si fermano.
(function (radice, crea) {
  if (typeof module === 'object' && module.exports) module.exports = crea();
  else radice.nucleo = crea();
})(globalThis, () => {
  'use strict';
  const CAMPI = { todo: ['testo', 'fatto', 'fattaIl', 'data'], memo: ['testo', 'colore'] };
  const TIPI = Object.keys(CAMPI);
  const GIORNI_ELIMINATI = 90;

  const vuoto = () => ({
    versione: 1, todo: [], memo: [],
    ordine: { todo: { ids: [], modificato: '' }, memo: { ids: [], modificato: '' } },
    eliminati: {},
  });

  // Solo i campi condivisi, sempre nello stesso ordine: due voci uguali danno lo stesso testo.
  function pulita(tipo, v) {
    const p = { id: v.id };
    for (const c of CAMPI[tipo]) {
      if (c === 'fatto') p.fatto = !!v.fatto;
      else if (c === 'testo') p.testo = String(v.testo ?? '');
      else if (v[c]) p[c] = String(v[c]);
    }
    return p;
  }
  const testoDi = (tipo, v) => JSON.stringify(pulita(tipo, v));
  const perId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  // Adesso, ma sempre dopo le date passate: un orologio un po' indietro non fa perdere la modifica.
  function istante(...dopo) {
    const t = Math.max(Date.now(), ...dopo.filter(Boolean).map((d) => Date.parse(d) + 1).filter(Number.isFinite));
    return new Date(t).toISOString();
  }

  // Il giorno in cui è nata una voce: gli id cominciano con l'ora in base 36.
  function natoIl(id) {
    const ms = parseInt(String(id).slice(0, 8), 36);
    return ms > 1.6e12 && ms < 4e12 ? new Date(ms) : null;
  }

  function valido(s) {
    return !!s && typeof s === 'object' && TIPI.every((t) => Array.isArray(s[t]) && s[t].every((v) => v && typeof v.id === 'string'));
  }

  function unisci(a, b) {
    const u = vuoto();
    for (const s of [a, b]) {
      for (const [id, ora] of Object.entries(s.eliminati || {})) if (ora > (u.eliminati[id] || '')) u.eliminati[id] = ora;
    }
    const limite = new Date(Date.now() - GIORNI_ELIMINATI * 86400000).toISOString();
    for (const id of Object.keys(u.eliminati)) if (u.eliminati[id] < limite) delete u.eliminati[id];
    for (const t of TIPI) {
      const scelte = new Map();
      for (const v of [...a[t], ...b[t]]) {
        const nuova = { ...pulita(t, v), modificato: String(v.modificato || '') };
        const c = scelte.get(v.id);
        if (!c || nuova.modificato > c.modificato || (nuova.modificato === c.modificato && testoDi(t, nuova) > testoDi(t, c))) scelte.set(v.id, nuova);
      }
      u[t] = [...scelte.values()].filter((v) => !(u.eliminati[v.id] >= v.modificato)).sort(perId);
      const ordini = [a, b].map((s) => s.ordine?.[t]).filter((o) => Array.isArray(o?.ids))
        .map((o) => ({ ids: o.ids.map(String), modificato: String(o.modificato || '') }));
      ordini.sort((x, y) => (x.modificato < y.modificato ? 1 : x.modificato > y.modificato ? -1 : JSON.stringify(y.ids) > JSON.stringify(x.ids) ? 1 : -1));
      if (ordini[0]) u.ordine[t] = ordini[0];
    }
    return u;
  }

  function impronta(s) {
    const voci = (t) => [...s[t]].sort(perId).map((v) => [testoDi(t, v), v.modificato || '']);
    return JSON.stringify([...TIPI.map(voci), ...TIPI.map((t) => [s.ordine?.[t]?.ids || [], s.ordine?.[t]?.modificato || '']),
      Object.entries(s.eliminati || {}).sort((x, y) => (x[0] < y[0] ? -1 : 1))]);
  }

  // Prima le voci da fare, poi quelle spuntate; in ogni gruppo per data, poi quelle senza data.
  // È stabile: a parità di data resta l'ordine scelto trascinando.
  const ordinaTodo = (l) => l.sort((a, b) => (!!a.fatto - !!b.fatto) || (a.data || '9999-99-99').localeCompare(b.data || '9999-99-99'));

  // Le voci come le mostrano le app. Chi non è ancora nell'ordine: to do in fondo, memo in cima.
  function lista(s, tipo) {
    const posto = new Map((s.ordine?.[tipo]?.ids || []).map((id, i) => [id, i]));
    const note = s[tipo].filter((v) => posto.has(v.id)).sort((a, b) => posto.get(a.id) - posto.get(b.id));
    const nuove = s[tipo].filter((v) => !posto.has(v.id)).sort(perId);
    const tutte = (tipo === 'memo' ? [...nuove.reverse(), ...note] : [...note, ...nuove]).map((v) => pulita(tipo, v));
    return tipo === 'todo' ? ordinaTodo(tutte) : tutte;
  }

  // Un'app ha cambiato la sua lista da "prima" a "dopo": si riportano nello stato solo le differenze.
  // "prima" è quello che l'app aveva davvero davanti: se intanto sono arrivate voci nuove, non averle
  // in "dopo" non vuol dire che sono state eliminate.
  function applica(s, tipo, prima, dopo) {
    const n = JSON.parse(JSON.stringify(s));
    n.eliminati ||= {};
    const voci = new Map(n[tipo].map((v) => [v.id, v]));
    const era = new Map(prima.map((v) => [v.id, pulita(tipo, v)]));
    const ids = [];
    for (const v of dopo) {
      if (!v.id) continue;
      ids.push(v.id);
      const nuova = pulita(tipo, v);
      const vecchia = era.get(v.id);
      if (vecchia && JSON.stringify(vecchia) === JSON.stringify(nuova)) continue;
      const attuale = voci.get(v.id);
      let risultato = nuova;
      if (vecchia && attuale) {
        risultato = { ...attuale };
        for (const c of CAMPI[tipo]) if (vecchia[c] !== nuova[c]) risultato[c] = nuova[c];
        risultato = pulita(tipo, risultato);
      }
      voci.set(v.id, { ...risultato, modificato: istante(attuale?.modificato, n.eliminati[v.id]) });
    }
    const restano = new Set(ids);
    for (const id of era.keys()) {
      if (restano.has(id)) continue;
      n.eliminati[id] = istante(voci.get(id)?.modificato, n.eliminati[id]);
      voci.delete(id);
    }
    n[tipo] = [...voci.values()];
    const sequenza = prima.map((v) => v.id).filter((id) => restano.has(id));
    if (sequenza.join() !== ids.join()) n.ordine[tipo] = { ids, modificato: istante(n.ordine[tipo]?.modificato) };
    return n;
  }

  // Primo collegamento: ogni voce vale dalla sua nascita, così una modifica già fatta altrove vince.
  function daZero(liste) {
    const s = vuoto();
    for (const t of TIPI) {
      s[t] = liste[t].map((v) => ({ ...pulita(t, v), modificato: (natoIl(v.id) || new Date()).toISOString() }));
      s.ordine[t] = { ids: liste[t].map((v) => v.id), modificato: new Date().toISOString() };
    }
    return s;
  }

  // ---------- GitHub ----------
  class Errore extends Error {}

  function codifica(dati) {
    const byte = new TextEncoder().encode(JSON.stringify(dati, null, 1) + '\n');
    let s = '';
    for (let i = 0; i < byte.length; i += 8192) s += String.fromCharCode(...byte.subarray(i, i + 8192));
    return btoa(s);
  }
  const decodifica = (b64) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0))));

  // o: { api, repo, file, messaggio, creaSeManca, chiave(), locale(), accogli(stato), daInviare(), segna(si), avvisa() }
  function creaSincronia(o) {
    let etag = null;
    let inCorso = null;
    let ancora = false;
    let problema = '';
    let ultima = 0;
    let timer = null;

    async function chiedi(percorso, { token = o.chiave(), ...opzioni } = {}) {
      let r;
      try {
        r = await fetch(`${o.api}/repos/${o.repo}${percorso}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(20000),
          ...opzioni,
          headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...opzioni.headers },
        });
      } catch { throw new Errore('Senza internet'); }
      if (r.status === 401) throw new Errore('La chiave non è valida o è scaduta');
      if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw new Errore('GitHub chiede di aspettare un po\'');
      if (r.status === 403) throw new Errore('La chiave non ha il permesso di scrivere (Contents: Read and write)');
      if (r.status >= 500) throw new Errore('GitHub non risponde');
      return r;
    }

    async function leggi(opzioni) {
      const r = await chiedi(`/contents/${o.file}`, opzioni);
      if (r.status === 304) return null;
      if (r.status === 404) {
        if (o.creaSeManca) return { dati: vuoto(), sha: undefined, etag: null };
        throw new Errore('Nel repository non ci sono ancora dati: collega prima il PC');
      }
      if (!r.ok) throw new Errore(`Risposta inattesa di GitHub (${r.status})`);
      const { content, encoding, sha } = await r.json();
      if (encoding !== 'base64') throw new Errore('Il file dei dati è troppo grande');
      let dati = null;
      try { dati = decodifica(content); } catch { /* controllato qui sotto */ }
      if (!valido(dati)) throw new Errore('Il file dei dati è rovinato');
      return { dati, sha, etag: r.headers.get('etag') };
    }

    async function giro() {
      for (let tentativo = 0; tentativo < 5; tentativo++) {
        const token = o.chiave();
        const remoto = await leggi(!o.daInviare() && etag ? { headers: { 'If-None-Match': etag } } : {});
        if (!remoto) return;
        if (o.chiave() !== token) return; // scollegato nel frattempo
        const uniti = unisci(remoto.dati, o.locale());
        etag = remoto.etag;
        if (!remoto.sha || impronta(uniti) !== impronta(remoto.dati)) {
          etag = null;
          const r = await chiedi(`/contents/${o.file}`, {
            method: 'PUT', body: JSON.stringify({ message: o.messaggio, content: codifica(uniti), sha: remoto.sha }),
          });
          // Un altro dispositivo ha salvato nel frattempo: si rilegge e si riunisce.
          if (r.status === 409 || r.status === 422) { await new Promise((ok) => setTimeout(ok, 300 + Math.random() * 700)); continue; }
          if (!r.ok) throw new Errore(`GitHub non ha accettato le modifiche (${r.status})`);
          if (o.chiave() !== token) return;
        }
        const inviata = impronta(uniti);
        if (impronta(o.locale()) !== inviata) o.accogli(unisci(uniti, o.locale()));
        // Modifiche fatte mentre si inviava (o salvate proprio ora): restano da inviare, con un altro giro.
        if (impronta(o.locale()) === inviata) o.segna(false); else ancora = true;
        return;
      }
      throw new Errore('Troppe modifiche insieme: riprovo tra poco');
    }

    async function adesso() {
      if (!o.chiave()) return;
      if (inCorso) { ancora = true; await inCorso; return; }
      inCorso = (async () => {
        o.avvisa();
        try {
          do { ancora = false; await giro(); } while (ancora && o.chiave());
          ultima = Date.now();
          problema = '';
        } catch (e) {
          problema = e instanceof Errore ? e.message : 'Sincronizzazione non riuscita';
          if (!(e instanceof Errore)) console.error(e);
        }
      })();
      try { await inCorso; } finally { inCorso = null; o.avvisa(); }
    }

    return {
      adesso,
      get inCorso() { return !!inCorso; },
      get problema() { return problema; },
      get ultima() { return ultima; },
      set ultima(v) { ultima = v; },
      // Dopo una modifica si aspetta un attimo: più tocchi di fila fanno un invio solo.
      modificato() {
        if (!o.chiave()) return;
        o.segna(true);
        clearTimeout(timer);
        timer = setTimeout(adesso, 1200);
        o.avvisa();
      },
      // Controlla la chiave prima di salvarla. Restituisce { token, dati }.
      async controlla(testo) {
        const token = String(testo || '').trim();
        if (!/^github_pat_\w+$/.test(token)) throw new Errore('Serve una chiave «fine-grained»: comincia con github_pat_');
        const r = await chiedi('', { token });
        if (r.status === 404) throw new Errore(`La chiave non vede il repository ${o.repo.split('/')[1]}`);
        if (!r.ok) throw new Errore(`Risposta inattesa di GitHub (${r.status})`);
        if ((await r.json()).private !== true) throw new Errore('Il repository dei dati è pubblico: deve essere privato');
        // Prova di scrittura che non cambia niente: un frammento che non entra in nessun file.
        const w = await chiedi('/git/blobs', { token, method: 'POST', body: JSON.stringify({ content: 'prova', encoding: 'utf-8' }) });
        if (!w.ok && w.status !== 409) throw new Errore('La chiave non ha il permesso di scrivere (Contents: Read and write)'); // 409: repository vuoto
        return { token, dati: (await leggi({ token })).dati };
      },
      azzera() { clearTimeout(timer); etag = null; problema = ''; ultima = 0; },
    };
  }

  return { TIPI, Errore, vuoto, valido, unisci, impronta, lista, applica, daZero, natoIl, istante, ordinaTodo, creaSincronia };
});
