export interface DiagnosticsInfo {
  appVersion: string
  electron: string
  chrome: string
  node: string
  arch: string
  macos: string
}

/** Plain-text block for bug reports. Versions only: no paths, project names, settings or terminal text. */
export function diagnosticsText(i: DiagnosticsInfo): string {
  return [
    `Fanout ${i.appVersion} (${i.arch})`,
    `macOS ${i.macos}`,
    `Electron ${i.electron}, Chromium ${i.chrome}, Node ${i.node}`
  ].join('\n')
}
