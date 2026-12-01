// Regenerates src/renderer/src/lib/materialIcons.generated.json from the material-icon-theme package (MIT, devDependency).
// The JSON maps file extensions, file names and folder names to the stem of an SVG in that package's icons/ folder.
import { existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { generateManifest } = require('material-icon-theme')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iconsDir = join(root, 'node_modules/material-icon-theme/icons')
const man = generateManifest()

const stem = (id) => {
  const def = man.iconDefinitions[id]
  if (!def) throw new Error(`no icon definition for ${id}`)
  const name = def.iconPath.split('/').pop().replace(/\.svg$/, '')
  if (!existsSync(join(iconsDir, `${name}.svg`))) throw new Error(`missing svg for ${id}: ${name}`)
  return name
}
const conv = (m = {}) => Object.fromEntries(Object.entries(m).map(([k, id]) => [k, stem(id)]))

const out = {
  file: stem(man.file),
  folder: stem(man.folder),
  folderExpanded: stem(man.folderExpanded),
  fileExtensions: conv(man.fileExtensions),
  fileNames: conv(man.fileNames),
  folderNames: conv(man.folderNames),
  folderNamesExpanded: conv(man.folderNamesExpanded),
  light: {
    fileExtensions: conv(man.light?.fileExtensions),
    fileNames: conv(man.light?.fileNames),
    folderNames: conv(man.light?.folderNames),
    folderNamesExpanded: conv(man.light?.folderNamesExpanded)
  }
}
const target = join(root, 'src/renderer/src/lib/materialIcons.generated.json')
writeFileSync(target, JSON.stringify(out))
console.log(`wrote ${target}: ${Object.keys(out.fileExtensions).length} extensions, ${Object.keys(out.fileNames).length} file names, ${Object.keys(out.folderNames).length} folder names`)
