import { app } from 'electron'
import { ChildProcess, spawn } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'

const BACKEND_PORT = 8765
const BASE = `http://127.0.0.1:${BACKEND_PORT}`
const STARTUP_TIMEOUT_MS = 15_000

let proc: ChildProcess | null = null

function repoRoot(): string {
  // Compiled output: studio/frontend/out/main → 4 levels up to repo root
  return join(__dirname, '..', '..', '..', '..')
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function healthy(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(1000) })
    return res.ok
  } catch {
    return false
  }
}

/**
 * Ask a running backend to end itself (POST /api/shutdown, local only) and wait until the
 * port is free. On Windows the venv's python.exe is only a launcher that starts the real
 * interpreter as a child: killing our process handle leaves that child running, and the next
 * app start would talk to the old backend with the old code (seen 2026-12-29).
 */
async function shutdownRunningBackend(): Promise<void> {
  if (!(await healthy())) return
  console.log('[backend] an older backend is running: asking it to shut down')
  try {
    await fetch(`${BASE}/api/shutdown`, { method: 'POST', signal: AbortSignal.timeout(2000) })
  } catch {
    // it may close the connection while exiting
  }
  for (let i = 0; i < 25 && (await healthy()); i++) await sleep(200)
}

export async function startPythonBackend(): Promise<void> {
  await shutdownRunningBackend()

  let exited = false
  if (app.isPackaged) {
    // Packaged app: the frozen backend (scripts/build_backend.py) in resources/backend,
    // serial logs in the user's app data (the program folder may be read-only).
    const dir = join(process.resourcesPath, 'backend')
    const exe = join(dir, process.platform === 'win32' ? 'treecut-backend.exe' : 'treecut-backend')
    proc = spawn(exe, [], {
      cwd: dir,
      env: { ...process.env, TREECUT_LOG_DIR: join(app.getPath('userData'), 'logs') },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  } else {
    const root = repoRoot()
    const venvPython = process.platform === 'win32'
      ? join(root, '.venv', 'Scripts', 'python.exe')
      : join(root, '.venv', 'bin', 'python')
    const pythonExecutable = existsSync(venvPython) ? venvPython : 'python'
    proc = spawn(pythonExecutable, ['-m', 'studio.backend.main'], {
      cwd: root,
      env: { ...process.env, PYTHONPATH: root },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  }

  proc.stdout?.on('data', (d: Buffer) =>
    console.log('[backend]', d.toString().trim())
  )
  proc.stderr?.on('data', (d: Buffer) =>
    console.error('[backend:err]', d.toString().trim())
  )
  proc.on('exit', code => {
    exited = true
    console.log(`[backend] exited with code ${code}`)
  })

  // Poll until our backend responds to /api/health. If it exited (for example the port was
  // still taken), an answer would come from somewhere else: report the failure instead.
  const start = Date.now()
  while (Date.now() - start < STARTUP_TIMEOUT_MS) {
    if (exited) throw new Error('Python backend exited during start-up')
    if (await healthy()) return
    await sleep(300)
  }
  throw new Error(`Python backend did not start within ${STARTUP_TIMEOUT_MS}ms`)
}

export function stopPythonBackend(): void {
  // Graceful first (also ends the interpreter behind the Windows venv launcher), then kill.
  fetch(`${BASE}/api/shutdown`, { method: 'POST', signal: AbortSignal.timeout(1000) }).catch(() => {})
  if (proc) {
    const p = proc
    proc = null
    setTimeout(() => { try { p.kill() } catch { /* already gone */ } }, 500)
  }
}
