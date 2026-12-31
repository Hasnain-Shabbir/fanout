import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FLOW_SCHEMA, FLOW_SYSTEM } from '../../shared/flows'
import { limited } from '../proc/limiter'
import { userShell } from '../tools/resolve'

/** No tools, no customisations (CLAUDE.md, hooks, MCP) and no saved session: the input is someone's code. */
const ARGS = ['-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json', '--model', 'sonnet', '--system-prompt', FLOW_SYSTEM, '--json-schema', FLOW_SCHEMA]

/** One `claude -p` run, in an empty folder, with the prompt on stdin. Returns its output. */
export async function askForFlows(bin: string, prompt: string, configDir: string | undefined): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'fanout-flows-'))
  const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir }
  try {
    return await limited(
      () =>
        new Promise<string>((res, rej) => {
          const child = execFile(userShell(), ['-l', '-i', '-c', 'exec "$@"', 'sh', bin, ...ARGS], { cwd, env, timeout: 180_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) =>
            err && !stdout ? rej(new Error(stderr.trim().split('\n').pop()?.slice(0, 300) || 'Claude did not answer (is it signed in and up to date?)')) : res(stdout)
          )
          child.stdin?.on('error', () => {}) // a claude that exits early closes the pipe; the exit reports why
          child.stdin?.end(prompt)
        })
    )
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
