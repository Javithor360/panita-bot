import type { Emblem, ListedPlayer, TextRun } from '../protocol';

/** A part of a player's line: text the fonts draw, or an emblem, drawn as its picture when there is one and as its text otherwise. */
export type Piece = { kind: 'runs'; runs: TextRun[] } | { kind: 'emblem'; emblem: Emblem };

/** How a bot is marked, as the game marks it in chat: it has no rank. */
export const BOT_TAG: TextRun = { text: '[BOT]', color: '#aaaaaa', bold: true };

/** How a player who is AFK is marked: a gray prefix, as the game shows their rank in gray. */
export const AFK_TAG: TextRun = { text: '[AFK]', color: '#aaaaaa' };

/** What the line of a player says when the server gave none: the name they use in chat. */
export const runsOf = (player: ListedPlayer): TextRun[] =>
  player.display && player.display.length > 0 ? player.display : [{ text: player.nickname ?? player.name }];

/**
 * The line with a space between the rank and the name when the server put none: a rank prefix ends where the name begins, and
 * without it the two run together. A line that starts with the name, or already has the space, is left as it is.
 */
export const spacedRuns = (runs: readonly TextRun[], player: ListedPlayer): TextRun[] => {
  const names = [player.nickname, player.name].filter((name): name is string => !!name);
  for (const [index, run] of runs.entries()) {
    const at = Math.min(...names.map(name => run.text.indexOf(name)).filter(position => position >= 0));
    if (!Number.isFinite(at)) continue;
    const before = at > 0 ? run.text.slice(0, at) : runs.slice(0, index).map(previous => previous.text).join('');
    if (before === '' || /\s$/.test(before)) return [...runs];
    if (at === 0) return [...runs.slice(0, index), { text: ' ' }, ...runs.slice(index)];
    return [...runs.slice(0, index), { ...run, text: run.text.slice(0, at) }, { text: ' ' }, { ...run, text: run.text.slice(at) }, ...runs.slice(index + 1)];
  }
  return [...runs];
};

/** The line of a player as the game shows it in chat: the prank level, the bot mark, the AFK mark, the server's line, then the emblems shown. */
export const piecesOf = (player: ListedPlayer): Piece[] => {
  const pieces: Piece[] = [];
  if (player.emblems?.prank) pieces.push({ kind: 'emblem', emblem: player.emblems.prank });
  if (player.bot) pieces.push({ kind: 'runs', runs: [BOT_TAG] });
  if (player.afk) pieces.push({ kind: 'runs', runs: [AFK_TAG] });
  pieces.push({ kind: 'runs', runs: spacedRuns(runsOf(player), player) });
  for (const emblem of player.emblems?.shown ?? []) pieces.push({ kind: 'emblem', emblem });
  return pieces;
};

/** The runs of an emblem drawn as text: its character in its color. */
export const emblemRuns = (emblem: Emblem): TextRun[] => [{ text: emblem.text, color: emblem.color }];

/** The line as plain text, for the answers without a picture. */
export const plainLineOf = (player: ListedPlayer): string =>
  piecesOf(player)
    .map(piece => (piece.kind === 'runs' ? piece.runs : emblemRuns(piece.emblem)).map(run => run.text).join(''))
    .join(' ');
