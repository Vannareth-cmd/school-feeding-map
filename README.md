# School Feeding Map

An interactive map of the schools in Cambodia's School Feeding Programme (WFP and MoEYS), covering school years 1999-2000 to 2027-2028. Visitors don't need any GIS skills. They can:

- pick a school year on the timeline, or press **Play** to watch the programme change year by year;
- filter by implementer (WFP / MoEYS), province and district, or search by school name or EMIS code;
- click a school to see its details and its programme history;
- browse, sort and **download the school list** as CSV;
- **print the map** on A4 or A3 (landscape or portrait), with title, legend, north arrow, scale bar and locator map, or save it as a PDF;
- see **how many students were reached**: a schoolyard of boy and girl figures for the chosen year, and a boys-and-girls chart for every year;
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

## Updating the data: edit the Google Sheet, nothing else

The dashboard reads the Google Sheet **WFP_VAM_SF_school list 1999-2028_sharing** every time someone opens it:
- tab **School_list**: one row per school per school year (the original WFP VAM columns);
- tab **Beneficiary**: one row per school year (`Year, Total Beneficiary, Total Beneficiary - Male, Total Beneficiary - Female`).

### One-time setting
In the sheet, click **Share**, and under *General access* choose **Anyone with the link**, role **Viewer**. That is all; there is nothing to publish and no Python to run. (Anyone with the link can then read the sheet, so keep private information out of it.)

### Every year
1. In **School_list**, add one row for every school in the new school year, with the same columns (`SY` like `2028-2029`, `School Under` WFP or MoEYS, `School UID`, names, `Lat`, `Long`, ...). Copying last year's rows and changing `SY` is the quickest way.
2. In **Beneficiary**, add one row for the new year with the totals for boys and girls.
3. Open the dashboard. The new year appears on the timeline, the map, the schoolyard and the boys-and-girls chart within a few minutes (Google refreshes its copy of the sheet every few minutes). Titles such as "1999-2028" update by themselves.

Good habits in the sheet: keep the column names in the first row unchanged, don't merge cells, and format `School code (EMIS)` and `SY` as **Format > Number > Plain text**. Data validation for `School Under` (WFP / MoEYS), `Lat` (10 to 15) and `Long` (102 to 108) prevents most mistakes.

### What the page checks for you
A school listed twice in the same year is counted once; a broken coordinate is replaced by the average of the other schools in its commune (shown with ≈); the EMIS leading zero is restored; rows with an unreadable year or implementer are skipped. Press F12 and open the console to see how many rows were read, fixed or skipped.

### Backup copy
If the sheet cannot be read (sharing changed, Google down), the page shows the copies in `data/` and says so in the footer. A GitHub Action (**Actions > Refresh saved data from Google Sheet**) updates those copies from the sheet on the 1st of every month; press **Run workflow** to update them right away after a big change.

### Optional: students per school
If one day you have students per school, add `Boys` and `Girls` columns to **School_list**. For the years where they are filled, the student numbers follow the province, district and implementer filters, and each school's pop-up shows its students.

## Files
| Path | What it is |
|---|---|
| `index.html` | The page |
| `config.js` | Which Google Sheet and tabs to read |
| `assets/data.js` | Reads and cleans the Google Sheet or saved data |
| `assets/style.css`, `assets/app.js` | Layout and behaviour |
| `assets/i18n.js` | All interface text in English and Khmer. Edit the Khmer wording here |
| `data/schools.json`, `data/beneficiaries.csv` | Backup copies of the sheet, refreshed monthly by `.github/workflows/refresh-data.yml` |
| `data/provinces.geojson` | Province boundaries with Khmer names |
| `tools/` | `refresh_saved_copy.js` (used by the monthly Action) and the older Python scripts |

## Data notes
- Source: WFP Cambodia VAM school feeding school list, 1999-2000 to 2027-2028.
- 5 duplicate rows (same school in the same year) were removed.
- 19 schools had a broken longitude. They are shown at the average position of their commune and marked ≈.
- EMIS codes are shown with 11 digits; the leading zero lost in Excel was restored (e.g. 01090602013).
- Province boundaries: [geoBoundaries](https://www.geoboundaries.org) (CC BY 4.0). Basemaps: Esri World Light Gray Canvas, © OpenStreetMap contributors; satellite imagery © Esri. No API keys are needed.
- The list has no donor column yet.
- Student numbers: WFP Cambodia beneficiary tracking (sheet tab *Beneficiary*), national totals per school year.
