// Importador de FlickReels (EN) para MICROBOXD (se ejecuta en la consola del navegador).
//   1. Abre https://www.flickreels.net/classify
//   2. F12 > Consola, pega este archivo entero y pulsa Enter.
//   3. La primera vez deja TEST = true y revisa el JSON. Si está bien, pon TEST = false.
// Parar: window.__stop = true          Volver a bajar lo de esta sesión: window.__redescargar()
// Olvidar lo ya recogido: localStorage.removeItem("flk_seen")
(async () => {
  const TEST = true;             // true: solo 3 series, no recuerda nada
  const START = 1, END = 119;    // rango de páginas (se recorta al total real)
  const LIST = "/classify";      // página 1 = /classify, página N = /classify/N
  const CHUNK = 10;              // cada cuántas páginas se descarga un archivo
  const PAUSE = 800;             // ms entre peticiones
  const MAX_FILE = 300;          // la app ignora lo que pase de 300 por archivo
  const MAX_FAILS = 3;           // páginas fallidas seguidas antes de parar
  const APP = "FlickReels";
  const COVER_PARAMS = "?x-oss-process=image/resize,w_600,image/format,webp";

  if (!/(^|\.)flickreels\.net$/.test(location.hostname)) { console.error("Ejecuta esto en https://www.flickreels.net" + LIST); return; }
  if (/^\/(es|ja|ko|tc|id|th|de|pt|fr)(\/|$)/.test(location.pathname)) { console.error("Estás en otro idioma. Abre https://www.flickreels.net" + LIST); return; }
  if (window.__flkRunning) { console.warn("Ya hay una importación en marcha. Para pararla: window.__stop = true"); return; }
  window.__flkRunning = true;
  window.__stop = false;

  const baseTitle = document.title;
  const log = (...a) => { const line = a.join(" "); console.log(line); document.title = "[" + line.slice(0, 40) + "] " + baseTitle; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms + Math.random() * 400));
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim().replace(/^["“”\s]+|["“”\s]+$/g, "").trim();
  const uniq = (a) => [...new Map(a.map((x) => [x.toLowerCase(), x])).values()];
  const abs = (u) => { try { return new URL(u, location.origin).href; } catch { return ""; } };
  const urlFor = (p) => (p === 1 ? LIST : `${LIST}/${p}`);

  // ── __NUXT_DATA__ usa el formato "devalue": un array plano donde los valores son índices ──
  const nuxt = (doc) => {
    const raw = JSON.parse(doc.getElementById("__NUXT_DATA__")?.textContent || "null");
    if (!Array.isArray(raw)) return null;
    const memo = new Map();
    const get = (i) => {
      if (typeof i !== "number" || i < 0) return undefined;
      if (memo.has(i)) return memo.get(i);
      const v = raw[i];
      let out;
      if (v === null || typeof v !== "object") out = v;
      else if (Array.isArray(v)) {
        if (typeof v[0] === "string") {
          if (/^(Shallow)?(Reactive|Ref)$/.test(v[0])) out = get(v[1]);
          else if (v[0] === "Set") { out = new Set(); memo.set(i, out); v.slice(1).forEach((x) => out.add(get(x))); }
          else out = v.slice(1).map(get);
        } else { out = []; memo.set(i, out); v.forEach((x) => out.push(get(x))); }
      } else { out = {}; memo.set(i, out); for (const k in v) out[k] = get(v[k]); }
      memo.set(i, out);
      return out;
    };
    return get(0);
  };

  const findList = (root) => {
    const stack = [root], seenObj = new Set();
    while (stack.length) {
      const o = stack.pop();
      if (!o || typeof o !== "object" || seenObj.has(o)) continue;
      seenObj.add(o);
      for (const [k, v] of Object.entries(o)) {
        if (/^playletList/.test(k) && v && Array.isArray(v.data)) return v;
        if (v && typeof v === "object") stack.push(v);
      }
    }
    return null;
  };

  class Blocked extends Error {}
  const getDoc = async (path) => {
    for (let i = 1; ; i++) {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await fetch(path, { signal: ctl.signal });
        if (r.status === 403 || r.status === 429) throw new Blocked("HTTP " + r.status);
        if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { final: r.status === 404 });
        return new DOMParser().parseFromString(await r.text(), "text/html");
      } catch (e) {
        if (e instanceof Blocked || e.final || i >= 3 || window.__stop) throw e;
        await sleep(2000 * i);
      } finally { clearTimeout(t); }
    }
  };

  const parsePage = (doc) => {
    const list = findList(nuxt(doc));
    if (!list) return null;
    const urls = new Map();
    for (const a of doc.querySelectorAll('a[href*="/playlist/"]')) {
      const m = (a.getAttribute("href") || "").match(/\/playlist\/[^/]+\/(\d+)(?:\/|$)/);
      if (m && !urls.has(m[1])) urls.set(m[1], abs(a.getAttribute("href")).split(/[?#]/)[0]);
    }
    const pi = list.page_info || {};
    const items = list.data
      .filter((r) => r && r.playlet_id && !r.is_playlet_trailer)
      .map((r) => {
        const id = String(r.playlet_id);
        return {
          source: "flickreels", source_id: id,
          url: urls.get(id) || `${location.origin}/playlist/x/${id}/episode-1`,
          title: clean(r.title).slice(0, 160), app: APP,
          episodes: Math.min(parseInt(r.upload_num, 10) || 0, 2000),
          tropes: uniq((r.tag_list || []).map((t) => clean(t && t.name)).filter(Boolean)).slice(0, 20),
          synopsis: clean(r.introduce).slice(0, 2000),
          cover: "", cover_url: r.cover ? String(r.cover) + COVER_PARAMS : "",
        };
      });
    return { items, total: pi.total || 0, size: pi.page_size || 12 };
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
  const seen = new Set(TEST ? [] : load("flk_seen"));
  const markSeen = (items) => { items.forEach((x) => seen.add(x.source_id)); store("flk_seen", [...seen]); };

  const all = (window.__all = []);
  const failed = (window.__failed = []);
  window.__redescargar = () => { for (let i = 0; i < all.length; i += MAX_FILE) download(all.slice(i, i + MAX_FILE), `flickreels-sesion-${i / MAX_FILE + 1}.json`); };

  let chunk = [], chunkFirst = START;
  const flush = (toPage) => {
    if (!chunk.length) { chunkFirst = toPage + 1; return; }
    const name = `flickreels-p${String(chunkFirst).padStart(3, "0")}-p${String(Math.max(toPage, chunkFirst)).padStart(3, "0")}.json`;
    download(chunk, name); markSeen(chunk); store("flk_pending", []);
    log(`>> Descargado ${name} (${chunk.length} series)`);
    chunk = []; chunkFirst = toPage + 1;
  };

  let end = END, done = START - 1, touched = START - 1, stopReason = "", pageErrStreak = 0;
  const failedPages = [], signatures = new Set();

  try {
    if (!TEST) {
      const pending = load("flk_pending");
      if (pending.length) { download(pending, `flickreels-recuperado-${Date.now()}.json`); markSeen(pending); store("flk_pending", []); log(`>> Recuperadas ${pending.length} series de una ejecución interrumpida`); }
    }
    log(`FlickReels EN ${TEST ? "(MODO PRUEBA)" : ""} · ${seen.size} series ya recogidas`);

    for (let p = START; p <= end && !window.__stop; p++) {
      let page;
      try {
        page = parsePage(await getDoc(urlFor(p)));
        pageErrStreak = 0;
      } catch (e) {
        if (e instanceof Blocked) { stopReason = `el servidor bloquea (${e.message}). Espera un rato antes de seguir`; break; }
        failedPages.push(p); log(`Página ${p}: error ${e.message}`);
        if (++pageErrStreak >= MAX_FAILS) { stopReason = `${MAX_FAILS} páginas fallidas seguidas`; break; }
        await sleep(3000); continue;
      }
      if (!page || !page.items.length) { stopReason = `0 series en la página ${p} (¿fin, captcha o cambio de HTML?)`; break; }

      const sig = page.items.map((x) => x.source_id).sort().join();
      if (signatures.has(sig)) { stopReason = `la página ${p} repite una anterior (la paginación no avanza)`; break; }
      signatures.add(sig);

      if (p === START) {
        const totalPages = Math.ceil(page.total / page.size);
        if (totalPages) { end = Math.min(END, totalPages); log(`El listado tiene ${page.total} series en ${totalPages} páginas`); }
      }

      let jobs = page.items.filter((x) => !seen.has(x.source_id) && !chunk.some((c) => c.source_id === x.source_id));
      if (TEST) jobs = jobs.slice(0, 3);
      touched = p;
      let ok = 0;
      for (const it of jobs) {
        const missing = [!it.title && "título", !it.episodes && "episodios", !it.cover_url && "portada"].filter(Boolean);
        if (missing.length) { failed.push({ page: p, id: it.source_id, title: it.title, error: "faltan: " + missing.join(", ") }); log(`  x ${it.title || it.source_id}: faltan ${missing.join(", ")}`); continue; }
        chunk.push(it); all.push(it); ok++;
      }
      if (!TEST) { store("flk_pending", chunk); if (chunk.length >= MAX_FILE) flush(p); }

      done = p;
      log(`Página ${p}/${end}: ${page.items.length} series, ${jobs.length} nuevas, ${ok} guardadas | total ${all.length}`);
      if (TEST) break;
      if (p - chunkFirst + 1 >= CHUNK) flush(p);
      await sleep(PAUSE);
    }
  } catch (e) {
    stopReason = "error inesperado: " + (e?.message || e); console.error(e);
  } finally {
    if (stopReason) log("PARO: " + stopReason);
    if (TEST) {
      if (all.length) { download(all, "flickreels-test.json"); console.table(all.map((x) => ({ titulo: x.title, episodios: x.episodes, tropes: x.tropes.join(", "), sinopsis: x.synopsis.slice(0, 60), portada: x.cover_url }))); }
      log(`PRUEBA terminada: ${all.length} correctas, ${failed.length} fallidas. Si flickreels-test.json está bien, pon TEST = false.`);
    } else {
      flush(touched);
      log(`LISTO. Recogidas: ${all.length}. Fallidas: ${failed.length}${failed.length ? " (ver window.__failed)" : ""}.`);
      if (failedPages.length) log("Páginas con error (repítelas): " + failedPages.join(", "));
      log(done >= end ? "Listado completo." : "Siguiente tanda: START = " + (done + 1));
    }
    window.__flkRunning = false;
  }
})();