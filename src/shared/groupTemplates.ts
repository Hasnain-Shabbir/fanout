/**
 * Starter files for a group folder. Kept short on purpose: GROUP.md is what every session in the group reads first, so every
 * line costs tokens in every session. The other files are living documents the sessions fill in.
 */
import type { Group } from './types'

export const GROUP_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

export function slugifyGroupName(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return s || 'group'
}

/** First free slug: `auth`, `auth-2`, `auth-3`... */
export function uniqueSlug(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = slugifyGroupName(name)
  if (!used.has(base)) return base
  for (let i = 2; i < 1000; i++) {
    const s = `${base.slice(0, 36)}-${i}`
    if (!used.has(s)) return s
  }
  throw new Error('Too many groups with that name')
}

export interface RoleLine {
  role: string
  label: string // project / worktree label
  path: string
}

export function groupDoc(g: Pick<Group, 'name'>, roles: RoleLine[]): string {
  return `# Group: ${g.name}

One feature, worked on in several repos at once. This folder is the shared memory of that work. It is outside every repo and is never committed; only the ADRs in \`decisions/\` are meant to be kept.

## Who is who
${roles.map((r) => `- **${r.role}**: ${r.label} (\`${r.path}\`)`).join('\n') || '- (no members)'}

## Files (read only what you need)
- \`scope/SCOPE-INDEX.md\`: the client's requirements for this feature, copied word for word. **Read the index first**, then open only the slices relevant to your side. Never edit \`scope/\`.
- \`BRIEF.md\`: one page: goal, roles in scope, decisions already made, open questions, acceptance criteria. Keep it short.
- \`IMPLEMENTED.md\`: the design **as implemented** (screens, routes, fields, validation rules, states, messages). Written by the frontend; the backend must match it.
- \`CONTRACT.md\`: the API contract (endpoints, request and response examples, errors). Written by the backend; the frontend builds against it.
- \`decisions/\`: one short ADR per architecture decision (\`NNN-title.md\`: Context, Decision, Consequences).
- \`LOG.md\`: short handoff notes, newest last, each line starting with the role in brackets.

## Rules
1. One writer per file: frontend owns \`IMPLEMENTED.md\`, backend owns \`CONTRACT.md\`, either may update \`BRIEF.md\` when the user asks. Everything else goes in \`LOG.md\` (append only).
2. Keep files short. Link instead of repeating. Put long reference material in its own file and point to it.
3. When the user asks you to record something, write it to the right file here, then say which file you changed so the other side can be told.
4. Do not copy scope text into other files; point at \`scope/\` slices instead.
5. Mark anything the scope does not say as \`[UNKNOWN]\` and anything you assumed as \`[INFERRED]\`.
`
}

export const BRIEF_TEMPLATE = `# Brief

> One page. Written from the scope in \`scope/\` and from what the user told you. Update it when decisions change.

## Goal
_What this feature must achieve, in two or three sentences._

## Roles in scope
_Which roles use it, and what each can do._

## Decisions already made
_Short bullets; link to \`decisions/\` for the reasoning._

## Open questions
_Things the scope does not answer. Tag with [UNKNOWN]._

## Acceptance criteria
- [ ] _..._
`

export const IMPLEMENTED_TEMPLATE = `# Implemented design (frontend)

> Written by the frontend from the Figma design and the code as built. The backend matches this, so be exact about fields, limits and messages.

## Screens and routes
| Screen | Route | Roles |
|---|---|---|

## Fields and validation
_Per form: field, type, required, limits, error message._

## States
_Loading, empty, error, success, disabled: what the user sees._

## Open points for the backend
_Anything the screen needs from the API that is not in CONTRACT.md yet._
`

export const CONTRACT_TEMPLATE = `# API contract (backend)

> Written by the backend. The frontend builds against this. Keep examples real (copy from a working response).

## Conventions
_Base path, auth header, error shape, pagination._

## Endpoints
### \`METHOD /path\`
- Who can call it:
- Request:
- Response (example):
- Errors:

## Changes since the frontend last read this
_Newest first, one line each._
`

export const LOG_TEMPLATE = `# Log

> Short handoff notes, newest last. Start each line with the role: \`[FE]\`, \`[BE]\`. Archive old entries to \`LOG-archive.md\` when this passes about 100 lines.
`

export const ADR_README = `# Architecture decisions

One file per decision, named \`NNN-short-title.md\`:

\`\`\`
# NNN Title
Status: proposed | accepted | superseded by NNN
## Context
Why this came up.
## Decision
What we decided.
## Consequences
What it costs or constrains.
\`\`\`

These are the only files from a group that are kept when the feature is done.
`
