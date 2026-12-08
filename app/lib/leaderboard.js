// ============================================================
//  LEADERBOARD DATA
//  Prize pool: $500, paid down to 5th place.
//
//  Standings come from, in order:
//   1. the Stake export pasted into ./standings.js, if it has rows
//   2. Doug's affiliate Google Sheet, published as CSV (File -> Share ->
//      Publish to web -> that tab -> CSV), via LEADERBOARD_CSV_URL in
//      .env.local and Vercel. Keep it server-only: never NEXT_PUBLIC_.
//   3. the placeholder rows below
// ============================================================

import pastedExport from "./standings";

export const PRIZE_POOL = 500;
export const PRIZES = [250, 120, 70, 40, 20]; // === $500

// how often the sheet is re-read, in seconds
const REFRESH_SECONDS = 300;

// ---- Placeholder standings (only used when no sheet link is set) ----
const PLACEHOLDER = [
  { username: "ra***de",  wagered: 184920 },
  { username: "sl***ng",  wagered: 152340 },
  { username: "bi***tt",  wagered: 141075 },
  { username: "gi***nt",  wagered: 118600 },
  { username: "mo***rd",  wagered: 96450 },
  { username: "tu***ax",  wagered: 84210 },
  { username: "dr***on",  wagered: 71880 },
  { username: "no***mi",  wagered: 60340 },
  { username: "ka***99",  wagered: 52170 },
  { username: "ze***ro",  wagered: 45900 },
  { username: "lu***ky",  wagered: 38240 },
  { username: "ph***nx",  wagered: 31005 },
];

/** Small RFC 4180 CSV parser: quoted fields, "" escapes, CRLF line endings. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** "$1,234.56" -> 1234.56 */
const toNumber = (s) => Number(String(s).replace(/[^0-9.-]/g, "")) || 0;

/** Show only the edges of each player's name: "iamverybadgirl" -> "ia***rl". */
function maskName(name) {
  const n = String(name).trim();
  return n.length <= 4 ? n.slice(0, 1) + "***" : n.slice(0, 2) + "***" + n.slice(-2);
}

/** Stake export or published-sheet CSV -> [{ username, wagered }] */
function rowsFromCsv(text, source) {
  const [header = [], ...body] = parseCsv(text);
  // Compare on letters only, so "User Name", "user_name" and "USERNAME" all
  // match, and by substring, so Stake's "total_wagered_amount (USD)" does too.
  const norm = (h) => String(h).toLowerCase().replace(/[^a-z]/g, "");
  const col = (...needles) => header.findIndex((h) => needles.some((n) => norm(h).includes(n)));
  const iUser = col("username", "user");
  // Rank on Stake's weighted amount, which is what its own leaderboard ranks
  // by: low-edge games count for less than their full bet. The published sheet
  // has no weighted column, so it falls back to plain "Wagered".
  const iWeighted = col("weighted");
  const iWager = iWeighted >= 0 ? iWeighted : col("wagered", "wager");
  // a private sheet answers with a login page, which has none of these columns
  if (iUser < 0 || iWager < 0) {
    throw new Error(
      `${source} has no user/wagered columns - is it published as CSV? Got: ${header.join(", ").slice(0, 120)}`
    );
  }

  return (
    body
      .filter((r) => r[iUser]?.trim())
      .map((r) => ({ username: maskName(r[iUser]), wagered: toNumber(r[iWager]) }))
      // Stake's export lists every referred account, and most have wagered
      // nothing. Leaving them in would hand 4th and 5th place real money, picked
      // arbitrarily out of dozens of rows tied on $0.
      .filter((r) => r.wagered > 0)
  );
}

async function fetchSheetRows(url) {
  const res = await fetch(url, { next: { revalidate: REFRESH_SECONDS } });
  if (!res.ok) throw new Error(`Leaderboard sheet returned HTTP ${res.status}`);
  return rowsFromCsv(await res.text(), "Leaderboard sheet");
}

/**
 * Returns the current standings, ranked and prize-assigned.
 *
 * A failed sheet fetch throws on purpose. During a background refresh Next
 * then keeps serving the last good page, rather than swapping the board for an
 * empty or fake one; on a fresh deploy the build fails loudly instead of
 * shipping wrong numbers.
 */
export async function getLeaderboard() {
  const url = process.env.LEADERBOARD_CSV_URL;
  const rows = pastedExport.trim()
    ? rowsFromCsv(pastedExport, "standings.js")
    : url
      ? await fetchSheetRows(url)
      : PLACEHOLDER;

  return rows
    .slice()
    .sort((a, b) => b.wagered - a.wagered)
    .map((row, i) => ({
      ...row,
      rank: i + 1,
      prize: PRIZES[i] ?? 0,
    }));
}

// ---- Race window -------------------------------------------
// Currently Nov 11 to Dec 11 2026.
// Each race gets its own tab, so when a new one starts: update both dates AND
// point LEADERBOARD_CSV_URL at the new tab's published link.
//
// The countdown, the race label, the rules card and the bonus perk all read
// from here, so these two lines are the only place a race window is set.
export const RACE = {
  start: "2026-11-11T00:00:00Z",
  end: "2026-12-11T00:00:00Z",
};

export function raceEndsAt() {
  return Date.parse(RACE.end);
}

const day = (d) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Nov 11 – Dec 11" */
export const raceLabel = () => `${day(RACE.start)} – ${day(RACE.end)}`;

/** "Dec 11" */
export const raceEndLabel = () => day(RACE.end);

// whole dollars stay clean ("$250"); real wagers keep their cents ("$548.38")
export const fmtMoney = (n) =>
  "$" +
  n.toLocaleString(
    "en-US",
    Number.isInteger(n)
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );
