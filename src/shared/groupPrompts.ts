/**
 * What a group session is started with, and the handoff prompts. Pure.
 * Everything here is a short single-line POINTER to files in the group folder, never file contents: the other session reads the
 * file itself (once), so no large text is pasted into a terminal and tokens are only spent where something is actually read.
 */

export type PromptAction = 'brief' | 'implemented' | 'contract' | 'decision' | 'tell' | 'handoff'
export const SELF_ACTIONS: readonly PromptAction[] = ['brief', 'implemented', 'contract', 'decision']
export const OTHER_ACTIONS: readonly PromptAction[] = ['tell', 'handoff']
export const isPromptAction = (v: unknown): v is PromptAction => typeof v === 'string' && [...SELF_ACTIONS, ...OTHER_ACTIONS].includes(v as PromptAction)

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Extra `claude` arguments for a group session: the group folder (and only that) plus a short role pointer. */
export function groupLaunchArgs(dir: string, groupName: string, role: string): string[] {
  const pointer = oneLine(
    `You are the ${role} side of the group "${groupName}". The shared memory for this feature is in ${dir}. ` +
      `Read ${dir}/GROUP.md first, then ${dir}/scope/SCOPE-INDEX.md, and open only the files you need. ` +
      `Follow the one-writer-per-file rules in GROUP.md and never edit scope/.`
  )
  return ['--add-dir', dir, '--append-system-prompt', pointer]
}

export interface PromptInput {
  action: PromptAction
  dir: string
  groupName: string
  /** The session the user is in. */
  fromRole: string
  /** The session the text is for (equals fromRole for the "record" actions). */
  toRole: string
}

/** The text to put in a session's input box. Never sent automatically; the user reviews it and presses Enter. */
export function buildGroupPrompt(i: PromptInput): string {
  const d = i.dir
  switch (i.action) {
    case 'brief':
      return oneLine(
        `Read ${d}/GROUP.md and ${d}/scope/SCOPE-INDEX.md, then open only the scope slices you need and write ${d}/BRIEF.md: goal, roles in scope, decisions already made, open questions (tag [UNKNOWN]) and acceptance criteria. ` +
          `Keep it to one page, point at scope slices instead of copying them, and add what I told you in this session that the scope does not say.`
      )
    case 'implemented':
      return oneLine(
        `Update ${d}/IMPLEMENTED.md with the design as implemented in this repo: screens and routes, fields with their types, limits and validation rules, states, and the exact messages shown. ` +
          `Be exact, because the other side must match it. Then add one line to ${d}/LOG.md starting with [${i.fromRole}] saying what changed.`
      )
    case 'contract':
      return oneLine(
        `Update ${d}/CONTRACT.md with the API as built: endpoints, who can call each one, request and response examples copied from real responses, and error shapes. ` +
          `Then add one line to ${d}/LOG.md starting with [${i.fromRole}] saying what changed.`
      )
    case 'decision':
      return oneLine(
        `Write an ADR for the architecture decision we just made into ${d}/decisions/ as NNN-short-title.md using the next free number (see ${d}/decisions/README.md): Status, Context, Decision, Consequences. Keep it short.`
      )
    case 'tell':
      return oneLine(
        `Read ${d}/GROUP.md, then ${d}/BRIEF.md, and ${d}/IMPLEMENTED.md and ${d}/CONTRACT.md if they have content. You are the ${i.toRole} side. ` +
          `Plan your side so it matches what the ${i.fromRole} side has built or decided, and ask me before changing anything.`
      )
    case 'handoff':
      return oneLine(
        `The ${i.fromRole} side has finished something. Read the latest entries in ${d}/LOG.md, then ${d}/CONTRACT.md and ${d}/IMPLEMENTED.md, and update your side (${i.toRole}) to match. ` +
          `Ask me before large changes, and add a line to LOG.md starting with [${i.toRole}] when you are done.`
      )
  }
}
