// Where the dashboard reads its data from.
//
// Paste the "Publish to web" CSV links of your Google Sheet between the quotes
// (see README, "Update the data with Google Sheets"). Each link looks like
//   https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=0&single=true&output=csv
//
// Leave a link empty ("") to use the copy saved in this repository instead:
//   schools       -> data/schools.json
//   beneficiaries -> data/beneficiaries.csv
// If the Google Sheet cannot be read, the page also falls back to these copies.
window.SFP_CONFIG = {
  schoolsCsv: "",
  beneficiariesCsv: ""
};
