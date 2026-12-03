// Reads the school list and the student (beneficiary) numbers, either from a published
// Google Sheet (CSV) or from the copies saved in data/. Does in the browser what
// tools/prepare_data.py and tools/make_web_data.py do, so no Python is needed to update.
(function (root) {
  "use strict";

  // ---------- CSV ----------
  function parseCsv(text) {
    const rows = []; let row = [], f = "", q = false, i = 0;
    if (text.charCodeAt(0) === 0xFEFF) i = 1;
    for (; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(f); rows.push(row); row = []; f = "";
      } else f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ""));
  }

  // column names are matched loosely: case, spaces and punctuation are ignored
  const key = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, "");
  function columns(header, aliases, required) {
    const k = header.map(key), out = {};
    for (const [name, list] of Object.entries(aliases)) {
      let i = -1;
      for (const a of list) { i = k.indexOf(a); if (i >= 0) break; }
      if (i >= 0) out[name] = i;
    }
    const missing = required.filter(n => !(n in out));
    if (missing.length) throw new Error("column not found: " + missing.map(n => aliases[n][0]).join(", "));
    return out;
  }
  const numOrNull = v => {
    const s = String(v == null ? "" : v).replace(/[,\s]/g, "");
    if (s === "") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };
  const clean = v => { const s = String(v == null ? "" : v).trim(); return s === "" ? null : s; };

  // ---------- school list ----------
  const SCHOOL_COLS = {
    sy: ["sy", "schoolyear", "year"],
    impl: ["schoolunder", "implementer", "implementedby"],
    province: ["provincename", "province"],
    district: ["districtname", "district"],
    commune: ["communename", "commune"],
    village: ["villagename", "village"],
    emis: ["schoolcodeemis", "emiscode", "emis", "schoolcode"],
    uid: ["schooluid", "uid"],
    name_en: ["schoolnameinen", "schoolnameen", "nameen", "schoolname"],
    name_kh: ["schoolnameinkh", "schoolnamekh", "namekh"],
    remark: ["remark", "remarks"],
    lat: ["lat", "latitude"],
    lon: ["long", "lon", "lng", "longitude"],
    note: ["locationnote", "coordnote"],
    boys: ["boys", "male", "studentsmale", "beneficiarymale"],
    girls: ["girls", "female", "studentsfemale", "beneficiaryfemale"]
  };
  const inCambodia = (lat, lon) => lat != null && lon != null && lat >= 10 && lat <= 15 && lon >= 102 && lon <= 108;

  // Long table (one row per school per school year) -> { years, schools, report }
  function schoolsFromCsv(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error("the sheet is empty");
    const C = columns(rows[0], SCHOOL_COLS, ["sy", "impl", "uid", "name_en", "province", "district", "commune", "lat", "lon"]);
    const get = (r, n) => (n in C ? r[C[n]] : "");
    const rep = { rows: rows.length - 1, skipped: 0, duplicates: 0, fixedCoords: 0, dropped: 0 };
    const seen = new Set(), recs = [];
    for (const r of rows.slice(1)) {
      const sy = String(get(r, "sy")).replace(/\s+/g, "").replace(/[–—]/g, "-");
      const uid = numOrNull(get(r, "uid"));
      const im = String(get(r, "impl"));
      const impl = /wfp/i.test(im) ? "W" : /moeys|ministry|gov/i.test(im) ? "M" : "";
      if (!/^\d{4}-\d{4}$/.test(sy) || uid == null || !impl) { rep.skipped++; continue; }
      const k = uid + "|" + sy;
      if (seen.has(k)) { rep.duplicates++; continue; }
      seen.add(k);
      const emisRaw = String(get(r, "emis")).trim().replace(/\.0+$/, "").replace(/\D/g, "");
      recs.push({
        sy, uid, impl,
        province: clean(get(r, "province")) || "", district: clean(get(r, "district")) || "",
        commune: clean(get(r, "commune")) || "", village: clean(get(r, "village")),
        emis: emisRaw ? emisRaw.padStart(11, "0") : "", name_en: clean(get(r, "name_en")) || "",
        name_kh: clean(get(r, "name_kh")), remark: clean(get(r, "remark")),
        lat: numOrNull(get(r, "lat")), lon: numOrNull(get(r, "lon")),
        approx: /^approx/i.test(String(get(r, "note")).trim()),
        boys: numOrNull(get(r, "boys")), girls: numOrNull(get(r, "girls"))
      });
    }
    // broken coordinates -> average of the other schools in the same commune, else district
    const avg = keyFn => {
      const m = new Map();
      recs.forEach(o => {
        if (!inCambodia(o.lat, o.lon)) return;
        const a = m.get(keyFn(o)) || [0, 0, 0]; a[0] += o.lat; a[1] += o.lon; a[2]++; m.set(keyFn(o), a);
      });
      return m;
    };
    const kC = o => o.province + "|" + o.district + "|" + o.commune, kD = o => o.province + "|" + o.district;
    const byC = avg(kC), byD = avg(kD);
    const good = recs.filter(o => {
      if (inCambodia(o.lat, o.lon)) return true;
      const a = byC.get(kC(o)) || byD.get(kD(o));
      if (!a) { rep.dropped++; return false; }
      o.lat = a[0] / a[2]; o.lon = a[1] / a[2]; o.approx = true; rep.fixedCoords++;
      return true;
    });
    const years = [...new Set(good.map(o => o.sy))].sort();
    const yi = new Map(years.map((y, i) => [y, i]));
    const groups = new Map();
    good.forEach(o => { const g = groups.get(o.uid) || []; g.push(o); groups.set(o.uid, g); });
    const schools = [];
    for (const [uid, g] of groups) {
      g.sort((a, b) => a.sy < b.sy ? -1 : 1);
      const last = g[g.length - 1], h = Array(years.length).fill(".");
      let stu = null;
      g.forEach(o => {
        h[yi.get(o.sy)] = o.impl;
        if (o.boys != null || o.girls != null) { stu = stu || {}; stu[yi.get(o.sy)] = [o.boys || 0, o.girls || 0]; }
      });
      const rem = g.map(o => o.remark).filter(Boolean);
      const approx = last.approx;
      schools.push({
        uid, emis: last.emis, name_en: last.name_en, name_kh: last.name_kh, province: last.province,
        district: last.district, commune: last.commune, village: last.village,
        lat: Math.round(last.lat * 1e5) / 1e5, lon: Math.round(last.lon * 1e5) / 1e5,
        approx: approx ? 1 : 0, remark: rem.length ? rem[rem.length - 1] : null, history: h.join(""), stu
      });
    }
    schools.sort((a, b) => a.province.localeCompare(b.province) || a.district.localeCompare(b.district) || a.name_en.localeCompare(b.name_en));
    rep.schools = schools.length;
    return { years, schools, report: rep };
  }

  // data/schools.json (compact copy) -> same shape as schoolsFromCsv
  function schoolsFromJson(d) {
    const F = d.fields;
    const schools = d.rows.map(r => { const o = { stu: null }; F.forEach((f, i) => { o[f] = r[i]; }); return o; });
    return { years: d.years, schools, report: null };
  }

  // ---------- student numbers (national totals per school year) ----------
  const BENEF_COLS = {
    sy: ["schoolyear", "year", "sy"],
    male: ["male", "boys", "totalbeneficiarymale", "beneficiarymale"],
    female: ["female", "girls", "totalbeneficiaryfemale", "beneficiaryfemale"],
    status: ["status", "type", "actualplanned"]
  };
  // -> Map("1999-2000" -> { m, f, planned })
  function benefFromCsv(text) {
    const rows = parseCsv(text);
    const C = columns(rows[0], BENEF_COLS, ["sy", "male", "female"]);
    const out = new Map();
    rows.slice(1).forEach(r => {
      const sy = String(r[C.sy] || "").replace(/\s+/g, "").replace(/[–—]/g, "-");
      const m = numOrNull(r[C.male]), f = numOrNull(r[C.female]);
      if (!/^\d{4}-\d{4}$/.test(sy) || (m == null && f == null)) return;
      out.set(sy, { m: m || 0, f: f || 0, planned: "status" in C && /plan|target|project|estim/i.test(r[C.status] || "") });
    });
    return out;
  }

  root.SFPData = { parseCsv, schoolsFromCsv, schoolsFromJson, benefFromCsv };
})(typeof window !== "undefined" ? window : globalThis);
