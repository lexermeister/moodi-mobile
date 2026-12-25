const nearEnd = 48;

/**
 * Whether new messages should keep coming into view after the list moved or changed size.
 * Only moving up, away from the end, counts as reading. A list that grew below the same place does not.
 */
export function followsEnd(following: boolean, { from, top, left }: { from: number; top: number; left: number }) {
  if (left < nearEnd) return true;
  return following && top >= from;
}
