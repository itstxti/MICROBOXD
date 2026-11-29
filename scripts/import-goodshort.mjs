// Importador de GoodShort para MICROBOXD (se ejecuta en la consola del navegador).
//   1. Abre https://www.goodshort.com/dramas/playlets
//      (ACTIVA el modo móvil: F12 > Ctrl+Shift+M y recarga. El HTML que me pasaste es el móvil)
//   2. F12 > Consola, pega este archivo entero y pulsa Enter.
//   3. La primera vez deja TEST = true y revisa el JSON. Si está bien, pon TEST = false.
// Parar: window.__stop = true          Volver a bajar lo de esta sesión: window.__redescargar()
// Olvidar lo ya recogido: localStorage.removeItem("gsh_seen")
// Si una ficha falla: copy(window.__lastDetailHtml) y pégamelo.
(async () => {
  const TEST = false;            // true: solo 3 series, no recuerda nada
  const START = 1, END = 535;   // rango de páginas (se para solo al llegar al final)
  const LIST = "/dramas/playlets";   // página 1 = LIST, página N = LIST?page=N
  const CHUNK = 10;             // cada cuántas páginas se descarga un archivo
  const CONC = 2;               // fichas a la vez (no subas esto)
  const PAUSE = 800;            // ms entre peticiones
  const MAX_FILE = 300;         // la app ignora lo que pase de 300 por archivo
  const MAX_FAILS = 6;          // fichas fallidas seguidas antes de parar
  const SKIP_DUBBED = true;     // true: omite "[Doblado]..." / "(Dubbed)"
  const INCLUDE_GENRE = false;  // true: añade el género (Romance...) como primera etiqueta
  const REQUIRE_SYN = true;     // false: importa también series sin sinopsis
  const COVER_SIZE = "";        // "" = deja ?w=190&h=266. Prueba "w=380&h=532" para más resolución
  const APP = "GoodShort";

  if (!/(^|\.)goodshort\.com$/.test(location.hostname)) { console.error("Ejecuta esto en https://www.goodshort.com" + LIST); return; }
  if (window.__gshRunning) { console.warn("Ya hay una importación en marcha. Para pararla: window.__stop = true"); return; }
  window.__gshRunning = true;
  window.__stop = false;

  const baseTitle = document.title;
  const log = (...a) => { const line = a.join(" "); console.log(line); document.title = "[" + line.slice(0, 40) + "] " + baseTitle; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms + Math.random() * 400));
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const abs = (u) => { try { return u ? new URL(u, location.origin).href : ""; } catch { return ""; } };
  const uniq = (a) => [...new Map(a.map((x) => [x.toLowerCase(), x])).values()];
  const dramaId = (href) => (String(href || "").split(/[?#]/)[0].match(/\/drama\/[^/]*?-(\d{8,})\/?$/) || [])[1] || "";
  const isPlaceholder = (u) => !u || u.startsWith("data:") || /default-book-cover/.test(u);
  const withSize = (u) => (COVER_SIZE && u ? u.replace(/\?.*$/, "") + "?" + COVER_SIZE : u);
  const imgSrc = (img) => {
    if (!img) return "";
    const raw = [img.getAttribute("data-src"), img.getAttribute("data-lazy-src"), img.getAttribute("src"), img.getAttribute("srcset")?.trim().split(/\s+/)[0]].find((v) => !isPlaceholder(v));
    return withSize(abs(raw));
  };
  const DUBBED = /^\s*[\[(（【]\s*(doblad[oa]s?|dubbed|dub)\b|[(（\[]\s*(dubbed|doblad[oa])\s*[)）\]]\s*$/i;

  // ── listado: la lista principal (.browse-con); las recomendadas quedan fuera ──
  const parseList = (doc) => {
    const scope = doc.querySelector(".browse-con .content, .browse-content .books") || doc.body;
    const byId = new Map();
    for (const a of scope.querySelectorAll('a[href*="/drama/"]')) {
      const id = dramaId(a.getAttribute("href"));
      if (id) byId.set(id, [...(byId.get(id) || []), a]);
    }
    const cards = [];
    for (const [id, links] of byId) {
      let card = links[0].closest(".row-item, .book");
      if (!card) { card = links[0]; while (card.parentElement && card.parentElement !== scope && !card.querySelector("img")) card = card.parentElement; }
      const img = card.querySelector("img");
      const title = clean(card.querySelector("h2, h3, .book-name")?.textContent) || clean(img?.getAttribute("alt")).replace(/-obras$/i, "");
      const tags = uniq([...card.querySelectorAll('a[href*="/tag/"]')].map((a) => clean(a.textContent)).filter(Boolean));
      cards.push({ id, url: abs(links[0].getAttribute("href")).split(/[?#]/)[0], title, tags, cover: imgSrc(img) });
    }
    const nx = doc.querySelector('a[rel="next"], link[rel="next"]');
    return { cards, hasNext: !!nx && !nx.querySelector(".prev-next-disable"), scoped: scope !== doc.body };
  };

  // ── ficha /drama/slug-id (móvil: .desc-wrap, .catalog-count, .tag-list · PC: .intro-des, .intro-top) ──
  const EPS_RE = /(\d{1,4})\s*(?:episodios?|episodes?|eps?\b\.?|cap[ií]tulos?|chapters?)/i;
  const textOf = (el, drop) => { if (!el) return ""; const c = el.cloneNode(true); if (drop) c.querySelectorAll(drop).forEach((n) => n.remove()); return clean(c.textContent); };

  const epsFrom = (doc) => {
    // 1) diseño móvil
    for (const el of doc.querySelectorAll(".catalog-count:not(.language), a[href*='/episodes/']")) {
      const m = clean(el.textContent).match(EPS_RE); if (m) return +m[1];
    }
    // 2) JSON-LD
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const st = [JSON.parse(s.textContent)];
        while (st.length) { const o = st.pop(); if (!o || typeof o !== "object") continue; if (o.numberOfEpisodes) return parseInt(o.numberOfEpisodes, 10) || 0; st.push(...Object.values(o)); }
      } catch {}
    }
    // 3) estado embebido en scripts
    for (const s of doc.querySelectorAll("script:not([src])")) {
      const m = (s.textContent || "").match(/"(?:chapterCount|totalChapterNum|totalEpisode|episodeCount|chapterNum|totalChapter|numberOfEpisodes)"\s*:\s*"?(\d{1,4})/);
      if (m) return +m[1];
    }
    // 4) meta description / título
    for (const sel of ['meta[property="og:description"]', 'meta[name="description"]', "title"]) {
      const el = doc.querySelector(sel); const m = clean(el?.content || el?.textContent).match(EPS_RE); if (m) return +m[1];
    }
    // 5) cualquier texto corto tras el <h1>
    const h1 = doc.querySelector("h1");
    for (const el of doc.querySelectorAll("span, div, p, li, h2, h3, a")) {
      const t = clean(el.textContent);
      if (t.length > 40 || (h1 && !(h1.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))) continue;
      const m = t.match(EPS_RE); if (m) return +m[1];
    }
    return 0;
  };

  const parseDetail = (doc) => {
    const h1 = doc.querySelector("h1");
    let syn = textOf(doc.querySelector(".desc-wrap .type-desc, .intro-des"), ".intro-des-more, .type-btn"), synSrc = "dom";
    if (syn.length < 20) {
      const meta = clean(doc.querySelector('meta[property="og:description"]')?.content || doc.querySelector('meta[name="description"]')?.content);
      syn = meta.length >= 30 ? meta : ""; synSrc = syn ? "meta" : "-";
    }
    return {
      title: clean(h1?.textContent), syn, synSrc, eps: epsFrom(doc),
      genre: clean(doc.querySelector("h3.type, .book .info .browse")?.textContent),
      tags: uniq([...doc.querySelectorAll(".tag-list .tag, .intro-top h3 a")].map((e) => clean(e.textContent)).filter(Boolean)),
      cover: imgSrc(doc.querySelector(".book-info .cover img, .book .cover img")),
    };
  };

  // Diagnóstico cuando falta algo: qué diseño llegó y qué texto hay cerca de "episodio"
  const diag = (doc) => {
    const layout = doc.querySelector(".m-layout") ? "móvil" : doc.querySelector(".pc-wrap, .bookInfo-content") ? "PC" : "?";
    const ctx = [...clean(doc.body?.textContent).matchAll(/.{0,25}(?:episod|episode|cap[ií]tulo)s?.{0,25}/gi)].slice(0, 3).map((m) => m[0]);
    return `layout=${layout} ctx=${JSON.stringify(ctx)}`;
  };

  // ── red: 403/429 detiene todo; el resto se reintenta con espera creciente ──
  class Blocked extends Error {}
  const getText = async (url) => {
    for (let i = 1; ; i++) {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await fetch(url, { signal: ctl.signal });
        if (r.status === 403 || r.status === 429) throw new Blocked("HTTP " + r.status);
        if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { final: r.status === 404 });
        return await r.text();
      } catch (e) {
        if (e instanceof Blocked || e.final || i >= 3 || halted()) throw e;
        await sleep(2000 * i);
      } finally { clearTimeout(t); }
    }
  };
  const toDoc = (html) => new DOMParser().parseFromString(html, "text/html");

  const build = async (c) => {
    const html = await getText(c.url);
    window.__lastDetailHtml = html;
    const doc = toDoc(html);
    const d = parseDetail(doc);
    const title = c.title || d.title;
    const missing = [!title && "título", !d.eps && "episodios", REQUIRE_SYN && !d.syn && "sinopsis"].filter(Boolean);
    if (missing.length) throw new Error(`faltan: ${missing.join(", ")} [${diag(doc)}]`);
    const tags = uniq([...(INCLUDE_GENRE && d.genre ? [d.genre] : []), ...c.tags, ...d.tags]);
    return {
      src: `syn:${d.synSrc}`,
      item: { source: "goodshort", source_id: c.id, url: c.url, title: title.slice(0, 160), app: APP, episodes: Math.min(d.eps, 2000), tropes: tags.slice(0, 20), synopsis: d.syn.slice(0, 2000), cover: "", cover_url: c.cover || d.cover },
    };
  };

  // ── memoria entre tandas + punto de control ──
  const load = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { log("AVISO: no puedo guardar en localStorage."); } };
  const download = (items, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(items, null, 1)], { type: "application/json" }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  const seen = new Set(TEST ? [] : load("gsh_seen"));
  const markSeen = (items) => { items.forEach((x) => seen.add(x.source_id)); store("gsh_seen", [...seen]); };
  const all = (window.__all = []), failed = (window.__failed = []), srcs = [];
  window.__redescargar = () => { for (let i = 0; i < all.length; i += MAX_FILE) download(all.slice(i, i + MAX_FILE), `goodshort-sesion-${i / MAX_FILE + 1}.json`); };

  let chunk = [], chunkFirst = START;
  const flush = (toPage) => {
    if (!chunk.length) { chunkFirst = toPage + 1; return; }
    const name = `goodshort-p${String(chunkFirst).padStart(3, "0")}-p${String(Math.max(toPage, chunkFirst)).padStart(3, "0")}.json`;
    download(chunk, name); markSeen(chunk); store("gsh_pending", []);
    log(`>> Descargado ${name} (${chunk.length} series)`);
    chunk = []; chunkFirst = toPage + 1;
  };

  let done = START - 1, touched = START - 1, stopReason = "", failStreak = 0, pageErrStreak = 0;
  const failedPages = [], signatures = new Set();
  const halted = () => !!(window.__stop || stopReason);

  try {
    if (!TEST) {
      const pending = load("gsh_pending");
      if (pending.length) { download(pending, `goodshort-recuperado-${Date.now()}.json`); markSeen(pending); store("gsh_pending", []); log(`>> Recuperadas ${pending.length} series de una ejecución interrumpida`); }
    }
    log(`GoodShort ${TEST ? "(MODO PRUEBA)" : ""} · ${seen.size} series ya recogidas`);

    for (let p = START; p <= END && !halted(); p++) {
      let page;
      try {
        page = parseList(toDoc(await getText(p === 1 ? LIST : `${LIST}?page=${p}`)));
        pageErrStreak = 0;
      } catch (e) {
        if (e instanceof Blocked) { stopReason = `el servidor bloquea (${e.message}). Espera un rato antes de seguir`; break; }
        failedPages.push(p); log(`Página ${p}: error ${e.message}`);
        if (++pageErrStreak >= 3) { stopReason = "3 páginas fallidas seguidas"; break; }
        await sleep(3000); continue;
      }
      if (!page.cards.length) { stopReason = `0 series en la página ${p} (¿fin, captcha o cambio de HTML?)`; break; }
      if (!page.scoped && p === START) log("AVISO: no encuentro la lista principal; puede mezclar series recomendadas.");
      const sig = page.cards.map((c) => c.id).sort().join();
      if (signatures.has(sig)) { stopReason = `la página ${p} repite una anterior (la paginación no avanza)`; break; }
      signatures.add(sig);

      let jobs = page.cards.filter((c) => !seen.has(c.id) && !chunk.some((x) => x.source_id === c.id) && !(SKIP_DUBBED && DUBBED.test(c.title)));
      if (TEST) jobs = jobs.slice(0, 3);
      touched = p;
      let next = 0, ok = 0;
      const worker = async () => {
        while (next < jobs.length && !halted()) {
          const c = jobs[next++];
          try {
            const r = await build(c);
            failStreak = 0; ok++;
            chunk.push(r.item); all.push(r.item); srcs.push(r.src);
            if (!r.item.cover_url) log(`  ! ${c.title}: sin portada`);
            if (!TEST) { store("gsh_pending", chunk); if (chunk.length >= MAX_FILE) flush(p); }
          } catch (e) {
            if (e instanceof Blocked) { stopReason = `el servidor bloquea (${e.message}). Espera un rato antes de seguir`; return; }
            failed.push({ page: p, id: c.id, title: c.title, url: c.url, error: e.message });
            log(`  x ${c.title || c.id}: ${e.message}`);
            if (++failStreak >= MAX_FAILS) { stopReason = `${MAX_FAILS} fichas fallidas seguidas (¿cambio de HTML?). Prueba: copy(window.__lastDetailHtml)`; return; }
          }
          await sleep(PAUSE);
        }
      };
      await Promise.all(Array.from({ length: CONC }, worker));
      if (halted()) break;

      done = p;
      log(`Página ${p}: ${page.cards.length} tarjetas, ${jobs.length} nuevas, ${ok} guardadas | total ${all.length}`);
      if (TEST) break;
      if (p - chunkFirst + 1 >= CHUNK) flush(p);
      if (!page.hasNext && page.cards.length < 12) { log("Última página."); break; }
      await sleep(PAUSE);
    }
  } catch (e) {
    stopReason = "error inesperado: " + (e?.message || e); console.error(e);
  } finally {
    if (stopReason) log("PARO: " + stopReason);
    if (TEST) {
      if (all.length) { download(all, "goodshort-test.json"); console.table(all.map((x, i) => ({ titulo: x.title, episodios: x.episodes, tropes: x.tropes.join(", "), sinopsis: x.synopsis.slice(0, 60), fuente: srcs[i], portada: x.cover_url }))); }
      log(`PRUEBA terminada: ${all.length} correctas, ${failed.length} fallidas. Si goodshort-test.json está bien, pon TEST = false.`);
    } else {
      flush(touched);
      log(`LISTO. Recogidas: ${all.length}. Fallidas: ${failed.length}${failed.length ? " (ver window.__failed)" : ""}.`);
      if (failedPages.length) log("Páginas con error (repítelas): " + failedPages.join(", "));
      log("Siguiente tanda: START = " + (done + 1));
    }
    window.__gshRunning = false;
  }
})();