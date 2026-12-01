import data from './materialIcons.generated.json'

/** Which Material Icon Theme SVG (file stem) to show for a file or folder. Pure; the generated JSON comes from scripts/gen-material-icons.mjs. */
type Table = Record<string, string>
const T = data as unknown as {
  file: string
  folder: string
  folderExpanded: string
  fileExtensions: Table
  fileNames: Table
  folderNames: Table
  folderNamesExpanded: Table
  light: { fileExtensions: Table; fileNames: Table; folderNames: Table; folderNamesExpanded: Table }
}

const own = (t: Table, k: string): string | undefined => (Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined)

export function fileIconStem(name: string, light = false): string {
  const lower = name.toLowerCase()
  if (light) {
    const l = own(T.light.fileNames, lower)
    if (l) return l
  }
  const byName = own(T.fileNames, lower)
  if (byName) return byName
  // "a.test.ts": try the longest extension first ("test.ts"), then "ts".
  const parts = lower.split('.')
  for (let i = 1; i < parts.length; i++) {
    const ext = parts.slice(i).join('.')
    const hit = (light ? own(T.light.fileExtensions, ext) : undefined) ?? own(T.fileExtensions, ext)
    if (hit) return hit
  }
  return T.file
}

export function folderIconStem(name: string, open: boolean, light = false): string {
  const lower = name.toLowerCase()
  const pick = (t: Table, lt: Table) => (light ? own(lt, lower) : undefined) ?? own(t, lower)
  const hit = open ? pick(T.folderNamesExpanded, T.light.folderNamesExpanded) : pick(T.folderNames, T.light.folderNames)
  return hit ?? (open ? T.folderExpanded : T.folder)
}
