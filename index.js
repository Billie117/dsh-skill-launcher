/**
 * Host half of the Skills launcher bundle.
 *
 * The browser half needs two things the existing `skills/list` Remote does not
 * carry: the winning skill's source/provider (so the page can show where a
 * skill comes from) and a change notification (so an open page follows the
 * live registry). This Host row therefore exposes a small, authenticated,
 * read-only projection of the existing `ctx.skills` registry for the current
 * workspace and Agent preset. It stores nothing and owns no skill data.
 */
export const inject = ['skills']

/** Stable package-private route prefix used by the browser half. */
const ROUTE_BASE = '/api/dsh-skill-launcher/skills'

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  /** @type {Set<import('node:http').ServerResponse>} */
  const streams = new Set()

  const broadcast = () => {
    for (const response of [...streams]) {
      try {
        response.write('event: change\ndata: {}\n\n')
      } catch {
        streams.delete(response)
      }
    }
  }

  ctx.effect(() => ctx.on('skills/change', broadcast), 'skills-launcher: live change notifications')

  ctx.inject(['webServer'], (scope) => {
    const server = scope.webServer ?? scope.get('webServer')
    if (server === undefined) return

    scope.effect(() => {
      const disposeData = server.register({
        kind: 'exact',
        path: ROUTE_BASE,
        auth: 'required',
        resource: async (request) => handleList(ctx, request),
      })
      const disposeEvents = server.register({
        kind: 'exact',
        path: `${ROUTE_BASE}/events`,
        auth: 'required',
        handler: (req, res) => handleEvents(streams, req, res),
      })
      return () => {
        try { disposeData() } catch { /* already removed */ }
        try { disposeEvents() } catch { /* already removed */ }
        for (const response of [...streams]) {
          try { response.end() } catch { /* already closed */ }
        }
        streams.clear()
      }
    }, 'skills-launcher: read-only routes')
  })
}

/**
 * Read the user-invocable skills visible to one workspace + preset view.
 * This mirrors the lookup `SessionSkillCatalog.list` performs, and also keeps
 * the winning summary's `source`, `provider` and file `path`.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {string | undefined} cwd
 * @param {string | undefined} preset
 * @param {AbortSignal | undefined} signal
 */
async function readSkills(ctx, cwd, preset, signal) {
  const presets = ctx.get('agentPresets')
  /** @type {({ key: string } & AsyncDisposable) | undefined} */
  let lease
  if (presets !== undefined && typeof presets.acquireScope === 'function') {
    try {
      lease = await presets.acquireScope(preset === '' ? undefined : preset)
    } catch {
      // An unknown or unusable preset falls back to the global registry, as
      // the Session skill catalog does for a cold Session.
      lease = undefined
    }
  }

  try {
    /** @type {{ cwd?: string, signal?: AbortSignal, scope?: string }} */
    const options = {}
    if (cwd !== undefined && cwd !== '') options.cwd = cwd
    if (signal !== undefined) options.signal = signal
    if (lease !== undefined) options.scope = lease.key

    const snapshot = await ctx.skills.snapshot(options)
    const skills = snapshot.skills
      .filter(skill => skill.invocation === undefined || skill.invocation.userInvocable !== false)
      .map((skill) => {
        const entry = {
          name: skill.name,
          description: skill.description ?? '',
          modelInvocable: skill.invocation === undefined || skill.invocation.modelInvocable !== false,
        }
        if (typeof skill.whenToUse === 'string' && skill.whenToUse !== '') entry.whenToUse = skill.whenToUse
        if (typeof skill.source === 'string' && skill.source !== '') entry.source = skill.source
        if (typeof skill.provider === 'string' && skill.provider !== '') entry.provider = skill.provider
        if (typeof skill.path === 'string' && skill.path !== '') entry.path = skill.path
        return entry
      })

    return { skills, complete: snapshot.complete !== false, scoped: lease !== undefined }
  } finally {
    if (lease !== undefined) {
      try { await lease[Symbol.asyncDispose]() } catch { /* lease already released */ }
    }
  }
}

/**
 * GET /api/.../skills?cwd=<workspace path>&preset=<agent preset>
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Request} request
 * @returns {Promise<Response>}
 */
async function handleList(ctx, request) {
  try {
    const url = new URL(request.url, 'http://dsh.local')
    const requestedCwd = url.searchParams.get('cwd') || undefined
    if (requestedCwd !== undefined) {
      // The page only reads the workspace it is showing. Resolve the directory
      // through the Workspace Registry instead of trusting a client path or
      // reading the removed `Workspace.path` storage member (DSH 0.4).
      const workspaces = ctx.get('workspaceRegistry')
      if (workspaces !== undefined && typeof workspaces.resolveByPath === 'function') {
        let known = false
        try { known = (await workspaces.resolveByPath(requestedCwd)) !== undefined } catch { known = false }
        if (!known) return jsonResponse({ ok: false, error: 'Unknown workspace', skills: [] }, 403)
      }
    }
    const cwd = requestedCwd ?? ctx.get('workingDirectory')?.defaultDirectory ?? undefined
    const preset = url.searchParams.get('preset') || undefined

    const result = await readSkills(ctx, cwd, preset, request.signal)
    return jsonResponse({
      ok: true,
      workspace: cwd ?? null,
      preset: preset ?? null,
      complete: result.complete,
      scoped: result.scoped,
      skills: result.skills,
    }, 200)
  } catch (error) {
    return jsonResponse({ ok: false, error: errorText(error), skills: [] }, 500)
  }
}

/**
 * Server-Sent Events stream announcing `skills/change` invalidations. The
 * page re-reads the same projection after each event; no skill data travels
 * through this channel.
 *
 * @param {Set<import('node:http').ServerResponse>} streams
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
function handleEvents(streams, req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' })
    res.end()
    return
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write('retry: 3000\n\nevent: ready\ndata: {}\n\n')
  streams.add(res)

  let closed = false
  let timer

  const cleanup = () => {
    if (closed) return
    closed = true
    if (timer !== undefined) clearInterval(timer)
    streams.delete(res)
    try { res.end() } catch { /* already closed */ }
  }

  timer = setInterval(() => {
    if (closed) return
    try {
      res.write(': keep-alive\n\n')
    } catch {
      cleanup()
    }
  }, 25_000)
  if (typeof timer.unref === 'function') timer.unref()

  res.on('close', cleanup)
  res.on('error', cleanup)
  req.on('close', cleanup)
}

/**
 * @param {unknown} body
 * @param {number} status
 * @returns {Response}
 */
function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

/**
 * @param {unknown} error
 * @returns {string}
 */
function errorText(error) {
  if (error instanceof Error) return error.message
  return String(error)
}
