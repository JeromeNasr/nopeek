// On-screen keyboards don't say which key was pressed. They edit the hidden text field instead: a word grows
// letter by letter, a correction rewrites part of it, backspace shortens it. Comparing the field before and
// after turns any such edit into backspaces and characters for the typing engine.

/** Kept in the field at all times, so that backspace always has something to delete (and is noticed). */
export const FIELD_REST = ' '

/** @returns {{ deletions: number, text: string }} what to undo, then what to type */
export function diffField(before, after) {
  let same = 0
  while (same < before.length && same < after.length && before[same] === after[same]) same++
  return { deletions: before.length - same, text: after.slice(same) }
}
