/**
 * How many answer tiles go in a row, for a number of answers: at most four,
 * and as even as the rows can be, so five answers are three and two rather
 * than four and one stretched across the page. The last row's tiles widen
 * to fill it.
 */
export const MAX_COLUMNS = 4;

export function answerColumns(answers: number): number {
  if (answers <= 0) return 1;
  const rows = Math.ceil(answers / MAX_COLUMNS);
  return Math.ceil(answers / rows);
}
