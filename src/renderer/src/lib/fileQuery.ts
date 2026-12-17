/** "Go to file" query: `app.ts:42` (or `app.ts:42:7`) = search `app.ts`, open at line 42. Pure. */
export function parseFileQuery(q: string): { text: string; line?: number } {
  const m = /^(.*?):(\d{1,7})(?::\d{1,5})?\s*$/.exec(q.trim())
  if (!m || !m[1]) return { text: q.trim() }
  const line = Number(m[2])
  return line > 0 ? { text: m[1], line } : { text: m[1] }
}

/** Name first, then folder: so `app` ranks `src/app.ts` by its file name, like VS Code. */
export const fileSearchText = (path: string): string => {
  const i = path.lastIndexOf('/')
  return i < 0 ? path : `${path.slice(i + 1)} ${path.slice(0, i)}`
}
