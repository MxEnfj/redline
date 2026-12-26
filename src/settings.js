/** What the gear edits, with the values used until you change them. */
export const SETTINGS = {
  dayEnd: 120, // minutes after midnight: 02:00. The forecast's sleep time and the minimums' deadline.
}

/** Stored rows ({ key, value }) on top of the defaults. */
export const readSettings = (rows) => ({ ...SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) })
