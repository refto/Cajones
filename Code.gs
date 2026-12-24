/** @OnlyCurrentDoc */ // Google only lets this script touch this one spreadsheet.

// Lets the Catan site add games to this spreadsheet.
// In the sheet: Extensions > Apps Script, paste this in, then
// Deploy > New deployment > Web app, run as "Me", access "Anyone".

const TAB = 'Sheet1';
const FIRST = 2; // column B, the first player. Players run to the divider before the totals.

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const msg = JSON.parse(e.postData.contents);
    return reply(msg.undo ? undo(String(msg.undo)) : add(String(msg.id), msg.scores));
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return reply({ ok: true }); }

function add(id, scores) {
  const props = PropertiesService.getScriptProperties();
  const log = JSON.parse(props.getProperty('log') || '[]');
  const seen = log.find(g => g.id === id);
  if (seen) return { ok: true, row: seen.row }; // a retry of a game already written

  const sheet = SpreadsheetApp.getActive().getSheetByName(TAB);
  const played = Object.keys(scores || {});
  if (played.length < 2 || played.length > 10) throw new Error('A game needs 2 to 10 players');
  played.forEach(name => {
    const s = scores[name];
    if (!/^[\p{L}\p{N}][\p{L}\p{N} .'-]{0,19}$/u.test(name)) throw new Error('That name will not work');
    if (typeof s !== 'number' || !(s >= 0 && s <= 30)) throw new Error('Bad score for ' + name);
  });
  // Somebody new gets their own column straight after the last player.
  let names = players(sheet);
  played.filter(n => names.indexOf(n) < 0).forEach(n => {
    if (names.length >= 40) throw new Error('No room for more players');
    const col = FIRST + names.length;
    sheet.insertColumnBefore(col);
    sheet.getRange(1, col).setValue(n);
    names.push(n);
  });

  // The row after the last one that has a score, skipping any row with a note in it.
  const cells = sheet.getRange(2, FIRST, sheet.getMaxRows() - 1, names.length).getValues();
  let last = -1;
  cells.forEach((r, i) => { if (r.some(v => typeof v === 'number')) last = i; });
  let next = last + 1;
  while (next < cells.length && cells[next].some(v => v !== '')) next++;
  const row = next + 2;
  if (row > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());

  played.forEach(name => sheet.getRange(row, FIRST + names.indexOf(name)).setValue(scores[name]));
  SpreadsheetApp.flush();
  log.push({ id: id, row: row, scores: scores });
  props.setProperty('log', JSON.stringify(log.slice(-20)));
  return { ok: true, row: row };
}

// Clears a game only if this script wrote it and nobody has changed it since.
function undo(id) {
  const props = PropertiesService.getScriptProperties();
  const log = JSON.parse(props.getProperty('log') || '[]');
  const game = log.find(g => g.id === id);
  if (!game) return { ok: false, error: 'That game is not one the site added recently' };
  const sheet = SpreadsheetApp.getActive().getSheetByName(TAB);
  const names = players(sheet);
  const cells = Object.keys(game.scores).map(n => [sheet.getRange(game.row, FIRST + names.indexOf(n)), game.scores[n]]);
  if (cells.some(c => c[0].getValue() !== c[1])) return { ok: false, error: 'That row has been edited in the sheet' };
  cells.forEach(c => c[0].clearContent());
  props.setProperty('log', JSON.stringify(log.filter(g => g.id !== id)));
  return { ok: true };
}

function players(sheet) {
  const row = sheet.getRange(1, FIRST, 1, Math.max(1, sheet.getLastColumn() - 1)).getValues()[0].map(v => String(v).trim());
  // They end at the divider: a blank or "Column 1" heading, or a name showing up again in the totals.
  const end = row.findIndex((v, i) => !v || /^column \d+$/i.test(v) || row.indexOf(v) < i);
  return end < 0 ? row : row.slice(0, end);
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
