# School Feeding Map

An interactive map of the schools in Cambodia's School Feeding Programme (WFP and MoEYS), covering school years 1999-2000 to 2027-2028. Visitors don't need any GIS skills. They can:

- pick a school year on the timeline, or press **Play** to watch the programme change year by year;
- filter by implementer (WFP / MoEYS), province and district, or search by school name or EMIS code;
- click a school to see its details and its programme history;
- browse, sort and **download the school list** as CSV;
- **print the map** on A4 or A3 (landscape or portrait), with title, legend, north arrow, scale bar and locator map, or save it as a PDF;
- see **how many students were reached**, boys and girls, in every school year, and the girls' share;
- switch the interface between **English and Khmer** (ខ្មែរ).

Live site, once published: https://vannareth-cmd.github.io/school-feeding-map/

## Publish on GitHub Pages (once, about 5 minutes)

1. Sign in to GitHub as **Vannareth-cmd**.
2. Click **+ > New repository**. Name it `school-feeding-map`, choose **Public**, and click **Create repository**.
3. On the new repository page, click **uploading an existing file**.
4. Unzip the package on your computer. Drag **everything inside the folder** into the upload area: `index.html`, `README.md`, and the folders `assets`, `data` and `tools`. Then click **Commit changes**.
   `index.html` must sit at the top level of the repository, not inside another folder.
5. Go to **Settings > Pages**. Under *Build and deployment*, set **Source: Deploy from a branch** and **Branch: main / (root)**, then click **Save**.
6. Wait 1–2 minutes and open https://vannareth-cmd.github.io/school-feeding-map/

If you use a different repository name, the link changes to `https://vannareth-cmd.github.io/<repository-name>/`.

## Sharing a filtered view
The web address remembers the filters. For example, `.../#y=2015-2016&prov=Siemreap` opens Siem Reap in 2015-2016, and `&lang=km` opens it in Khmer. Copy the address from the browser to share exactly what you see.

## Update the data with Google Sheets (no Python needed)

The page can read the school list and the student numbers straight from a Google Sheet. After this one-time setup, add or edit rows in the sheet and the dashboard shows the change within about 5 minutes.

### One-time setup (about 10 minutes)
1. Open [Google Sheets](https://sheets.google.com) and create a blank spreadsheet, for example *School feeding data*.
2. **File > Import > Upload** and choose `sheet-template/schools.csv` from this repository (download it first with the **Download raw file** button).
   Set *Import location* to **Replace current sheet**, and **untick "Convert text to numbers, dates, and formulas"** so EMIS codes keep their leading zero and school years are not turned into dates. Rename the tab to `schools`.
3. **File > Import > Upload** again with `sheet-template/beneficiaries.csv`, and set *Import location* to **Insert new sheet(s)**. Rename the tab to `beneficiaries`.
4. **File > Share > Publish to web.** Under *Link*, choose the `schools` tab and **Comma-separated values (.csv)**, click **Publish**, and copy the link. Do the same for the `beneficiaries` tab. Under *Published content and settings*, keep **Automatically republish when changes are made** ticked.
5. In this repository, open `config.js`, click the pencil icon, paste the two links between the quotes, and click **Commit changes**:
   ```js
   window.SFP_CONFIG = {
     schoolsCsv: "https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=0&single=true&output=csv",
     beneficiariesCsv: "https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=123456&single=true&output=csv"
   };
   ```
The footer of the site then says *"The school list is read live from the Google Sheet."*

**Publishing makes the sheet readable by anyone with the link** (not editable). Keep private information, such as staff phone numbers, in a different spreadsheet.

### Adding or changing schools
- The `schools` tab has **one row per school per school year**, with the same columns as the original Excel list. To add a school in a new year, add a row; to add a new school year, add one row for every school in it.
- Useful protection in Google Sheets: format the *School code (EMIS)* and *SY* columns as **Format > Number > Plain text**, and use **Data > Data validation** for *School Under* (WFP / MoEYS), *Lat* (10 to 15) and *Long* (102 to 108).
- The page cleans the data itself, as the Python scripts did: a school listed twice in the same year is counted once, a broken coordinate is replaced by the average of the other schools in its commune (shown with ≈), the EMIS leading zero is restored, and rows with an unreadable school year or implementer are skipped. Open the browser console (F12) to see how many rows were read, fixed or skipped.
- If the Google Sheet cannot be read, the page shows the saved copy in `data/schools.json` and says so in the footer.

### Student numbers
- The `beneficiaries` tab has one row per school year: `School year, Male, Female, Status`. Write **Planned** in *Status* for target figures; they are drawn hatched and labelled *Planned*.
- These are national totals, so they do not change with the province, district or implementer filters (the page says so when a filter is on).
- **Students per school:** the `schools` tab also has optional `Boys` and `Girls` columns. Fill them for a school year and the dashboard will, for that year, add up the schools shown instead of using the national total: the numbers then follow every filter, and each school's pop-up shows its students.
- Without a Google Sheet link, the numbers come from `data/beneficiaries.csv`, which you can also edit directly on GitHub.

### Refreshing the saved copy (optional)
`data/schools.json` is only the backup now. To refresh it, download the `schools` tab as CSV and run the scripts in `tools/` as before.

## Files
| Path | What it is |
|---|---|
| `index.html` | The page |
| `config.js` | Links to the published Google Sheet (empty = use the saved copies) |
| `assets/data.js` | Reads and cleans the Google Sheet or saved data |
| `assets/style.css`, `assets/app.js` | Layout and behaviour |
| `assets/i18n.js` | All interface text in English and Khmer. Edit the Khmer wording here |
| `data/schools.json` | 2,657 schools, with each school's implementer in every school year |
| `data/beneficiaries.csv` | Students reached per school year, boys and girls (WFP beneficiary tracking) |
| `sheet-template/` | The school list and student numbers as CSV, ready to import into Google Sheets |
| `data/provinces.geojson` | Province boundaries with Khmer names |
| `tools/` | Scripts to rebuild `schools.json` from the Excel list |

## Data notes
- Source: WFP Cambodia VAM school feeding school list, 1999-2000 to 2027-2028.
- 5 duplicate rows (same school in the same year) were removed.
- 19 schools had a broken longitude. They are shown at the average position of their commune and marked ≈.
- EMIS codes are shown with 11 digits; the leading zero lost in Excel was restored (e.g. 01090602013).
- Province boundaries: [geoBoundaries](https://www.geoboundaries.org) (CC BY 4.0). Basemaps: Esri World Light Gray Canvas, © OpenStreetMap contributors; satellite imagery © Esri. No API keys are needed.
- The list has no donor column yet.
- Student numbers: WFP Cambodia beneficiary tracking (Master Tier 1). Two values need checking against the source: 2001-2002 (103,985 boys and 900,852 girls, 90% girls while every other year is close to 50%) and 2027-2028 (41% girls). 2026-2027 and 2027-2028 are marked *Planned*; change the *Status* column if they are actual figures.
