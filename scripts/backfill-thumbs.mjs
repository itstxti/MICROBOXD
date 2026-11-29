// Genera las miniaturas (300 px) de las portadas que aún no la tienen. Se ejecuta UNA vez en la consola de la app.
//   1. Abre https://microboxd.vercel.app con tu sesión iniciada (la cuenta que subió las portadas).
//   2. F12 > Consola, pega este archivo entero y pulsa Enter.
//   3. La primera vez deja TEST = true (solo 5). Si sale "OK", pon TEST = false y vuelve a pegarlo.
// Se puede repetir sin problema: salta las que ya tienen miniatura. Parar: window.__stop = true
(async () => {
  const TEST = true;     // true: solo 5 portadas
  const CONC = 4;        // subidas a la vez
  const MAX_FAILS = 10;  // fallos seguidos antes de parar

  if (typeof sb === "undefined" || !sb || typeof U === "undefined" || !U || typeof catAll !== "function" || typeof thumbOf !== "function") { console.error("Ejecuta esto dentro de la app (con la sesión iniciada)."); return; }
  if (window.__thumbRunning) { console.warn("Ya hay una ejecución en marcha. Parar: window.__stop = true"); return; }
  window.__thumbRunning = true; window.__stop = false;

  const box = document.createElement("pre");
  Object.assign(box.style, { position: "fixed", top: "0", left: "0", zIndex: 2147483647, background: "#000", color: "#0f0", font: "12px monospace", padding: "8px", maxWidth: "70vw", maxHeight: "40vh", overflow: "auto", margin: 0, whiteSpace: "pre-wrap" });
  document.documentElement.appendChild(box);
  const log = (m) => { console.log(m); box.textContent += m + "\n"; box.scrollTop = box.scrollHeight; };
  const folder = U.id, bucket = sb.storage.from("covers");
  let ok = 0, fail = 0, streak = 0, stopReason = "";

  try {
    // miniaturas que ya existen
    const have = new Set();
    for (let off = 0; ; off += 1000) {
      const { data, error } = await bucket.list(folder + "/t", { limit: 1000, offset: off });
      if (error) throw error;
      data.forEach((f) => have.add(f.name));
      if (data.length < 1000) break;
    }
    const base = (p) => p.slice(p.lastIndexOf("/") + 1);
    const all = catAll().filter((i) => i.cp);
    const foreign = all.filter((i) => !i.cp.startsWith(folder + "/")).length;
    let todo = all.filter((i) => i.cp.startsWith(folder + "/") && !have.has(base(i.cp)));
    log(`${all.length} portadas · ${have.size} miniaturas ya hechas · ${todo.length} pendientes${foreign ? ` · ${foreign} son de otra cuenta (no se pueden generar desde esta sesión)` : ""}`);
    if (TEST) todo = todo.slice(0, 5);

    let next = 0;
    const worker = async () => {
      while (next < todo.length && !window.__stop && !stopReason) {
        const i = todo[next++];
        try {
          const r = await fetch(i.cover);
          if (!r.ok) throw new Error("HTTP " + r.status);
          const { error } = await bucket.upload(thumbOf(i.cp), await mkThumb(await r.blob()), { upsert: true, contentType: "image/jpeg", cacheControl: "31536000" });
          if (error) throw error;
          ok++; streak = 0;
          if (ok % 50 === 0) log(`... ${ok}/${todo.length}`);
        } catch (e) {
          fail++; log(`x ${i.title}: ${e.message || e}`);
          if (++streak >= MAX_FAILS) stopReason = `${MAX_FAILS} fallos seguidos`;
        }
      }
    };
    await Promise.all(Array.from({ length: CONC }, worker));
  } catch (e) {
    stopReason = "error: " + (e.message || e);
  }
  if (stopReason) log("PARO: " + stopReason);
  log(`${TEST ? "PRUEBA " : ""}LISTO. Creadas: ${ok}. Fallidas: ${fail}.${TEST ? " Si va bien, pon TEST = false." : fail ? " Vuelve a pegarlo para reintentar las fallidas." : ""}`);
  window.__thumbRunning = false;
})();
