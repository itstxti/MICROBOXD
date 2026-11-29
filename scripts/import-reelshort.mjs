// Importador de ReelShort para MICROBOXD (se ejecuta en la consola del navegador).
//   1. Abre https://www.reelshort.com/tags/story-beats  (el listado con TODAS las series: unas 5.600, 10 por página).
//   2. F12 > Consola, pega este archivo entero y pulsa Enter.
//   3. La primera vez deja TEST = true y revisa el JSON. Si está bien, pon TEST = false.
// Cada página trae título, sinopsis, episodios y portada en sus datos, así que no abre ninguna ficha.
// LOS TROPES (etiquetas "Story Beats") NO vienen en el listado general: hay que recorrer primero cada etiqueta. Son DOS PASADAS:
//   1) MODE = "tags"   (una vez, ~49 etiquetas, tarda un buen rato; se puede parar y seguir donde lo dejó)
//   2) MODE = "series" (como antes; cada serie sale con sus tropes). Si no hiciste la pasada 1, salen sin tropes.
// Parar: window.__stop = true          Volver a bajar lo de esta sesión: window.__redescargar()
// Olvidar lo ya recogido: localStorage.removeItem("rs_seen")
(async () => {
  const MODE = "tags";          // "tags": pasada 1 (recoge las etiquetas de cada serie) · "series": pasada 2 (genera los JSON)
  const TEST = true;            // true: tags -> solo 2 etiquetas x 2 páginas · series -> solo 3 series; no recuerda nada
  const START = 1, END = 60;    // rango de páginas (si END supera el total, se recorta solo). 567 páginas en total
  const CHUNK = 10;             // cada cuántas páginas se descarga un archivo (10 págs = 100 series)
  const PAUSE = 800;            // ms de pausa entre páginas
  const SKIP_DUBBED = true;     // true: omite las versiones "(Dubbed)"
  const MAX_FAILS = 3;          // páginas fallidas seguidas antes de parar
  const TAG_CATEGORIES = ["story-beats", "movie-identities"]; // qué tipos de etiqueta cuentan como tropes ("movie-actors" y "movie-actresses" también existen)
  const MAX_FILE = 300;         // la app ignora sin avisar lo que pase de 300 por archivo
  const APP = "ReelShort";
  // listado actual sin nº de página: /tags/story-beats  ->  /tags/story-beats/2
  const BASE = location.pathname.replace(/\/\d+\/?$/, "").replace(/\/$/, "");

  if (!/(^|\.)reelshort\.com$/.test(location.hostname) || !BASE.startsWith("/tags/")) { console.error("Ejecuta esto en https://www.reelshort.com/tags/story-beats"); return; }
  if (window.__rsRunning) { console.warn("Ya hay una importación en marcha. Para pararla: window.__stop = true"); return; }
  window.__rsRunning = true;
  window.__stop = false;

  // ── cuadro de progreso (cuelga de <html>, se re-monta si la web lo borra) ──
  document.getElementById("__box")?.remove();
  const box = document.createElement("pre");
  box.id = "__box";
  Object.assign(box.style, { position: "fixed", top: "0", left: "0", zIndex: 2147483647, background: "#000", color: "#0f0", font: "12px monospace", padding: "8px", maxWidth: "70vw", maxHeight: "40vh", overflow: "auto", margin: 0, whiteSpace: "pre-wrap" });
  const mount = () => { if (!box.isConnected) document.documentElement.appendChild(box); };
  mount();
  const mounter = setInterval(mount, 1000);
  const baseTitle = document.title;
  const log = (...a) => {
    const line = a.join(" ");
    console.log(line);
    box.textContent += line + "\n";
    box.scrollTop = box.scrollHeight;
    document.title = "[" + line.slice(0, 40) + "] " + baseTitle;
  };

  // ── utilidades ──
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms + Math.random() * 400));
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const abs = (u) => { try { return u ? new URL(u, location.origin).href : ""; } catch { return ""; } };
  const uniq = (a) => [...new Map(a.map((x) => [x.toLowerCase(), x])).values()];
  const isTag = (t) => t && t.length <= 40 && !/^(all|more|browse|\d+)$/i.test(t);

  // ── datos del listado: Next.js los trae en __NEXT_DATA__ (pageProps.tagBooks.books, 10 por página) ──
  const pageProps = (doc) => { try { return JSON.parse(doc.getElementById("__NEXT_DATA__").textContent).props.pageProps || null; } catch { return null; } };
  const slug = (t, id) => clean(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + id; // "Son in Law's Revenge" -> son-in-law-s-revenge-<id>
  let TAGMAP = {}; // book_id -> [etiquetas], lo rellena la pasada "tags"
  const parseList = (doc) => {
    const pp = pageProps(doc), tb = pp && pp.tagBooks;
    if (!tb || !Array.isArray(tb.books)) return { cards: [], pp };
    const links = new Map(); // book_id -> URL real de la ficha, tal como la pinta la página
    for (const a of doc.querySelectorAll('a[href*="/movie/"]')) {
      const m = (a.getAttribute("href") || "").match(/-([0-9a-f]{24})\/?$/);
      if (m && !links.has(m[1])) links.set(m[1], abs(a.getAttribute("href")).split(/[?#]/)[0]);
    }
    const tag = isTag(clean(tb.tag_name)) ? clean(tb.tag_name) : "";
    const cards = tb.books.filter((b) => b && b.book_id).map((b) => ({
      id: String(b.book_id),
      url: links.get(b.book_id) || `${location.origin}/movie/${slug(b.book_title, b.book_id)}`,
      title: clean(b.book_title),
      eps: +b.chapter_count || 0,
      syn: clean(String(b.special_desc || "").replace(/<[^>]+>/g, " ")),
      tags: uniq([...(tag ? [tag] : []), ...(TAGMAP[b.book_id] || [])]),
      poster: String(b.book_pic || "").split("#")[0],
    }));
    return { cards, pp };
  };
  const pageUrl = (p) => location.origin + BASE + (p > 1 ? "/" + p : "");

  // ── red: 403/429 detiene todo; el resto se reintenta con espera creciente ──
  class Blocked extends Error {}
  const getDoc = async (url) => {
    for (let i = 1; ; i++) {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await fetch(url, { signal: ctl.signal });
        if (r.status === 403 || r.status === 429) throw new Blocked("HTTP " + r.status);
        if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { final: r.status === 404 });
        return new DOMParser().parseFromString(await r.text(), "text/html");
      } catch (e) {
        if (e instanceof Blocked || e.final || i >= 3 || halted()) throw e;
        await sleep(2000 * i);
      } finally { clearTimeout(t); }
    }
  };

  // ── memoria entre tandas + punto de control por si se cierra la pestaña ──
  const load = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
  let storageWarned = false;
  const store = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch { if (!storageWarned) { storageWarned = true; log("AVISO: no puedo guardar en localStorage; si repites, saldrán series repetidas."); } }
  };
  const download = (items, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(items, null, 1)], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };

  const seen = new Set(TEST ? [] : load("rs_seen"));
  const markSeen = (items) => { items.forEach((x) => seen.add(x.source_id)); store("rs_seen", [...seen]); };

  const all = (window.__all = []);
  const failed = (window.__failed = []);
  window.__redescargar = () => { for (let i = 0; i < all.length; i += MAX_FILE) download(all.slice(i, i + MAX_FILE), `reelshort-sesion-${i / MAX_FILE + 1}.json`); };

  let chunk = [], chunkFirst = START, part = 0;
  const flush = (toPage) => {
    if (!chunk.length) { chunkFirst = toPage + 1; return; }
    const name = `reelshort-p${String(chunkFirst).padStart(3, "0")}-p${String(Math.max(toPage, chunkFirst)).padStart(3, "0")}-${String(++part).padStart(2, "0")}.json`; // con nº de parte: una sola página puede dar varios archivos de 300
    download(chunk, name);
    markSeen(chunk);
    store("rs_pending", []);
    log(`>> Descargado ${name} (${chunk.length} series)`);
    chunk = [];
    chunkFirst = toPage + 1;
  };

  let end = END, done = START - 1, touched = START - 1, total = 0, stopReason = "", failStreak = 0, pageErrStreak = 0;
  const failedPages = [], signatures = new Set();
  const halted = () => !!(window.__stop || stopReason);


  // Un registro COMPLETO (título y episodios) o se descarta. La sinopsis vacía se admite: la app la acepta.
  const build = (c) => {
    const missing = [!c.title && "título", !c.eps && "episodios"].filter(Boolean);
    if (missing.length) throw new Error("faltan: " + missing.join(", "));
    return { source: "reelshort", source_id: c.id, url: c.url, title: c.title.slice(0, 160), app: APP, episodes: Math.min(c.eps, 2000), tropes: c.tags.slice(0, 20), synopsis: c.syn.slice(0, 2000), cover: "", cover_url: c.poster };
  };

  // ── pasada 1: etiquetas. Cada etiqueta es un listado /tags/<categoría>/<etiqueta>-movies-<id>; el mapa id->etiquetas se guarda en localStorage ──
  // Las fichas muestran dos tipos de etiqueta (p. ej. "Pregnancy" = story beat y "Beastfolk" = identidad); se recogen ambos.
  const tagsPhase = async () => {
    const cats = [];
    for (const c of TAG_CATEGORIES) {
      try {
        const doc = location.pathname.replace(/\/\d+\/?$/, "") === "/tags/" + c ? document : await getDoc(location.origin + "/tags/" + c);
        const pp = pageProps(doc), id = String((pp && pp.category_id) || "");
        const list = (pp && pp.tags && (pp.tags[id] || Object.values(pp.tags).find((l) => l && l.length))) || [];
        const hrefs = new Map();
        for (const a of doc.querySelectorAll(`a[href*="/tags/${c}/"]`)) {
          const m = (a.getAttribute("href") || "").match(new RegExp(`/tags/${c}/([^/?#]+-movies-([0-9a-f]{24}))/?$`));
          if (m) hrefs.set(m[2], m[1]);
        }
        if (list.length) cats.push({ c, list, hrefs });
        else log(`AVISO: no encuentro etiquetas en /tags/${c}`);
        if (doc !== document) await sleep(PAUSE);
      } catch (e) {
        if (e instanceof Blocked) { stopReason = `el servidor bloquea (${e.message}). Espera un rato antes de seguir`; return; }
        log(`AVISO: no puedo leer /tags/${c}: ${e.message}`);
      }
    }
    if (!cats.length) { stopReason = "no encuentro la lista de etiquetas (abre https://www.reelshort.com/tags/story-beats)"; return; }
    let map = {}, cur = { ci: 0, ti: 0, p: 1 };
    if (!TEST) { try { map = JSON.parse(localStorage.getItem("rs_tagmap") || "{}"); cur = Object.assign(cur, JSON.parse(localStorage.getItem("rs_tagcur") || "null") || {}); } catch {} }
    const persist = () => { if (TEST) return; try { localStorage.setItem("rs_tagmap", JSON.stringify(map)); localStorage.setItem("rs_tagcur", JSON.stringify(cur)); } catch { log("AVISO: no puedo guardar en localStorage; si paras, se pierde el progreso."); } };
    log(`Etiquetas: ${cats.map((x) => `${x.list.length} de ${x.c}`).join(", ")} · series ya etiquetadas: ${Object.keys(map).length}${cur.ci || cur.ti || cur.p > 1 ? ` · sigo en ${cats[cur.ci] ? cats[cur.ci].c : "?"}, etiqueta ${cur.ti + 1}, página ${cur.p}` : ""}`);
    let pages = 0;
    for (; cur.ci < cats.length && !halted(); cur.ci++, cur.ti = 0, cur.p = 1) {
      const { c, list, hrefs } = cats[cur.ci];
      const todo = TEST ? list.slice(0, 2) : list;
      for (; cur.ti < todo.length && !halted(); cur.ti++, cur.p = 1) {
        const t = todo[cur.ti];
        const path = `/tags/${c}/` + (hrefs.get(t.id) || `${slug(t.text, "movies").replace(/-movies$/, "")}-movies-${t.id}`.replace(/^-/, ""));
        let last = Infinity;
        for (; cur.p <= last && !halted(); cur.p++) {
          if (TEST && cur.p > 2) break;
          let doc;
          try { doc = await getDoc(location.origin + path + (cur.p > 1 ? "/" + cur.p : "")); }
          catch (e) {
            if (e instanceof Blocked) { stopReason = `el servidor bloquea (${e.message}). Espera un rato; al volver a pasar el script sigue donde se quedó`; break; }
            log(`«${t.text}» pág ${cur.p}: error ${e.message}`);
            if (++pageErrStreak >= MAX_FAILS) { stopReason = `${MAX_FAILS} páginas fallidas seguidas (al volver a pasar el script sigue donde se quedó)`; break; }
            cur.p--; await sleep(3000); continue; // reintenta la misma página
          }
          pageErrStreak = 0;
          const pp = pageProps(doc), books = pp && pp.tagBooks && pp.tagBooks.books;
          if (!Array.isArray(books)) { stopReason = `la página ${cur.p} de «${t.text}» no trae datos (¿captcha o cambio de HTML?): ${clean(doc.title)}`; break; }
          last = +pp.totalPage || +(pp.tagBooks.total_items ? Math.ceil(pp.tagBooks.total_items / (pp.tagBooks.page_size || 10)) : 1) || 1;
          for (const b of books) { const id = b.book_id; if (id) map[id] = [...new Set([...(map[id] || []), t.text])]; }
          pages++;
          if (pages % 5 === 0) persist();
          if (cur.p === 1) log(`${c} «${t.text}» (${cur.ti + 1}/${list.length}): ${last} páginas · ${Object.keys(map).length} series etiquetadas`);
          else if (cur.p % 20 === 0) log(`   «${t.text}» pág ${cur.p}/${last} · ${Object.keys(map).length} series etiquetadas`);
          await sleep(PAUSE);
        }
        if (halted()) break;
      }
      if (halted()) break;
    }
    const complete = !halted() && !TEST;
    if (complete) cur = { ci: cats.length, ti: 0, p: 1 };
    if (!TEST) persist();
    log(`${TEST ? "PRUEBA " : ""}Etiquetas guardadas para ${Object.keys(map).length} series${halted() ? " (INCOMPLETO: vuelve a pasar el script para continuar)" : complete ? ". Pasada 1 completa: pon MODE = \"series\"" : ""}.`);
    if (TEST) console.log(Object.entries(map).slice(0, 5));
  };

  try {
    if (MODE === "tags") { await tagsPhase(); } else {
    if (!TEST) try { TAGMAP = JSON.parse(localStorage.getItem("rs_tagmap") || "{}") || {}; } catch {}
    log(`Etiquetas conocidas: ${Object.keys(TAGMAP).length} series${Object.keys(TAGMAP).length ? "" : " (sin pasada 1 los tropes saldrán vacíos)"}`);
    if (!TEST) {
      const pending = load("rs_pending");
      if (pending.length) {
        download(pending, `reelshort-recuperado-${Date.now()}.json`);
        markSeen(pending);
        store("rs_pending", []);
        log(`>> Recuperadas ${pending.length} series de una ejecución interrumpida`);
      }
    }
    log(`ReelShort ${TEST ? "(MODO PRUEBA)" : ""} · ${seen.size} series ya recogidas · listado ${BASE}`);

    for (let p = START; p <= end && !halted(); p++) {
      let doc, parsed;
      try {
        doc = p === 1 ? await getDoc(location.origin + BASE) : await getDoc(pageUrl(p));
        parsed = parseList(doc);
        pageErrStreak = 0;
      } catch (e) {
        if (e instanceof Blocked) { stopReason = `el servidor bloquea (${e.message}). Espera un rato antes de seguir`; break; }
        failedPages.push(p);
        log(`Página ${p}: error ${e.message}`);
        if (++pageErrStreak >= MAX_FAILS) { stopReason = `${MAX_FAILS} páginas fallidas seguidas`; break; }
        await sleep(3000);
        continue;
      }

      const { cards, pp } = parsed;
      if (p === START && pp && +pp.totalPage) {
        total = +pp.totalPage;
        end = Math.min(END, total);
        log(`El listado tiene ${total} páginas (${pp.total || "?"} series)`);
      }
      if (!cards.length) {
        stopReason = `0 series en la página ${p} (¿fin, captcha o cambio de HTML?) · título: "${clean(doc.title)}"`;
        break;
      }
      const sig = cards.map((c) => c.id).sort().join();
      if (signatures.has(sig)) { stopReason = `la página ${p} repite una anterior (la paginación no avanza)`; break; }
      signatures.add(sig);

      let jobs = cards.filter((c) => !seen.has(c.id) && !chunk.some((x) => x.source_id === c.id) && !(SKIP_DUBBED && /[(（]\s*dubbed\s*[)）]/i.test(c.title)));
      if (TEST) jobs = jobs.slice(0, 3);

      touched = p;
      let ok = 0;
      for (const c of jobs) {
        try {
          const item = build(c);
          chunk.push(item); all.push(item); ok++;
        } catch (e) {
          failed.push({ page: p, id: c.id, title: c.title, url: c.url, error: e.message });
          log(`  x ${c.title || c.id}: ${e.message}`);
        }
      }
      if (!TEST) { store("rs_pending", chunk); if (chunk.length >= MAX_FILE) flush(p); }
      done = p;
      log(`Página ${p}/${end}: ${cards.length} series, ${jobs.length} nuevas, ${ok} guardadas | total ${all.length}`);
      if (TEST) break;
      if (p - chunkFirst + 1 >= CHUNK) flush(p);
      await sleep(PAUSE);
    }
    }
  } catch (e) {
    stopReason = "error inesperado: " + (e?.message || e);
    console.error(e);
  } finally {
    if (stopReason) log("PARO: " + stopReason);
    if (MODE === "tags") {
      // la pasada de etiquetas no genera archivos
    } else if (TEST) {
      if (all.length) { download(all, "reelshort-test.json"); console.table(all.map((x) => ({ titulo: x.title, episodios: x.episodes, tropes: x.tropes.join(", "), sinopsis: x.synopsis.slice(0, 60), portada: x.cover_url }))); }
      log(`PRUEBA terminada: ${all.length} correctas, ${failed.length} fallidas. Si reelshort-test.json está bien, pon TEST = false.`);
    } else {
      flush(touched);
      log(`LISTO. Recogidas: ${all.length}. Fallidas: ${failed.length}${failed.length ? " (ver window.__failed)" : ""}.`);
      if (failedPages.length) log("Páginas con error (repítelas): " + failedPages.join(", "));
      const retry = [...new Set(failed.map((f) => f.page))].sort((a, b) => a - b);
      if (retry.length) log("Para reintentar las fallidas, vuelve a pasar las páginas: " + retry.join(", "));
      log(total && done >= total ? "Listado completo." : "Siguiente tanda: START = " + (done + 1));
    }
    clearInterval(mounter);
    window.__rsRunning = false;
  }
})();