/* global window, document, EventSource, fetch */
/**
 * Client half of the Skills launcher bundle.
 *
 * Registers one left-sidebar entry and one main-area page through the live
 * slot system. The page reads the existing DSH skill registry (through the
 * Host half's read-only route, falling back to the existing `skills/list`
 * Remote), follows the current Session's workspace and Agent preset, and
 * launches a skill into a brand-new Session in that workspace.
 */
window.__ModuleLoader__.load({
  id: '@billie117/dsh-skill-launcher',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React
    const h = React.createElement

    const NS = 'dshSkillLauncher'
    const PACKAGE_NAME = '@billie117/dsh-skill-launcher'
    const PANEL_ID = PACKAGE_NAME + ':skills'
    const DATA_PATH = '/api/dsh-skill-launcher/skills'
    const POLL_MS = 3000

    // zh is the key-set source of truth; every other built-in locale falls back to en.
    const zh = {
      panel: '技能',
      title: '技能',
      intro: '浏览当前工作区可用的全部技能，点击任意一个即可在新会话中调用它。',
      refresh: '刷新',
      refreshAria: '刷新技能列表',
      workspace: '当前工作区',
      availableSkills: '可用技能：',
      source: '来源：{value}',
      noDescription: '暂无简介。',
      useSkill: '在新会话中使用',
      opening: '正在打开…',
      loading: '正在读取技能…',
      retry: '重试',
      loadFailed: '无法读取技能列表。',
      actionFailed: '无法使用该技能。',
      conversationUnavailable: '新会话尚未就绪，无法执行技能。',
      emptyTitle: '当前工作区还没有可用的技能',
      emptyHint: '把 SKILL.md 放进工作区的 .dsh/skills/<技能名>/ 目录后，它会自动出现在这里。',
      noWorkspaceTitle: '还没有可用的工作区',
      noWorkspaceHint: '请先在左侧新建或打开一个工作区，再回来查看这里的技能。',
      footnote: '点击技能会在当前工作区新建会话，并把 /技能名 作为首条消息发送，让 Agent 立即执行该技能。',
      incomplete: '部分技能来源没有完成读取，列表可能不完整。',
      userOnly: '仅手动调用',
      sourceBundled: '内置',
      sourceProjectDsh: '项目 · .dsh',
      sourceProjectAgents: '项目 · .agents',
      sourceUserDsh: '用户 · .dsh',
      sourceUserAgents: '用户 · .agents',
      sourceCustom: '自定义目录',
      sourceRuntime: '运行时注册',
      sourceUnknown: '未标注来源',
    }

    const en = {
      panel: 'Skills',
      title: 'Skills',
      intro: 'Browse every skill available in the current workspace. Choose one to use it in a new session.',
      refresh: 'Refresh',
      refreshAria: 'Refresh the skill list',
      workspace: 'Workspace',
      availableSkills: 'Available skills:',
      source: 'Source: {value}',
      noDescription: 'No description provided.',
      useSkill: 'Use in new session',
      opening: 'Opening…',
      loading: 'Loading skills…',
      retry: 'Retry',
      loadFailed: 'Could not load the skill list.',
      actionFailed: 'Could not use this skill.',
      conversationUnavailable: 'The new session did not become ready.',
      emptyTitle: 'No skills are available in this workspace yet',
      emptyHint: 'Add a SKILL.md under .dsh/skills/<skill-name>/ in this workspace and it will appear here automatically.',
      noWorkspaceTitle: 'No workspace available yet',
      noWorkspaceHint: 'Create or open a workspace in the left sidebar, then come back to see its skills.',
      footnote: 'Choosing a skill starts a new session in the current workspace and sends /<skill-name> as its first message so the agent runs that skill immediately.',
      incomplete: 'Some skill sources could not be read completely; the list may be incomplete.',
      userOnly: 'Manual invocation only',
      sourceBundled: 'Bundled',
      sourceProjectDsh: 'Project · .dsh',
      sourceProjectAgents: 'Project · .agents',
      sourceUserDsh: 'User · .dsh',
      sourceUserAgents: 'User · .agents',
      sourceCustom: 'Custom directory',
      sourceRuntime: 'Registered at runtime',
      sourceUnknown: 'Source not reported',
    }

    const dictionaries = { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en }

    const CSS = `
.dsh-sla-page { box-sizing: border-box; height: 100%; overflow-y: auto; color: var(--dsw-alias-label-primary); padding: 28px clamp(20px, 4vw, 48px) 48px; }
.dsh-sla-page *, .dsh-sla-page *::before, .dsh-sla-page *::after { box-sizing: border-box; }
.dsh-sla-inner { width: 100%; max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
.dsh-sla-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.dsh-sla-heading { min-width: 0; }
.dsh-sla-title { margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; }
.dsh-sla-intro { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.dsh-sla-refresh { display: inline-flex; flex: none; align-items: center; gap: 6px; min-height: 30px; padding: 4px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; line-height: 18px; cursor: pointer; }
.dsh-sla-refresh:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.dsh-sla-refresh:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-sla-refresh:disabled { cursor: default; opacity: .7; }
.dsh-sla-context { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-height: 26px; font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsh-sla-context-label { font-weight: 500; }
.dsh-sla-workspace { color: var(--dsw-alias-label-primary); font-weight: 500; font-size: 13px; }
.dsh-sla-cwd { min-width: 0; max-width: min(100%, 560px); padding: 0 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: 11.5px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sla-count { margin-left: auto; white-space: nowrap; }
.dsh-sla-error { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 10px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-state-error-primary); font-size: 13px; line-height: 20px; }
.dsh-sla-error-text { min-width: 0; overflow-wrap: anywhere; }
.dsh-sla-note { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-warn-primary); }
.dsh-sla-panel { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 40px 20px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 12px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.dsh-sla-panel strong { font-size: 14px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dsh-sla-panel-error { border-style: solid; border-color: var(--dsw-alias-state-error-primary); }
.dsh-sla-panel-error strong { color: var(--dsw-alias-state-error-primary); }
.dsh-sla-spinner { display: inline-block; width: 16px; height: 16px; flex: none; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: dsh-sla-spin .8s linear infinite; }
.dsh-sla-spin { animation: dsh-sla-spin .8s linear infinite; }
@keyframes dsh-sla-spin { to { transform: rotate(360deg); } }
.dsh-sla-retry { display: inline-flex; align-items: center; min-height: 28px; margin-top: 4px; padding: 3px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; line-height: 18px; cursor: pointer; }
.dsh-sla-retry:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-sla-retry:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-sla-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.dsh-sla-item { min-width: 0; }
.dsh-sla-card { display: flex; align-items: center; gap: 16px; width: 100%; margin: 0; padding: 14px 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dsh-sla-card:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.dsh-sla-card:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-sla-card:disabled { cursor: default; opacity: .55; }
.dsh-sla-card[aria-busy='true'] { opacity: 1; border-color: var(--dsw-alias-brand-primary); }
.dsh-sla-card-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dsh-sla-name-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.dsh-sla-name { font-size: 14px; font-weight: 600; line-height: 20px; overflow-wrap: anywhere; }
.dsh-sla-tag { flex: none; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 400; line-height: 18px; white-space: nowrap; }
.dsh-sla-desc { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dsh-sla-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 10px; min-width: 0; margin-top: 2px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsh-sla-source { display: inline-flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-primary); font-weight: 500; white-space: nowrap; }
.dsh-sla-source-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-success-primary); opacity: .9; }
.dsh-sla-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: 11.5px; }
.dsh-sla-cta { flex: none; color: var(--dsw-alias-brand-primary); font-size: 12.5px; font-weight: 500; line-height: 18px; white-space: nowrap; }
.dsh-sla-footnote { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
@media (max-width: 640px) {
  .dsh-sla-page { padding: 20px 16px 32px; }
  .dsh-sla-head { flex-direction: column; gap: 10px; }
  .dsh-sla-cta { display: none; }
  .dsh-sla-card { gap: 10px; padding: 12px 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-sla-spinner, .dsh-sla-spin { animation: none; }
}
`

    /** The sidebar's own button supplies the active state and color; this is only the glyph. */
    function SkillEntryIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size || 18,
        height: size || 18,
        fill: 'none',
        'aria-hidden': true,
        style: { display: 'block' },
      },
      h('path', {
        d: 'M10.5 3.5c.7 4.5 2.05 5.85 6.55 6.55-4.5.7-5.85 2.05-6.55 6.55-.7-4.5-2.05-5.85-6.55-6.55C8.45 9.35 9.8 8 10.5 3.5Z',
        fill: 'currentColor',
      }),
      h('path', {
        d: 'M17.9 14c.3 1.95.85 2.5 2.8 2.8-1.95.3-2.5.85-2.8 2.8-.3-1.95-.85-2.5-2.8-2.8 1.95-.3 2.5-.85 2.8-2.8Z',
        fill: 'currentColor',
        opacity: 0.72,
      }))
    }

    function RefreshGlyph({ spinning }) {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: 14,
        height: 14,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        className: spinning ? 'dsh-sla-spin' : undefined,
        style: { flex: 'none' },
      },
      h('polyline', { points: '23 4 23 10 17 10' }),
      h('path', { d: 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10' }))
    }

    function basenameOf(path) {
      if (typeof path !== 'string' || path === '') return ''
      const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/)
      return parts[parts.length - 1] || path
    }

    /**
     * Resolve the workspace and preset view the page reads and launches in.
     * The current Session (the one `mainView` retains) owns the workspace;
     * without one, use the most recently active workspace, the same fallback
     * the sidebar's New Session action uses.
     */
    function resolveWorkspaceContext(sessions, workspaces, sessionId) {
      const items = workspaces && Array.isArray(workspaces.items) ? workspaces.items : []
      const byId = sessions && sessions.byId ? sessions.byId : {}
      const summary = sessionId !== undefined ? byId[sessionId] : undefined
      let workspace = sessionId !== undefined
        ? items.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
        : undefined
      if (workspace === undefined && summary && typeof summary.cwd === 'string') {
        workspace = items.find(item => item.path === summary.cwd)
      }
      const preset = summary && summary.projectionValues && typeof summary.projectionValues.agentPreset === 'string'
        ? summary.projectionValues.agentPreset
        : undefined
      if (workspace !== undefined) {
        return {
          workspaceId: workspace.workspaceId,
          cwd: workspace.path || (summary && summary.cwd) || undefined,
          agentPreset: preset,
          label: workspace.title || basenameOf(workspace.path),
        }
      }
      let recent
      let latestTime = -Infinity
      for (const candidate of items) {
        let latest = -Infinity
        for (const id of Array.isArray(candidate.sessionIds) ? candidate.sessionIds : []) {
          const row = byId[id]
          if (row && typeof row.updatedAt === 'number') latest = Math.max(latest, row.updatedAt)
        }
        if (latest === -Infinity) {
          const createdAt = Date.parse(candidate.createdAt || '')
          if (!Number.isNaN(createdAt)) latest = createdAt
        }
        if (latest > latestTime) {
          latestTime = latest
          recent = candidate
        }
      }
      if (recent !== undefined) {
        return {
          workspaceId: recent.workspaceId,
          cwd: recent.path,
          agentPreset: undefined,
          label: recent.title || basenameOf(recent.path),
        }
      }
      if (summary && typeof summary.cwd === 'string' && summary.cwd !== '') {
        return { cwd: summary.cwd, agentPreset: preset, label: basenameOf(summary.cwd) }
      }
      return { cwd: undefined, agentPreset: undefined, label: '' }
    }

    function sourceLabelOf(skill, t) {
      switch (skill.source) {
        case 'bundled': return t('sourceBundled')
        case 'project-dsh': return t('sourceProjectDsh')
        case 'project-agents': return t('sourceProjectAgents')
        case 'user-dsh': return t('sourceUserDsh')
        case 'user-agents': return t('sourceUserAgents')
        case 'custom': return t('sourceCustom')
        case 'runtime': return t('sourceRuntime')
        default:
          return typeof skill.source === 'string' && skill.source !== '' ? skill.source : t('sourceUnknown')
      }
    }

    function errorMessage(error) {
      if (error instanceof Error && typeof error.message === 'string' && error.message !== '') return error.message
      return String(error)
    }

    function normalizeRemoteSkill(entry) {
      return {
        name: entry.name,
        description: typeof entry.description === 'string' ? entry.description : '',
        ...(typeof entry.whenToUse === 'string' ? { whenToUse: entry.whenToUse } : {}),
        ...(typeof entry.path === 'string' ? { path: entry.path } : {}),
        modelInvocable: entry.modelInvocable !== false,
      }
    }

    function createSkillsPage(ctx) {
      const sessions = ctx.sessions
      const workspaces = ctx.workspaces
      const currentSource = ctx.uiSession && ctx.uiSession.adapter ? ctx.uiSession.adapter.current : undefined

      const subscribeSessions = listener => sessions.list.subscribe(listener)
      const getSessions = () => sessions.list.getSnapshot()
      const subscribeWorkspaces = listener => workspaces.list.subscribe(listener)
      const getWorkspaces = () => workspaces.list.getSnapshot()
      const subscribeCurrent = currentSource
        ? listener => currentSource.subscribe(listener)
        : () => () => {}
      const getCurrent = currentSource ? () => currentSource.getSnapshot() : () => null

      async function requestHttp(context, signal) {
        if (typeof fetch !== 'function' || typeof window === 'undefined') {
          throw new Error('Skill data route is unavailable in this shell.')
        }
        const origin = window.location && window.location.origin
        if (typeof origin !== 'string' || origin === 'null' || !/^https?:/.test(origin)) {
          throw new Error('Skill data route is unavailable in this shell.')
        }
        const url = new URL(DATA_PATH, origin)
        if (context.cwd) url.searchParams.set('cwd', context.cwd)
        if (context.agentPreset) url.searchParams.set('preset', context.agentPreset)
        const response = await fetch(url.href, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          signal,
        })
        let body
        try { body = await response.json() } catch { body = null }
        if (!response.ok || body === null || body.ok !== true || !Array.isArray(body.skills)) {
          const reason = body && typeof body.error === 'string' && body.error !== '' ? body.error : ('HTTP ' + response.status)
          throw new Error(reason)
        }
        return { skills: body.skills, complete: body.complete !== false }
      }

      /**
       * Prefer the Host projection (it carries `source` and is invalidated by
       * the registry's change stream). If the route is unavailable in this
       * deployment, fall back to the existing Session skill catalog Remote.
       */
      async function loadSkillList(context, sessionId, signal) {
        let firstError
        try {
          const result = await requestHttp(context, signal)
          return { skills: result.skills, complete: result.complete, transport: 'http' }
        } catch (error) {
          if (signal && signal.aborted) throw error
          firstError = error
        }
        if (sessionId !== undefined && ctx.remote && ctx.remote.skills) {
          try {
            const result = await ctx.remote.skills.list({ sessionId }, signal)
            if (result.ok) {
              return {
                skills: result.value.skills.map(normalizeRemoteSkill),
                complete: true,
                transport: 'remote',
              }
            }
            firstError = new Error(result.error.code + ': ' + result.error.message)
          } catch (error) {
            if (signal && signal.aborted) throw error
            if (firstError === undefined) firstError = error
          }
        }
        throw firstError instanceof Error ? firstError : new Error(String(firstError || 'The skill list is unavailable.'))
      }

      return function SkillsPage(props) {
        const t = props.t
        const sessionsState = useSyncExternalStore(subscribeSessions, getSessions, getSessions)
        const workspacesState = useSyncExternalStore(subscribeWorkspaces, getWorkspaces, getWorkspaces)
        const current = useSyncExternalStore(subscribeCurrent, getCurrent, getCurrent)

        const sessionId = useMemo(() => {
          if (current && typeof current.key === 'string') return current.key
          const rows = sessionsState && sessionsState.byId ? Object.values(sessionsState.byId) : []
          const main = rows.find(row => row && row.retainedBy && row.retainedBy.mainView > 0)
          return main ? main.id : undefined
        }, [current, sessionsState])

        const context = useMemo(
          () => resolveWorkspaceContext(sessionsState, workspacesState, sessionId),
          [sessionsState, workspacesState, sessionId],
        )
        const ready = Boolean(
          sessionsState && sessionsState.phase === 'ready'
          && workspacesState && workspacesState.phase === 'ready',
        )

        const [revision, setRevision] = useState(0)
        const [state, setState] = useState({ skills: [], loading: true, error: null, complete: true })
        const [transport, setTransport] = useState('unknown')
        const [busy, setBusy] = useState(null)
        const [actionError, setActionError] = useState(null)
        const busyRef = useRef(null)
        const aliveRef = useRef(true)

        const requestRefresh = useCallback(() => {
          setRevision(value => value + 1)
        }, [])

        useEffect(() => {
          aliveRef.current = true
          return () => { aliveRef.current = false }
        }, [])

        // One read per (workspace, preset, Session, revision) combination.
        useEffect(() => {
          if (!ready) return undefined
          if (!context.cwd) {
            setState(previous => ({ ...previous, skills: [], loading: false, error: null, complete: true }))
            return undefined
          }
          const controller = new AbortController()
          let cancelled = false
          // Only the first read shows the full loading panel; background
          // refreshes keep the current list on screen without a spinner flash.
          setState(previous => previous.skills.length > 0
            ? { ...previous, error: null }
            : { ...previous, loading: true, error: null })
          loadSkillList(context, sessionId, controller.signal).then(
            (result) => {
              if (cancelled) return
              setState({
                skills: result.skills,
                loading: false,
                error: null,
                complete: result.complete !== false,
              })
              setTransport(result.transport)
            },
            (error) => {
              if (cancelled || controller.signal.aborted) return
              setState(previous => ({ ...previous, loading: false, error: errorMessage(error) }))
            },
          )
          return () => {
            cancelled = true
            controller.abort()
          }
        }, [ready, context.cwd, context.agentPreset, sessionId, revision])

        // Local invalidations and a visible-page poll keep the list current even
        // where the Host event stream is unavailable.
        useEffect(() => {
          if (!ready) return undefined
          const request = () => requestRefresh()
          const onVisibility = () => {
            if (document.visibilityState === 'visible') request()
          }
          window.addEventListener('focus', request)
          document.addEventListener('visibilitychange', onVisibility)
          const timer = window.setInterval(onVisibility, POLL_MS)
          const disposers = []
          const bind = (register) => {
            try {
              const dispose = register()
              if (typeof dispose === 'function') disposers.push(dispose)
            } catch {
              // Optional change source; polling still covers it.
            }
          }
          bind(() => ctx.remote.$on('plugin-manager/changed', request))
          bind(() => ctx.remote.$on('agent-preset/selected', request))
          bind(() => ctx.on('connection/reset', request))
          return () => {
            window.removeEventListener('focus', request)
            document.removeEventListener('visibilitychange', onVisibility)
            window.clearInterval(timer)
            for (const dispose of disposers) {
              try { dispose() } catch { /* already disposed */ }
            }
          }
        }, [ready, requestRefresh])

        // The authenticated Host stream announces skills/change invalidations.
        useEffect(() => {
          if (transport !== 'http' || typeof EventSource !== 'function') return undefined
          let source
          try {
            source = new EventSource(DATA_PATH + '/events', { withCredentials: true })
          } catch {
            return undefined
          }
          const onChange = () => requestRefresh()
          source.addEventListener('change', onChange)
          source.addEventListener('ready', onChange)
          return () => {
            source.removeEventListener('change', onChange)
            source.removeEventListener('ready', onChange)
            source.close()
          }
        }, [transport, requestRefresh])

        const pickSkill = async (skill) => {
          if (busyRef.current !== null) return
          if (!context.workspaceId && !context.cwd) {
            setActionError(t('noWorkspaceHint'))
            return
          }
          busyRef.current = skill.name
          setBusy(skill.name)
          setActionError(null)
          try {
            const request = {}
            if (context.workspaceId) request.workspaceId = context.workspaceId
            else request.cwd = context.cwd
            if (context.agentPreset) request.agentPreset = context.agentPreset

            const newSessionId = await ctx.sessions.create(request)
            // Hold our own reference while the new Session opens. Once the
            // prompt is accepted, mainView retains it and we can release ours.
            const reference = ctx.sessions.retain(newSessionId, { source: 'skillsLauncher' })
            let submission
            try {
              await reference.ready
              const session = reference.binding.session
              const opened = session.getSnapshot()
              if (opened.openState !== 'open') {
                throw opened.openError || new Error(t('conversationUnavailable'))
              }
              // The same literal a `/` skill pick inserts in the composer.
              // `session.prompt` submits it, so the Host pre-step boundary
              // injects this skill's rendered instructions into the turn.
              const invocation = '/' + skill.name + ' '
              submission = session.beginSubmission({ mode: 'queue', text: invocation, attachments: [] })
              const result = await session.prompt(
                [{ type: 'text', text: invocation }],
                'queue',
                undefined,
                submission.requestId,
              )
              if (!result.ok) {
                const detail = result.error && (result.error.message || result.error.code)
                throw new Error(detail || t('actionFailed'))
              }
              // Accepted: the request id settles the local echo as observed.
              submission = undefined
              ctx.uiWorkspace.openSession(newSessionId)
            } catch (error) {
              if (submission !== undefined) submission.abandon()
              throw error
            } finally {
              reference.release()
            }
          } catch (error) {
            console.warn('[skills-launcher] skill launch failed:', error)
            if (aliveRef.current) setActionError(t('actionFailed') + ' ' + errorMessage(error))
          } finally {
            busyRef.current = null
            if (aliveRef.current) setBusy(null)
          }
        }

        const skills = state.skills
        const hasSkills = skills.length > 0

        let body
        if (!ready) {
          body = h('div', { className: 'dsh-sla-panel', role: 'status', 'aria-live': 'polite' },
            h('span', { className: 'dsh-sla-spinner', 'aria-hidden': true }),
            h('span', null, t('loading')))
        } else if (!context.cwd) {
          body = h('div', { className: 'dsh-sla-panel' },
            h('strong', null, t('noWorkspaceTitle')),
            h('span', null, t('noWorkspaceHint')))
        } else if (state.loading && !hasSkills) {
          body = h('div', { className: 'dsh-sla-panel', role: 'status', 'aria-live': 'polite' },
            h('span', { className: 'dsh-sla-spinner', 'aria-hidden': true }),
            h('span', null, t('loading')))
        } else if (state.error && !hasSkills) {
          body = h('div', { className: 'dsh-sla-panel dsh-sla-panel-error', role: 'alert' },
            h('strong', null, t('loadFailed')),
            h('span', { className: 'dsh-sla-error-text' }, state.error),
            h('button', { type: 'button', className: 'dsh-sla-retry', onClick: requestRefresh }, t('retry')))
        } else if (!hasSkills) {
          body = h('div', { className: 'dsh-sla-panel' },
            h('strong', null, t('emptyTitle')),
            h('span', null, t('emptyHint')))
        } else {
          body = h('ul', { className: 'dsh-sla-list', 'aria-busy': busy !== null },
            skills.map(skill => h('li', { key: skill.name, className: 'dsh-sla-item' },
              h('button', {
                type: 'button',
                className: 'dsh-sla-card',
                disabled: busy !== null,
                'aria-busy': busy === skill.name ? 'true' : undefined,
                'aria-label': t('useSkill') + ': ' + skill.name,
                onClick: () => { void pickSkill(skill) },
              },
              h('span', { className: 'dsh-sla-card-main' },
                h('span', { className: 'dsh-sla-name-row' },
                  h('span', { className: 'dsh-sla-name' }, skill.name),
                  skill.modelInvocable === false
                    ? h('span', { className: 'dsh-sla-tag' }, t('userOnly'))
                    : null),
                h('span', { className: 'dsh-sla-desc' },
                  typeof skill.description === 'string' && skill.description.trim() !== ''
                    ? skill.description
                    : t('noDescription')),
                h('span', { className: 'dsh-sla-meta' },
                  h('span', { className: 'dsh-sla-source' },
                    h('span', { className: 'dsh-sla-source-dot', 'aria-hidden': true }),
                    t('source', { value: sourceLabelOf(skill, t) })),
                  typeof skill.path === 'string' && skill.path !== ''
                    ? h('span', { className: 'dsh-sla-path', title: skill.path }, skill.path)
                    : null)),
              h('span', { className: 'dsh-sla-cta', 'aria-hidden': true },
                busy === skill.name ? t('opening') : t('useSkill') + ' →')))))
        }

        return h('div', { className: 'dsh-sla-page' },
          h('style', { key: 'dsh-sla-styles' }, CSS),
          h('div', { className: 'dsh-sla-inner' },
            h('header', { className: 'dsh-sla-head' },
              h('div', { className: 'dsh-sla-heading' },
                h('h1', { className: 'dsh-sla-title' }, t('title')),
                h('p', { className: 'dsh-sla-intro' }, t('intro'))),
              h('button', {
                type: 'button',
                className: 'dsh-sla-refresh',
                onClick: requestRefresh,
                disabled: state.loading,
                'aria-label': t('refreshAria'),
                title: t('refreshAria'),
              },
              h(RefreshGlyph, { spinning: state.loading }),
              h('span', null, t('refresh')))),
            h('div', { className: 'dsh-sla-context' },
              h('span', { className: 'dsh-sla-context-label' }, t('workspace')),
              context.cwd
                ? h('strong', { className: 'dsh-sla-workspace', title: context.cwd }, context.label || basenameOf(context.cwd))
                : h('span', null, '—'),
              context.cwd
                ? h('span', { className: 'dsh-sla-cwd', title: context.cwd }, context.cwd)
                : null,
              h('span', { className: 'dsh-sla-count', 'aria-live': 'polite' }, t('availableSkills') + ' ' + skills.length)),
            actionError
              ? h('div', { className: 'dsh-sla-error', role: 'alert' },
                h('span', { className: 'dsh-sla-error-text' }, actionError),
                h('button', { type: 'button', className: 'dsh-sla-retry', onClick: () => setActionError(null) }, t('retry')))
              : null,
            state.error && hasSkills
              ? h('div', { className: 'dsh-sla-error', role: 'alert' },
                h('span', { className: 'dsh-sla-error-text' }, t('loadFailed') + ' ' + state.error),
                h('button', { type: 'button', className: 'dsh-sla-retry', onClick: requestRefresh }, t('retry')))
              : null,
            state.complete === false ? h('p', { className: 'dsh-sla-note' }, t('incomplete')) : null,
            body,
            h('p', { className: 'dsh-sla-footnote' }, t('footnote'))))
      }
    }

    function apply(ctx) {
      ctx.effect(
        () => ctx.locale.register(NS, dictionaries),
        'skills-launcher: dictionaries',
      )
      const t = ctx.locale.bind(NS)
      const SkillsPage = createSkillsPage(ctx)

      // The launcher and its page are separate registrations with the same id;
      // both are owned by this plugin and released together on disposal.
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 5,
        label: () => t('panel'),
        locale: NS,
      }, SkillEntryIcon))

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, SkillsPage))

      // Leave the panel only when this plugin owns the current selection: an
      // unrelated selected page or the Conversation is never reset.
      ctx.effect(() => () => {
        try {
          if (ctx.layout.panelInfo.getSnapshot().activePanelId === PANEL_ID) ctx.layout.selectPanel(null)
        } catch {
          // Layout already disposed with the same client tree.
        }
      }, 'skills-launcher: leave owned panel on disposal')
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'workspaces', 'uiSession', 'uiWorkspace', 'remote', 'remote:skills', 'layout'],
      apply,
    }
  },
})
