// Refresh the saved copies in data/ from the Google Sheet named in config.js.
// Run by .github/workflows/refresh-data.yml (or locally: node tools/refresh_saved_copy.js).
// The page itself reads the sheet live; these copies are only used if the sheet cannot be read.
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
require(path.join(root, "assets/data.js"));
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, "config.js"), "utf8"), ctx);
const CFG = ctx.window.SFP_CONFIG;
const url = gid => `https://docs.google.com/spreadsheets/d/${CFG.sheetId}/gviz/tq?tqx=out:csv&gid=${gid}`;

(async () => {
  const get = async u => { const r = await fetch(u); if (!r.ok || /html/.test(r.headers.get("content-type") || "")) throw new Error(`cannot read ${u} (is the sheet shared "Anyone with the link"?)`); return r.text(); };
  const d = SFPData.schoolsFromCsv(await get(url(CFG.schoolsGid)));
  if (d.schools.length < 100) throw new Error("too few schools, not saving: " + d.schools.length);
  const F = ["uid", "emis", "name_en", "name_kh", "province", "district", "commune", "village", "lat", "lon", "approx", "remark", "history"];
  const out = { title: "School Feeding Programme school list (WFP VAM)", years: d.years, fields: F, rows: d.schools.map(s => F.map(f => s[f] ?? null)) };
  fs.writeFileSync(path.join(root, "data/schools.json"), JSON.stringify(out));
  const b = await get(url(CFG.beneficiariesGid));
  if (SFPData.benefFromCsv(b).size < 1) throw new Error("no beneficiary rows found");
  fs.writeFileSync(path.join(root, "data/beneficiaries.csv"), b);
  console.log("schools:", d.schools.length, "years:", d.years[0], "to", d.years[d.years.length - 1], d.report);
})().catch(e => { console.error(e.message); process.exit(1); });
