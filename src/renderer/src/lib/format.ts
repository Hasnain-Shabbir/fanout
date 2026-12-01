/** 113380 -> "113k", 1250000 -> "1.3M", 604 -> "604". */
export const fmtTok = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

/** One decimal like /context prints it: 72900 -> "72.9k", 1000000 -> "1m", 604 -> "604". */
export const fmtTokPrecise = (n: number): string => {
  const trim = (x: number) => x.toFixed(1).replace(/\.0$/, '')
  return n >= 1_000_000 ? `${trim(n / 1_000_000)}m` : n >= 1000 ? `${trim(n / 1000)}k` : String(n)
}

/** `claude /context` lists tools that are only available on demand as "... (deferred)"; they are not loaded into the context. */
export const isDeferred = (name: string): boolean => /\(deferred\)$/.test(name)
