// Where the dashboard reads its data from.
//
// The Google Sheet "WFP_VAM_SF_school list 1999-2028_sharing", with two tabs:
//   School_list  - one row per school per school year
//   Beneficiary  - one row per school year: Year, Total Beneficiary, ... Male, ... Female
// The sheet must be shared as "Anyone with the link: Viewer" (see README).
// If you move the data to another sheet or tab, change the IDs below.
//   sheetId: the long code in the sheet's address, between /d/ and /edit
//   ...Gid:  the number after "gid=" in the address when that tab is open
//
// If the sheet cannot be read, the page uses the copies saved in data/.
window.SFP_CONFIG = {
  sheetId: "19HL4vfNhFz9qHgOlHKBGL_95O-wqUNAM0q0jh-dPNK0",
  schoolsGid: "287043828",
  beneficiariesGid: "757955683"
};
