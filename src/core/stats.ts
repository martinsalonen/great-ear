/**
 * Percentage of correct answers, rounded to a whole number.
 * Returns 0 when nothing has been answered yet.
 */
export function accuracy(correct: number, total: number): number {
  if (!Number.isInteger(correct) || !Number.isInteger(total)) {
    throw new RangeError("correct and total must be integers");
  }
  if (correct < 0 || total < 0 || correct > total) {
    throw new RangeError("expected 0 <= correct <= total");
  }
  if (total === 0) return 0;
  return Math.round((correct / total) * 100);
}
