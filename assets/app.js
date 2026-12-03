(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const COLOR = { W: "#0A6EB4", M: "#C88A00" };
  const KHNUM = "០១២៣៤៥៦៧៨៩";

  const S = { year: -1, impl: "all", prov: "", dist: "", q: "", lang: "en", base: "streets", sortK: "province", sortDir: 1, shown: 50 };
  let D, SCHOOLS = [], YEARS = [], PROVS = null, provKh = {}, SRC = "saved";
  let baseLoad, map, layerSchools, layerProv, baseLayers, markers = new Map(), playTimer = null, lastFitKey = "";

  // ---------- i18n ----------
  const t = (k_, ...a) => {
    let s = (I18N[S.lang] && I18N[S.lang][k_]) || I18N.en[k_] || k_;
    a.forEach(v => { s = s.replace("%s", v); });
    if (YEARS.length && s.includes("{")) {
      // Khmer digits in Khmer text, except the page title, which keeps 1999-2028 as written
      const k = v => S.lang === "km" && k_ !== "title" ? v.replace(/[0-9]/g, d => KHNUM[d]) : v;
      s = s.replace(/\{from\}/g, k(YEARS[0].slice(0, 4))).replace(/\{to\}/g, k(YEARS[YEARS.length - 1].slice(5)))
        .replace(/\{firstSY\}/g, k(YEARS[0])).replace(/\{lastSY\}/g, k(YEARS[YEARS.length - 1]));
    }
    return s;
  };
  const num = n => {
    const s = Number(n).toLocaleString("en-US");
    return S.lang === "km" ? s.replace(/[0-9]/g, d => KHNUM[d]) : s;
  };
  const provName = p => (S.lang === "km" && provKh[p]) ? provKh[p] : p;
  const implName = c => c === "W" ? "WFP" : c === "M" ? t("moeys") : t("notIn");
  function applyI18n() {
    document.documentElement.lang = S.lang === "km" ? "km" : "en";
    $$("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.title = t("title");
    $$("[data-i18n-ph]").forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    $$(".lang button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === S.lang)));
    $("#tl-play").textContent = playTimer ? t("pause") : t("play");
  }

  // ---------- state <-> URL ----------
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.has("y")) { const y = h.get("y"); S.year = y === "all" ? -1 : Math.max(-1, YEARS.indexOf(y)); }
    else S.year = YEARS.length - 1;
    if (["W", "M"].includes(h.get("impl"))) S.impl = h.get("impl");
    if (h.get("prov")) S.prov = h.get("prov");
    if (h.get("dist")) S.dist = h.get("dist");
    if (h.get("q")) S.q = h.get("q");
    if (h.get("lang") === "km") S.lang = "km";
    if (["sat", "streets", "map"].includes(h.get("base"))) S.base = h.get("base");
  }
  function writeHash() {
    const h = new URLSearchParams();
    h.set("y", S.year < 0 ? "all" : YEARS[S.year]);
    if (S.impl !== "all") h.set("impl", S.impl);
    if (S.prov) h.set("prov", S.prov);
    if (S.dist) h.set("dist", S.dist);
    if (S.q) h.set("q", S.q);
    if (S.lang !== "en") h.set("lang", S.lang);
    if (S.base !== "streets") h.set("base", S.base);
    history.replaceState(null, "", "#" + h.toString());
  }

  // ---------- filtering ----------
  // status of a school for the current year selection: "W", "M" or "" (not in programme)
  function statusOf(s) {
    if (S.year >= 0) { const c = s.history[S.year]; return c === "." ? "" : c; }
    return s.last;
  }
  function passes(s, skip) {
    if (!skip.includes("year")) {
      if (S.year >= 0) {
        const c = s.history[S.year];
        if (c === ".") return false;
        if (S.impl !== "all" && c !== S.impl) return false;
      } else if (S.impl !== "all" && !s.history.includes(S.impl)) return false;
    }
    if (!skip.includes("prov") && S.prov && s.province !== S.prov) return false;
    if (!skip.includes("dist") && S.dist && s.district !== S.dist) return false;
    if (S.q) {
      const q = S.q.toLowerCase();
      if (!(s.name_en.toLowerCase().includes(q) || (s.name_kh || "").includes(S.q) || s.emis.includes(q))) return false;
    }
    return true;
  }
  const current = () => SCHOOLS.filter(s => passes(s, []));

  // ---------- timeline ----------
  function buildTimeline() {
    const wrap = $("#tl-bars");
    wrap.innerHTML = "";
    YEARS.forEach((y, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "yr"; b.setAttribute("role", "option"); b.dataset.i = i;
      b.innerHTML = `<span class="n"></span><span class="stack"><span class="w"></span><span class="m"></span></span><span class="y">${y.slice(0, 4)}-${y.slice(7, 9)}</span>`;
      b.addEventListener("click", () => { stopPlay(); setYear(i); });
      wrap.appendChild(b);
    });
    wrap.addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault(); stopPlay();
      const base = S.year < 0 ? YEARS.length - 1 : S.year;
      setYear(Math.min(YEARS.length - 1, Math.max(0, base + (["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1))));
      wrap.children[S.year].focus();
    });
  }
  function renderTimeline() {
    // counts per year under every filter except the year itself
    const base = SCHOOLS.filter(s => passes(s, ["year"]));
    const counts = YEARS.map((_, i) => {
      let w = 0, m = 0;
      for (const s of base) { const c = s.history[i]; if (c === "W" && S.impl !== "M") w++; else if (c === "M" && S.impl !== "W") m++; }
      return [w, m];
    });
    const max = Math.max(1, ...counts.map(c => c[0] + c[1]));
    $$("#tl-bars .yr").forEach((b, i) => {
      const [w, m] = counts[i];
      b.querySelector(".w").style.width = (w / max * 100) + "%";
      b.querySelector(".m").style.width = (m / max * 100) + "%";
      b.querySelector(".n").textContent = (w + m) ? num(w + m) : "";
      b.setAttribute("aria-selected", String(i === S.year));
      b.setAttribute("aria-label", `${YEARS[i]}: ${num(w + m)} ${t("schools")} (WFP ${num(w)}, ${t("moeys")} ${num(m)})`);
      b.tabIndex = (i === (S.year < 0 ? YEARS.length - 1 : S.year)) ? 0 : -1;
    });
    const wrap = $("#tl-bars"), selBar = wrap.children[S.year < 0 ? YEARS.length - 1 : S.year];
    if (selBar && wrap.scrollHeight > wrap.clientHeight) {
      const top = selBar.offsetTop - wrap.offsetTop;
      if (top < wrap.scrollTop || top + selBar.offsetHeight > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = top - wrap.clientHeight / 2;
    }
    $(".timeline").classList.toggle("all-years", S.year < 0);
    $("#tl-current").textContent = S.year < 0 ? t("allYears") : YEARS[S.year];
    $("#tl-all").setAttribute("aria-pressed", String(S.year < 0));
  }
  function setYear(i) { S.year = i; update(); }
  function stopPlay() { if (playTimer) { clearInterval(playTimer); playTimer = null; $("#tl-play").textContent = t("play"); } }
  function togglePlay() {
    if (playTimer) return stopPlay();
    if (S.year < 0 || S.year >= YEARS.length - 1) setYear(0);
    $("#tl-play").textContent = t("pause");
    playTimer = setInterval(() => {
      if (S.year >= YEARS.length - 1) return stopPlay();
      setYear(S.year + 1);
    }, 900);
  }

  // ---------- filters panel ----------
  function fillSelect(sel, values, allLabel, value, labelFn = v => v) {
    sel.innerHTML = "";
    const o = new Option(allLabel, ""); sel.add(o);
    values.forEach(v => sel.add(new Option(labelFn(v), v)));
    sel.value = values.includes(value) ? value : "";
  }
  function renderFilters() {
    const provs = [...new Set(SCHOOLS.map(s => s.province))].sort();
    fillSelect($("#f-prov"), provs, t("allProvinces"), S.prov, provName);
    const dists = [...new Set(SCHOOLS.filter(s => !S.prov || s.province === S.prov).map(s => s.district))].sort();
    if (S.dist && !dists.includes(S.dist)) S.dist = "";
    fillSelect($("#f-dist"), dists, t("allDistricts"), S.dist);
    $$(".seg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.impl === S.impl)));
    if ($("#f-q").value !== S.q) $("#f-q").value = S.q;
  }

  // ---------- stats + breakdown ----------
  function renderStats(list) {
    let w = 0, m = 0;
    list.forEach(s => { const c = statusOf(s); if (c === "W") w++; else if (c === "M") m++; });
    $("#s-total").textContent = num(list.length);
    $("#s-w").textContent = num(w);
    $("#s-m").textContent = num(m);
    $("#s-p").textContent = num(new Set(list.map(s => s.province)).size);
    $("#s-d").textContent = num(new Set(list.map(s => s.province + "|" + s.district)).size);
    $("#p-w").textContent = "(" + num(w) + ")";
    $("#p-m").textContent = "(" + num(m) + ")";

    const byDist = !!S.prov;
    $("#bd-title").textContent = byDist ? t("byDistrict") : t("byProvince");
    const src = SCHOOLS.filter(s => passes(s, byDist ? ["dist"] : ["prov", "dist"]));
    const groups = new Map();
    src.forEach(s => {
      const k = byDist ? s.district : s.province;
      const g = groups.get(k) || { w: 0, m: 0 }; const c = statusOf(s);
      if (c === "M") g.m++; else g.w++;
      groups.set(k, g);
    });
    const rows = [...groups.entries()].sort((a, b) => (b[1].w + b[1].m) - (a[1].w + a[1].m));
    const max = Math.max(1, ...rows.map(r => r[1].w + r[1].m));
    const ol = $("#bd-list"); ol.innerHTML = "";
    rows.forEach(([k, g]) => {
      const li = document.createElement("li");
      const active = byDist ? S.dist === k : S.prov === k;
      li.innerHTML = `<button type="button" aria-pressed="${active}"><span>${active ? "<b>" : ""}${byDist ? k : provName(k)}${active ? "</b>" : ""}</span><span>${num(g.w + g.m)}</span><span class="bar"><i style="width:${g.w / max * 100}%;background:var(--wfp)"></i><i style="width:${g.m / max * 100}%;background:var(--moeys)"></i></span></button>`;
      li.firstChild.addEventListener("click", () => {
        if (byDist) S.dist = S.dist === k ? "" : k; else { S.prov = S.prov === k ? "" : k; S.dist = ""; }
        update();
      });
      ol.appendChild(li);
    });
  }

  // ---------- map ----------
  function initMap() {
    map = L.map("map", { zoomControl: true, preferCanvas: false, minZoom: 6, maxZoom: 18, zoomSnap: 0.25 })
      .fitBounds([[10.35, 102.3], [14.7, 107.65]]);
    const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/";
    const grayBase = L.tileLayer(esri + "Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 16, maxZoom: 19, crossOrigin: true, attribution: "Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors" });
    const grayRef = L.tileLayer(esri + "Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 16, maxZoom: 19, crossOrigin: true, pane: "labels" });
    map.createPane("labels"); map.getPane("labels").style.zIndex = 420; map.getPane("labels").style.pointerEvents = "none";
    const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, crossOrigin: true, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' });
    const sat = L.tileLayer(esri + "World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, crossOrigin: true, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" });
    baseLayers = { map: L.layerGroup([grayBase, grayRef]), streets: osm, sat: L.layerGroup([sat]) };
    baseLoad = { map: grayBase, streets: osm, sat: sat };
    baseLayers[S.base].addTo(map);
    L.control.scale({ metric: true, imperial: false, position: "bottomleft", maxWidth: 160 }).addTo(map);
    map.createPane("prov"); map.getPane("prov").style.zIndex = 350;
    layerProv = L.geoJSON(PROVS, { pane: "prov", interactive: false, style: provStyle }).addTo(map);
    layerSchools = L.layerGroup().addTo(map);
    SCHOOLS.forEach(s => {
      const mk = L.circleMarker([s.lat, s.lon], { radius: 5, weight: 1, color: "#fff", fillOpacity: 0.92 });
      mk.on("click", () => openPopup(s));
      markers.set(s.uid, mk);
    });
  }
  function provStyle(f) {
    const sel = S.prov && f.properties.name === S.prov;
    const sat = S.base === "sat";
    return { color: sel ? (sat ? "#fff" : "#1C2B23") : (sat ? "#E8EEE9" : "#5B6A61"), weight: sel ? 2.4 : 1, opacity: sel ? 1 : 0.7, fill: false, dashArray: sel ? null : "4 3" };
  }
  function renderMap(list) {
    layerSchools.clearLayers();
    const r = map.getZoom() >= 11 ? 7 : map.getZoom() >= 9 ? 6 : 4.5;
    list.forEach(s => {
      const mk = markers.get(s.uid), c = statusOf(s);
      mk.setStyle({ fillColor: COLOR[c] || "#8A968F", radius: r, color: S.base === "sat" ? "#000" : "#fff" });
      layerSchools.addLayer(mk);
    });
    layerProv.setStyle(provStyle);
    const key = S.prov + "|" + S.dist + "|" + S.q;
    if (key !== lastFitKey) {
      lastFitKey = key;
      if ((S.prov || S.dist || S.q) && list.length) {
        map.fitBounds(L.latLngBounds(list.map(s => [s.lat, s.lon])).pad(0.12), { maxZoom: 14 });
      } else if (!S.prov && !S.dist && !S.q) {
        map.fitBounds([[10.35, 102.3], [14.7, 107.65]]);
      }
    }
  }
  function popupHtml(s) {
    const c = statusOf(s);
    const yrs = [...s.history].map((ch, i) => ch !== "." ? i : -1).filter(i => i >= 0);
    const stat = S.year >= 0
      ? (c ? `<span class="status ${c}">${implName(c)}</span> ${t("inYear", YEARS[S.year])}` : `<span class="status none">${t("notInYear", YEARS[S.year])}</span>`)
      : `<span class="status ${c}">${implName(c)}</span>`;
    const cells = [...s.history].map((ch, i) => `<i class="${ch === "." ? "" : ch}${i === S.year ? " sel" : ""}" title="${YEARS[i]}: ${implName(ch === "." ? "" : ch)}"></i>`).join("");
    return `<div class="pp">
      <h3>${esc(s.name_en)}${s.approx ? " ≈" : ""}</h3>
      ${s.name_kh ? `<div class="kh">${esc(s.name_kh)}</div>` : ""}
      <div>${stat}</div>
      <dl>
        <dt>${t("colEmis")}</dt><dd>${s.emis}</dd>
        ${s.village ? `<dt>${t("village")}</dt><dd>${esc(s.village)}</dd>` : ""}
        <dt>${t("commune")}</dt><dd>${esc(s.commune)}</dd>
        <dt>${t("district")}</dt><dd>${esc(s.district)}</dd>
        <dt>${t("province")}</dt><dd>${esc(provName(s.province))}</dd>
        ${S.year >= 0 && s.stu && s.stu[S.year] ? `<dt>${t("studentsC")}</dt><dd>${t("stuLine", num(s.stu[S.year][0] + s.stu[S.year][1]), num(s.stu[S.year][0]), num(s.stu[S.year][1]))}</dd>` : ""}
        <dt>${t("colYears")}</dt><dd>${t("yearsRange", YEARS[yrs[0]], YEARS[yrs[yrs.length - 1]], num(yrs.length))}</dd>
      </dl>
      <div class="note">${t("history")}</div>
      <div class="strip" style="grid-template-columns:repeat(${YEARS.length},1fr)">${cells}</div>
      <div class="strip-axis"><span>${YEARS[0].slice(0, 4)}</span><span>${YEARS[Math.floor(YEARS.length / 2)].slice(0, 4)}</span><span>${YEARS[YEARS.length - 1].slice(5)}</span></div>
      ${s.remark ? `<div class="note">${t("remark")}: ${esc(s.remark)}</div>` : ""}
      ${s.approx ? `<div class="note">≈ ${t("approx")}</div>` : ""}
    </div>`;
  }
  function openPopup(s) {
    L.popup({ maxWidth: 320, autoPanPadding: [30, 30] }).setLatLng([s.lat, s.lon]).setContent(popupHtml(s)).openOn(map);
  }
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- table ----------
  function sortVal(s, k) {
    if (k === "status") return statusOf(s) || "~";
    if (k === "years") return s.nYears;
    return (s[k] || "~").toString().toLowerCase();
  }
  function renderTable(list) {
    const k = S.sortK, d = S.sortDir;
    const rows = list.slice().sort((a, b) => {
      const x = sortVal(a, k), y = sortVal(b, k);
      return (x < y ? -1 : x > y ? 1 : 0) * d || a.name_en.localeCompare(b.name_en);
    });
    const tb = $("#tbl tbody");
    tb.innerHTML = rows.slice(0, S.shown).map(s => {
      const c = statusOf(s);
      return `<tr data-uid="${s.uid}" tabindex="0"><td>${esc(s.name_en)}${s.approx ? " ≈" : ""}</td><td>${esc(s.name_kh || "")}</td><td>${s.emis}</td><td>${esc(s.commune)}</td><td>${esc(s.district)}</td><td>${esc(provName(s.province))}</td><td><span class="tag ${c || "none"}">${implName(c)}</span></td><td>${num(s.nYears)} (${s.first.slice(0, 4)}–${s.lastYear.slice(5)})</td></tr>`;
    }).join("");
    $$("#tbl th").forEach(th => th.setAttribute("aria-sort", th.dataset.k === k ? (d > 0 ? "ascending" : "descending") : "none"));
    $("#list-count").textContent = list.length > S.shown ? t("showing", num(Math.min(S.shown, list.length)), num(list.length)) : "(" + num(list.length) + ")";
    $("#more").hidden = list.length <= S.shown;
    $("#empty").hidden = list.length > 0;
  }
  function downloadCsv() {
    const list = current();
    const withStu = S.year >= 0 && HAS_STU[S.year];
    const head = ["school_year_selected", "status", "school_uid", "emis_code", "name_en", "name_kh", "village", "commune", "district", "province", "first_year", "last_year", "years_in_programme", "lat", "lon", "location_note"].concat(withStu ? ["boys", "girls"] : []);
    const q = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lines = [head.join(",")].concat(list.map(s => [
      S.year < 0 ? "all" : YEARS[S.year], statusOf(s) === "W" ? "WFP" : statusOf(s) === "M" ? "MoEYS" : "",
      s.uid, s.emis, s.name_en, s.name_kh, s.village, s.commune, s.district, s.province, s.first, s.lastYear, s.nYears,
      s.lat, s.lon, s.approx ? "approximate (commune average)" : ""].concat(withStu ? ((s.stu && s.stu[S.year]) || ["", ""]) : []).map(q).join(",")));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `school_feeding_${S.year < 0 ? "all_years" : YEARS[S.year]}${S.prov ? "_" + S.prov.replace(/\s+/g, "_") : ""}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- printing ----------
  function filterSummary(list) {
    const parts = [S.year < 0 ? t("yearsAll") : `${t("schoolYear")} ${YEARS[S.year]}`];
    if (S.impl !== "all") parts.push(implName(S.impl));
    if (S.dist) parts.push(`${S.dist}, ${provName(S.prov)}`); else if (S.prov) parts.push(provName(S.prov));
    if (S.q) parts.push(`"${S.q}"`);
    parts.push(t("schoolsShown", num(list.length)));
    return parts.join("; ");
  }
  function defaultTitle() {
    const where = S.dist ? `${S.dist}, ${provName(S.prov)}` : S.prov ? provName(S.prov) : t("allCambodia");
    return `${t("mapTitleDefault")}, ${where}, ${S.year < 0 ? t("allYears") : YEARS[S.year]}`;
  }
  function drawInset() {
    const svg = $("#p-inset");
    const W = 200, H = 170, b = [102.3, 10.35, 107.65, 14.7];
    const sx = W / (b[2] - b[0]), sy = H / (b[3] - b[1]), s = Math.min(sx, sy * Math.cos(12.5 * Math.PI / 180)) ;
    const kx = s, ky = s / Math.cos(12.5 * Math.PI / 180);
    const ox = (W - (b[2] - b[0]) * kx) / 2, oy = (H - (b[3] - b[1]) * ky) / 2;
    const P = ([x, y]) => `${(ox + (x - b[0]) * kx).toFixed(1)},${(oy + (b[3] - y) * ky).toFixed(1)}`;
    const ring = r => "M" + r.map(P).join("L") + "Z";
    let paths = "";
    PROVS.features.forEach(f => {
      const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
      const d = polys.map(p => p.map(ring).join("")).join("");
      const sel = S.prov && f.properties.name === S.prov;
      paths += `<path d="${d}" fill="${sel ? "#C9D8CE" : "#fff"}" stroke="#7A877F" stroke-width="${sel ? 0.9 : 0.4}"/>`;
    });
    const vb = map.getBounds();
    const p1 = P([vb.getWest(), vb.getNorth()]).split(","), p2 = P([vb.getEast(), vb.getSouth()]).split(",");
    const rx = Math.max(0, +p1[0]), ry = Math.max(0, +p1[1]), rw = Math.min(W, +p2[0]) - rx, rh = Math.min(H, +p2[1]) - ry;
    svg.innerHTML = paths + `<rect x="${rx}" y="${ry}" width="${Math.max(2, rw)}" height="${Math.max(2, rh)}" fill="none" stroke="#C0392B" stroke-width="1.6"/>`;
  }
  function openPrint() {
    $("#pd-t").value = defaultTitle();
    const d = $("#print-dlg");
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
  }
  function doPrint() {
    const paper = $("#pd-paper").value, orient = $("#pd-orient").value;
    const dims = { A4: [297, 210], A3: [420, 297] }[paper];
    const [pw0, ph0] = orient === "landscape" ? dims : [dims[1], dims[0]];
    const m = 10, pw = pw0 - 2 * m, ph = ph0 - 2 * m - 1;
    const side = orient === "landscape" ? (paper === "A3" ? 80 : 62) : 0;
    $("#page-size").textContent = `@page { size: ${paper} ${orient}; margin: ${m}mm; }`;
    const list = current();
    $("#p-title").textContent = $("#pd-t").value.trim() || defaultTitle();
    $("#p-sub").textContent = filterSummary(list);
    $("#p-note").textContent = t("approxLine");
    $("#p-source").textContent = t("source");
    $("#p-date").textContent = t("printedOn", new Date().toLocaleDateString(S.lang === "km" ? "km-KH" : "en-GB", { day: "numeric", month: "long", year: "numeric" }));
    map.closePopup();
    const center = map.getCenter(), zoom = map.getZoom();
    const vb = map.getBounds();
    document.body.style.setProperty("--pw", pw + "mm");
    document.body.style.setProperty("--ph", ph + "mm");
    document.body.style.setProperty("--side", side + "mm");
    document.body.classList.add("print-prep");
    document.body.classList.toggle("portrait", orient === "portrait");
    map.invalidateSize({ animate: false });
    map.fitBounds(vb, { animate: false });
    drawInset();
    let done = false;
    const go = () => { if (done) return; done = true; setTimeout(() => window.print(), 250); };
    baseLoad[S.base].once("load", go);
    setTimeout(go, 2500);
    const restore = () => {
      window.removeEventListener("afterprint", restore);
      document.body.classList.remove("print-prep", "portrait");
      map.invalidateSize({ animate: false });
      map.setView(center, zoom, { animate: false });
    };
    window.addEventListener("afterprint", restore);
  }

  // ---------- students (beneficiaries) ----------
  const BOY = "#4B4FA8", GIRL = "#E0708C";
  let NAT = null, HAS_STU = [];   // NAT: national totals per year; HAS_STU[i]: the school list has per-school numbers for year i
  const kmDigits = s => S.lang === "km" ? s.replace(/[0-9]/g, d => KHNUM[d]) : s;
  const shortNum = n => kmDigits(n >= 1e6 ? (Math.round(n / 1e4) / 100) + (S.lang === "km" ? " លាន" : "M")
    : n >= 1e3 ? Math.round(n / 1e3) + (S.lang === "km" ? " ពាន់" : "k") : String(n));
  const pct = v => kmDigits(v.toFixed(1) + "%");
  const filtersActive = () => !!(S.prov || S.dist || S.q || S.impl !== "all");
  const inYear = (s, i) => { const c = s.history[i]; return c !== "." && (S.impl === "all" || c === S.impl); };

  // students per school year for the current filters: { m, f, planned, src, n } or null
  function studentSeries() {
    const base = SCHOOLS.filter(s => passes(s, ["year"]));
    return YEARS.map((y, i) => {
      const nat = NAT && NAT.get(y);
      if (HAS_STU[i]) {
        let m = 0, f = 0, n = 0;
        base.forEach(s => { if (!inYear(s, i)) return; n++; const v = s.stu && s.stu[i]; if (v) { m += v[0]; f += v[1]; } });
        return { m, f, n, planned: !!(nat && nat.planned), src: "schools" };
      }
      if (!nat) return null;
      return { m: nat.m, f: nat.f, planned: nat.planned, src: "national", n: SCHOOLS.filter(s => s.history[i] !== ".").length };
    });
  }
  // text that stays inside the chart near its left/right edges
  const edgeText = (x, y, W, cls, txt) => {
    const a = x > W - 34 ? "end" : x < 44 ? "start" : "middle", xx = a === "end" ? Math.min(W - 2, x + 10) : a === "start" ? x - 10 : x;
    return `<text x="${xx}" y="${y}" text-anchor="${a}" class="${cls}">${txt}</text>`;
  };
  const yLabel = y => y.slice(0, 4) + "-" + y.slice(7, 9);
  function niceStep(v) {   // a round tick step: 1, 2 or 5 x 10^n
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v)))), k = v / p;
    return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * p;
  }
  function tipHtml(i, v) {
    const tot = v.m + v.f;
    return `<b>${YEARS[i]}</b>${v.planned ? ` <span class="plan-tag">${t("planned")}</span>` : ""}
      <div><i class="sw boy"></i>${t("boys")} <span>${num(v.m)}</span></div>
      <div><i class="sw girl"></i>${t("girls")} <span>${num(v.f)}</span></div>
      <div>${t("colTotal")} <span>${num(tot)}</span></div>
      <div>${t("girlsShare")} <span>${tot ? pct(v.f / tot * 100) : "–"}</span></div>`;
  }
  function bindHits(svg, ser) {
    const tip = $("#bf-tip"), box = $("#bf-charts");
    $$(".hit", svg).forEach(h => {
      const i = +h.dataset.i;
      h.addEventListener("pointermove", e => {
        tip.innerHTML = tipHtml(i, ser[i]); tip.hidden = false;
        const b = box.getBoundingClientRect(), tw = tip.offsetWidth;
        let x = e.clientX - b.left + 14; if (x + tw > b.width) x = e.clientX - b.left - tw - 14;
        tip.style.left = Math.max(0, x) + "px"; tip.style.top = Math.max(0, e.clientY - b.top - 20) + "px";
        svg.classList.add("hovering"); $$(`[data-i="${i}"]`, svg).forEach(el => el.classList.add("hov"));
      });
      h.addEventListener("pointerleave", () => { tip.hidden = true; svg.classList.remove("hovering"); $$(".hov", svg).forEach(el => el.classList.remove("hov")); });
      h.addEventListener("click", () => { tip.hidden = true; stopPlay(); setYear(i); });
    });
  }
  const HATCH = `<defs>${[["boy", BOY], ["girl", GIRL]].map(([k, c]) => `<pattern id="hatch-${k}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${c}" opacity=".35"/><rect width="2.4" height="6" fill="${c}"/></pattern>`).join("")}</defs>`;

  // Schoolyard pictogram: one child figure = UNIT students, boys on the left, girls on the right.
  // The scale is fixed across years, so pressing Play makes the yard fill and empty over time.
  const FIG = { w: 16, h: 26, gx: 4, gy: 5, cols: 10 };
  const boyFig = c => `<circle cx="8" cy="4.6" r="4.1" fill="${c}"/><path d="M2.2 22V13.2Q2.2 9.6 5.8 9.6H10.2Q13.8 9.6 13.8 13.2V22Z" fill="${c}"/><rect x="3.6" y="21" width="3.6" height="5" rx="1.2" fill="${c}"/><rect x="8.8" y="21" width="3.6" height="5" rx="1.2" fill="${c}"/>`;
  const girlFig = c => `<circle cx="8" cy="4.6" r="4.1" fill="${c}"/><circle cx="2.6" cy="3.4" r="1.9" fill="${c}"/><circle cx="13.4" cy="3.4" r="1.9" fill="${c}"/><path d="M5.6 9.6H10.4L15.2 21.6H0.8Z" fill="${c}"/><rect x="4.4" y="21" width="2.8" height="5" rx="1.1" fill="${c}"/><rect x="8.8" y="21" width="2.8" height="5" rx="1.1" fill="${c}"/>`;
  let UNIT = 10000, yardPrev = { y: null, m: 0, f: 0 };
  function figUnit(ser) {   // a round number of students per figure, so the biggest side fits in ~150 figures
    const top = Math.max(1, ...ser.map(v => v ? Math.max(v.m, v.f) : 0));
    return niceStep(top / 150);
  }
  function yardBlock(n, figFn, color, x0, prevN, planned, peakN) {
    let g = "";
    // pale figures: the empty places left since the peak year
    for (let k = Math.ceil(n); k < peakN; k++) {
      const x = x0 + (k % FIG.cols) * (FIG.w + FIG.gx), y = Math.floor(k / FIG.cols) * (FIG.h + FIG.gy);
      g += `<g class="ghost" transform="translate(${x},${y})">${figFn("#E4E9E5")}</g>`;
    }
    const whole = Math.floor(n), part = n - whole, total = Math.ceil(n);
    for (let k = 0; k < total; k++) {
      const col = k % FIG.cols, row = Math.floor(k / FIG.cols);
      const x = x0 + col * (FIG.w + FIG.gx), y = row * (FIG.h + FIG.gy);
      const isNew = k >= prevN ? " new" : "", delay = isNew ? ` style="animation-delay:${Math.min(600, (k - prevN) * 8)}ms"` : "";
      const fill = planned ? "none" : color, stroke = planned ? ` stroke="${color}" stroke-width="1.2"` : "";
      const body = figFn(fill).replace(/fill="none"/g, `fill="none"${stroke}`);
      if (k === whole && part > 0) {
        // last, partial figure: show only the part it stands for, plus a faint outline of the whole
        g += `<g class="fig${isNew}"${delay} transform="translate(${x},${y})"><g opacity=".18">${figFn(color)}</g><svg width="${(FIG.w * part).toFixed(1)}" height="${FIG.h}" overflow="hidden">${body}</svg></g>`;
      } else g += `<g class="fig${isNew}"${delay} transform="translate(${x},${y})">${body}</g>`;
    }
    return g;
  }
  function drawYard(ser) {
    const svg = $("#bf-yard"), sel = S.year;
    UNIT = figUnit(ser);
    const maxSide = Math.max(1, ...ser.map(v => v ? Math.max(v.m, v.f) : 0));
    const rows = Math.ceil(Math.ceil(maxSide / UNIT) / FIG.cols);
    const blockW = FIG.cols * (FIG.w + FIG.gx) - FIG.gx, gap = 34, W = blockW * 2 + gap, H = rows * (FIG.h + FIG.gy) + 2;
    $("#bf-unit").textContent = t("eachFigure", num(UNIT));
    const v = sel >= 0 ? ser[sel] : null;
    if (!v) { svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="ax">${esc(sel < 0 ? t("pickYear") : t("noData", YEARS[sel]))}</text>`; yardPrev = { y: null, m: 0, f: 0 }; return; }
    const nm = v.m / UNIT, nf = v.f / UNIT;
    const same = yardPrev.y === sel;
    const pm = same ? Math.ceil(nm) : Math.min(Math.ceil(nm), Math.ceil(yardPrev.m)), pf = same ? Math.ceil(nf) : Math.min(Math.ceil(nf), Math.ceil(yardPrev.f));
    const pk = ser.reduce((b, x, i) => x && (b < 0 || x.m + x.f > ser[b].m + ser[b].f) ? i : b, -1);
    $("#bf-peak").textContent = t("peakNote", kmDigits(YEARS[pk]));
    let g = yardBlock(nm, boyFig, BOY, 0, yardPrev.y === null ? 0 : pm, v.planned, Math.ceil(ser[pk].m / UNIT))
      + yardBlock(nf, girlFig, GIRL, blockW + gap, yardPrev.y === null ? 0 : pf, v.planned, Math.ceil(ser[pk].f / UNIT));
    g += `<line x1="${blockW + gap / 2}" x2="${blockW + gap / 2}" y1="0" y2="${H}" class="grid"/>`;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("aria-label", `${YEARS[sel]}: ${t("boys")} ${num(v.m)}, ${t("girls")} ${num(v.f)}`);
    svg.innerHTML = g;
    $("#yard-boys").textContent = num(v.m); $("#yard-girls").textContent = num(v.f);
    yardPrev = { y: sel, m: nm, f: nf };
  }

  // Butterfly chart: one row per school year (same order as the timeline), boys to the left, girls to the right.
  function drawButterfly(ser) {
    const svg = $("#bf-fly"), W = Math.max(300, svg.clientWidth || 420), rowH = 15, T = 22, B = 22, mid = 70;
    const n = YEARS.length, H = T + n * rowH + B, sel = S.year;
    const top = Math.max(1, ...ser.map(v => v ? Math.max(v.m, v.f) : 0)), step = niceStep(top / 2), max = Math.ceil(top / step) * step;
    const half = (W - mid) / 2 - 18, cx = W / 2, sx = v => v / max * half;
    let g = HATCH;
    g += `<text x="${cx - mid / 2 - 4}" y="12" text-anchor="end" class="ax hd">◀ ${esc(t("boys"))}</text><text x="${cx + mid / 2 + 4}" y="12" class="ax hd">${esc(t("girls"))} ▶</text>`;
    for (let v = 0; v <= max + 1e-9; v += step) {
      [cx - mid / 2 - sx(v), cx + mid / 2 + sx(v)].forEach(x => { g += `<line x1="${x}" x2="${x}" y1="${T - 2}" y2="${H - B + 2}" class="${v ? "grid" : "base"}"/>`; });
      if (v) { g += `<text x="${cx - mid / 2 - sx(v)}" y="${H - 6}" text-anchor="middle" class="ax">${shortNum(v)}</text><text x="${cx + mid / 2 + sx(v)}" y="${H - 6}" text-anchor="middle" class="ax">${shortNum(v)}</text>`; }
    }
    ser.forEach((v, i) => {
      const y = T + i * rowH, bh = rowH - 4, dim = sel >= 0 && i !== sel ? " dim" : "";
      if (i === sel) g += `<rect x="0" y="${y - 1}" width="${W}" height="${rowH}" class="selrow"/>`;
      g += `<text x="${cx}" y="${y + bh - 1}" text-anchor="middle" class="ax yr${i === sel ? " sel" : ""}">${kmDigits(yLabel(YEARS[i]))}</text>`;
      if (!v) return;
      const wb = sx(v.m), wg = sx(v.f), r = Math.min(3, bh / 2);
      const fb = v.planned ? "url(#hatch-boy)" : BOY, fg = v.planned ? "url(#hatch-girl)" : GIRL;
      g += `<g class="bar${dim}" data-i="${i}"><path d="M${cx - mid / 2},${y}H${cx - mid / 2 - wb + r}Q${cx - mid / 2 - wb},${y} ${cx - mid / 2 - wb},${y + r}V${y + bh - r}Q${cx - mid / 2 - wb},${y + bh} ${cx - mid / 2 - wb + r},${y + bh}H${cx - mid / 2}Z" fill="${fb}"/>`;
      g += `<path d="M${cx + mid / 2},${y}H${cx + mid / 2 + wg - r}Q${cx + mid / 2 + wg},${y} ${cx + mid / 2 + wg},${y + r}V${y + bh - r}Q${cx + mid / 2 + wg},${y + bh} ${cx + mid / 2 + wg - r},${y + bh}H${cx + mid / 2}Z" fill="${fg}"/></g>`;
      if (i === sel) {
        g += edgeText(cx - mid / 2 - wb - 4, y + bh - 1, W, "val", shortNum(v.m)).replace('text-anchor="middle"', 'text-anchor="end"');
        g += `<text x="${Math.min(W - 2, cx + mid / 2 + wg + 4)}" y="${y + bh - 1}" text-anchor="${cx + mid / 2 + wg + 40 > W ? "end" : "start"}" class="val">${shortNum(v.f)}</text>`;
      }
    });
    ser.forEach((v, i) => { if (v) g += `<rect class="hit" data-i="${i}" x="0" y="${T + i * rowH - 1}" width="${W}" height="${rowH}"/>`; });
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H);
    svg.innerHTML = g;
    bindHits(svg, ser);
  }

  function renderBenef() {
    const sec = $("#benef");
    if (!NAT && !HAS_STU.some(Boolean)) { sec.hidden = true; $("#s-bene-card").hidden = true; return; }
    sec.hidden = false; $("#s-bene-card").hidden = false;
    const ser = studentSeries();
    const national = S.year >= 0 ? !!(ser[S.year] && ser[S.year].src === "national") : ser.some(v => v && v.src === "national");
    $("#bf-scope").textContent = national ? t("scopeNational") : t("scopeSchools");
    $("#bf-note").hidden = !(national && filtersActive());
    $("#bf-year").textContent = S.year < 0 ? t("allYears") : YEARS[S.year];
    const v = S.year >= 0 ? ser[S.year] : null;
    const msg = S.year < 0 ? t("pickYear") : !v ? t("noData", YEARS[S.year]) : "";
    $("#bf-msg").textContent = msg; $("#bf-msg").hidden = !msg;
    $("#bf-plan").hidden = !(v && v.planned);
    const tot = v ? v.m + v.f : 0;
    $("#bf-total").textContent = v ? num(tot) : "–";
    $("#bf-boys").textContent = v ? num(v.m) : "–";
    $("#bf-girls").textContent = v ? num(v.f) : "–";
    $("#bf-sharev").textContent = v && tot ? pct(v.f / tot * 100) : "–";
    $("#bf-avg").textContent = v && v.n ? num(Math.round(tot / v.n)) : "–";
    // score card in the side panel, beside the school counts
    $("#s-bene").textContent = v ? num(tot) : "–";
    $("#s-boys").textContent = v ? num(v.m) : "–";
    $("#s-girls").textContent = v ? num(v.f) : "–";
    $("#s-gshare").textContent = v && tot ? pct(v.f / tot * 100) : "–";
    const note = S.year < 0 ? t("pickYear") : !v ? t("noData", YEARS[S.year]) : national && filtersActive() ? t("natShort") : "";
    $("#s-bene-note").textContent = note; $("#s-bene-note").hidden = !note;
    drawYard(ser); drawButterfly(ser);
    $("#bf-table tbody").innerHTML = ser.map((v, i) => v ? `<tr${i === S.year ? ' class="sel"' : ""}><td>${YEARS[i]}${v.planned ? ` <span class="plan-tag">${t("planned")}</span>` : ""}</td><td>${num(v.m)}</td><td>${num(v.f)}</td><td>${num(v.m + v.f)}</td><td>${v.m + v.f ? pct(v.f / (v.m + v.f) * 100) : "–"}</td></tr>` : "").join("");
    const sn = $("#src-note");
    sn.textContent = SRC === "sheet" ? t("srcSheet") : SRC === "fallback" ? t("srcFallback") : "";
    sn.classList.toggle("warn", SRC === "fallback");
  }

  // ---------- main update ----------
  function update() {
    renderFilters();
    const list = current();
    renderTimeline();
    renderStats(list);
    renderMap(list);
    renderTable(list);
    renderBenef();
    writeHash();
  }

  function bind() {
    $("#tl-play").addEventListener("click", togglePlay);
    $("#tl-all").addEventListener("click", () => { stopPlay(); setYear(S.year < 0 ? YEARS.length - 1 : -1); });
    $$(".seg button").forEach(b => b.addEventListener("click", () => { S.impl = b.dataset.impl; update(); }));
    $("#f-prov").addEventListener("change", e => { S.prov = e.target.value; S.dist = ""; S.shown = 50; update(); });
    $("#f-dist").addEventListener("change", e => {
      S.dist = e.target.value;
      if (S.dist && !S.prov) { const s = SCHOOLS.find(x => x.district === S.dist); if (s) S.prov = s.province; }
      S.shown = 50; update();
    });
    let qt;
    $("#f-q").addEventListener("input", e => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value.trim(); S.shown = 50; update(); }, 250); });
    $("#f-reset").addEventListener("click", () => { stopPlay(); Object.assign(S, { year: YEARS.length - 1, impl: "all", prov: "", dist: "", q: "", shown: 50 }); update(); });
    $$(".lang button").forEach(b => b.addEventListener("click", () => { S.lang = b.dataset.lang; map.closePopup(); applyI18n(); update(); }));
    $$(".basemap button").forEach(b => b.addEventListener("click", () => {
      if (S.base === b.dataset.base) return;
      map.removeLayer(baseLayers[S.base]); S.base = b.dataset.base; baseLayers[S.base].addTo(map);
      $$(".basemap button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.base === S.base)));
      update();
    }));
    $$("#tbl th").forEach(th => th.addEventListener("click", () => {
      if (S.sortK === th.dataset.k) S.sortDir *= -1; else { S.sortK = th.dataset.k; S.sortDir = th.dataset.k === "years" ? -1 : 1; }
      renderTable(current());
    }));
    const rowGo = tr => {
      const s = SCHOOLS.find(x => x.uid === +tr.dataset.uid); if (!s) return;
      map.setView([s.lat, s.lon], Math.max(map.getZoom(), 13));
      openPopup(s);
      $("#map-wrap").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    };
    $("#tbl tbody").addEventListener("click", e => { const tr = e.target.closest("tr"); if (tr) rowGo(tr); });
    $("#tbl tbody").addEventListener("keydown", e => { if (e.key === "Enter") { const tr = e.target.closest("tr"); if (tr) rowGo(tr); } });
    $("#more").addEventListener("click", () => { S.shown += 50; renderTable(current()); });
    $("#csv").addEventListener("click", downloadCsv);
    map.on("zoomend", () => renderMap(current()));
    $("#print-open").addEventListener("click", openPrint);
    $("#pd-cancel").addEventListener("click", () => $("#print-dlg").close());
    $("#print-form").addEventListener("submit", () => { setTimeout(doPrint, 50); });
    let rt;
    window.addEventListener("resize", () => { map.invalidateSize(); clearTimeout(rt); rt = setTimeout(renderBenef, 150); });
  }

  // ---------- load ----------
  // School list: the published Google Sheet named in config.js, else (or if it fails) data/schools.json.
  // Student numbers: the "beneficiaries" sheet, else data/beneficiaries.csv. The page works without them.
  const CFG = window.SFP_CONFIG || {};
  const sheetCsv = gid => CFG.sheetId && gid ? `https://docs.google.com/spreadsheets/d/${CFG.sheetId}/gviz/tq?tqx=out:csv&gid=${gid}` : "";
  const SCHOOLS_URL = CFG.schoolsCsv || sheetCsv(CFG.schoolsGid), BENEF_URL = CFG.beneficiariesCsv || sheetCsv(CFG.beneficiariesGid);
  const getText = url => fetch(url, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); });
  function loadSchools() {
    const saved = from => fetch("data/schools.json?v=" + Math.floor(Date.now() / 864e5)).then(r => r.json()).then(d => Object.assign(SFPData.schoolsFromJson(d), { from }));
    if (!SCHOOLS_URL) return saved("saved");
    return getText(SCHOOLS_URL)
      .then(txt => {
        const d = SFPData.schoolsFromCsv(txt);
        if (!d.schools.length) throw new Error("no schools found");
        console.info("School list read from the Google Sheet:", d.report);
        return Object.assign(d, { from: "sheet" });
      })
      .catch(err => { console.warn("Google Sheet (schools) could not be used, showing the saved copy:", err.message); return saved("fallback"); });
  }
  function loadBenef() {
    const saved = () => getText("data/beneficiaries.csv").then(SFPData.benefFromCsv);
    const p = BENEF_URL
      ? getText(BENEF_URL).then(SFPData.benefFromCsv).catch(err => { console.warn("Google Sheet (beneficiaries) could not be used:", err.message); return saved(); })
      : saved();
    return p.catch(() => null);
  }

  Promise.all([loadSchools(), fetch("data/provinces.geojson").then(r => r.json()), loadBenef()])
    .then(([d, p, nat]) => {
      D = d; YEARS = d.years; PROVS = p; NAT = nat; SRC = d.from;
      p.features.forEach(f => { provKh[f.properties.name] = f.properties.name_kh; });
      SCHOOLS = d.schools.map(o => {
        const idx = [...o.history].map((c, i) => c !== "." ? i : -1).filter(i => i >= 0);
        o.last = o.history[idx[idx.length - 1]];
        o.nYears = idx.length; o.first = YEARS[idx[0]]; o.lastYear = YEARS[idx[idx.length - 1]];
        return o;
      });
      HAS_STU = YEARS.map((_, i) => SCHOOLS.some(s => s.stu && s.stu[i]));
      readHash();
      applyI18n();
      buildTimeline();
      initMap();
      $$(".basemap button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.base === S.base)));
      bind();
      update();
    })
    .catch(err => {
      document.querySelector(".stage").innerHTML = `<p style="padding:24px">The school data could not be loaded (${esc(err.message)}). If you opened this file directly from your computer, use the GitHub Pages link instead, or run a local web server.</p>`;
    });
})();
