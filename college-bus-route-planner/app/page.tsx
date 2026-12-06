'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { RegisterDialog } from '@/components/register-dialog'
import { LoginDialog } from '@/components/login-dialog'
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  BusFront,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Database,
  GitBranch,
  LoaderCircle,
  MapPin,
  Menu,
  Network,
  Plus,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { createConnection, deleteConnection } from '@/lib/api/connections'
import { GraphApiError } from '@/lib/api/client'
import { depthFirstSearch, findShortestRoute } from '@/lib/api/routes'
import { createStop, deleteStop, searchStop, updateStop } from '@/lib/api/stops'
import type { AdjacencyEntryResponse, AuthenticatedUser, RouteResponse, StopResponse, TraversalResponse } from '@/lib/api/types'
import { useGraphData } from '@/lib/use-graph-data'
import { useAuthSession } from '@/lib/use-auth-session'

const LeafletMap = dynamic(() => import('@/components/leaflet-route-map'), {
  ssr: false,
  loading: () => <div className="grid h-[420px] place-items-center rounded-[24px] border border-[#d7e1ec] bg-[#edf3f7] text-sm text-[#6d8395] sm:h-[520px]">Loading interactive map…</div>,
})

type GraphData = ReturnType<typeof useGraphData>
type ViewArea = 'user' | 'workflow' | 'admin'
type LoginMode = 'student' | 'admin'

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-10 place-items-center rounded-xl bg-[#1e4c82] text-white shadow-lg shadow-blue-900/15">
        <BusFront className="size-5" strokeWidth={2.4} />
      </div>
      <div>
        <div className="font-display text-[15px] font-bold tracking-tight text-[#143b68]">CampusRide</div>
        <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#6d88a2]">Route planner</div>
      </div>
    </div>
  )
}

function Notice({ kind, children }: { kind: 'error' | 'success' | 'info'; children: React.ReactNode }) {
  const classes = {
    error: 'border-[#f0c9c5] bg-[#fff5f3] text-[#a4473f]',
    success: 'border-[#cce8d8] bg-[#eff9f3] text-[#347c56]',
    info: 'border-[#d4e5f0] bg-[#f0f7fb] text-[#426983]',
  }[kind]
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-3.5 py-3 text-sm leading-5 ${classes}`}>{children}</div>
}

function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor: string }) {
  return <label htmlFor={htmlFor} className="block text-xs font-bold text-[#4d6981]">{children}</label>
}

const inputClass = 'mt-1.5 w-full rounded-xl border border-[#dce5ee] bg-white px-3.5 py-3 text-sm text-[#193b5c] outline-none transition placeholder:text-[#9aabba] focus:border-[#6b9fc4] focus:ring-4 focus:ring-[#e8f2f8] disabled:bg-[#f4f7f9]'
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#20578e] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#174875] disabled:cursor-not-allowed disabled:opacity-55'
const secondaryButtonClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-[#d5e1ea] bg-white px-3.5 py-2.5 text-xs font-bold text-[#315f86] transition hover:border-[#9bbbd1] hover:bg-[#f5f9fc] disabled:cursor-not-allowed disabled:opacity-55'

function ApiStatus({ graph, onRefresh }: { graph: GraphData; onRefresh: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce5ed] bg-white px-3.5 py-2.5 text-xs">
      <div className="flex items-center gap-2 text-[#5f778c]">
        <span className={`size-2 rounded-full ${graph.error ? 'bg-[#dc655d]' : graph.loading ? 'animate-pulse bg-[#e7ad3e]' : 'bg-[#42a875]'}`} />
        <span>{graph.loading ? 'Connecting to Java graph API…' : graph.error ? graph.error : 'Connected to Java graph API'}</span>
      </div>
      <button type="button" onClick={onRefresh} disabled={graph.refreshing} className="flex items-center gap-1.5 font-bold text-[#2a6799] disabled:opacity-60">
        <RefreshCw className={`size-3.5 ${graph.refreshing ? 'animate-spin' : ''}`} /> Refresh
      </button>
    </div>
  )
}

function StopSelect({
  id,
  label,
  value,
  stops,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: string
  stops: StopResponse[]
  onChange: (value: string) => void
  disabled?: boolean
}) {
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <select id={id} className={inputClass} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled || stops.length === 0}>
        <option value="">{stops.length ? 'Choose a stop' : 'No stops available'}</option>
        {stops.map((stop) => <option key={stop.stopId} value={stop.stopId}>{stop.name} · #{stop.stopId}</option>)}
      </select>
    </div>
  )
}

function MapCanvas({
  stops,
  adjacency,
  route,
}: {
  stops: StopResponse[]
  adjacency: AdjacencyEntryResponse[]
  route?: RouteResponse | null
}) {
  const positions = useMemo(() => {
    const columns = Math.max(1, Math.ceil(Math.sqrt(stops.length)))
    const rows = Math.max(1, Math.ceil(stops.length / columns))
    return new Map(stops.map((stop, index) => {
      const column = index % columns
      const row = Math.floor(index / columns)
      const x = columns === 1 ? 50 : 12 + (column / (columns - 1)) * 76
      const y = rows === 1 ? 48 : 18 + (row / (rows - 1)) * 64
      return [stop.stopId, { x, y }] as const
    }))
  }, [stops])

  const edges = useMemo(() => adjacency.flatMap((entry) => entry.connectedStops
    .filter((neighbor) => entry.stop.stopId < neighbor.stopId)
    .map((neighbor) => [entry.stop.stopId, neighbor.stopId] as const)), [adjacency])

  const routePoints = route?.routeFound
    ? route.stops.map((stop) => positions.get(stop.stopId)).filter((point): point is { x: number; y: number } => Boolean(point))
    : []

  return (
    <section className="map-canvas graph-panel relative min-h-[520px] flex-1 overflow-hidden rounded-[28px] border border-[#d7e1ec] bg-[#eaf1f6] p-4 sm:p-6">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_72%_50%,rgba(255,255,255,.78),transparent_38%)]" />
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#7893aa]">Campus network</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[#173b5f]">Stop and connection overview</h2>
        </div>
        <span className="rounded-full border border-white/80 bg-white/85 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#53738c] shadow-sm">Schematic · not geographic</span>
      </div>

      {stops.length === 0 ? (
        <div className="absolute inset-0 grid place-items-center px-6 pt-16 text-center">
          <div className="max-w-sm rounded-2xl border border-white/80 bg-white/85 p-6 shadow-lg backdrop-blur">
            <Network className="mx-auto size-8 text-[#7196b1]" />
            <p className="mt-3 font-bold text-[#254d70]">No bus stops yet</p>
            <p className="mt-1 text-sm leading-5 text-[#72889b]">Stops added by an administrator will appear here.</p>
          </div>
        </div>
      ) : (
        <div className="absolute inset-x-3 bottom-12 top-24 sm:inset-x-6">
          <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Schematic graph of backend bus stops and connections">
            {edges.map(([firstId, secondId]) => {
              const first = positions.get(firstId)
              const second = positions.get(secondId)
              if (!first || !second) return null
              return <line key={`${firstId}-${secondId}`} x1={first.x} y1={first.y} x2={second.x} y2={second.y} stroke="#9bbbd0" strokeWidth=".7" vectorEffect="non-scaling-stroke" />
            })}
            {routePoints.length > 1 && <polyline points={routePoints.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#20578e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
            {[...positions.entries()].map(([stopId, point]) => <circle key={stopId} cx={point.x} cy={point.y} r="1.25" fill="#fff" stroke="#20578e" strokeWidth=".7" vectorEffect="non-scaling-stroke" />)}
          </svg>
          {stops.map((stop) => {
            const point = positions.get(stop.stopId)
            if (!point) return null
            const onRoute = routePoints.some((routePoint) => routePoint === point)
            return (
              <div key={stop.stopId} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
                <div className={`mx-auto grid size-8 place-items-center rounded-full border-[3px] border-white text-[10px] font-extrabold shadow-md ${onRoute ? 'bg-[#20578e] text-white' : 'bg-[#8ab5d2] text-[#153f63]'}`}>{stop.stopId}</div>
                <div className="mt-1 max-w-32 truncate rounded bg-white/90 px-1.5 py-0.5 text-center text-[9px] font-semibold text-[#3b5870] shadow-sm backdrop-blur">{stop.name}</div>
              </div>
            )
          })}
        </div>
      )}
      <div className="absolute bottom-4 left-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-full border border-white/80 bg-white/90 px-3 py-2 text-[10px] font-semibold text-[#536f84] shadow-sm backdrop-blur">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#8ab5d2]" /> Backend stop</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#9bbbd0]" /> Connection</span>
        {route?.routeFound && <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#20578e]" /> Java BFS route</span>}
      </div>
    </section>
  )
}

function RouteSummary({ route }: { route: RouteResponse }) {
  if (!route.routeFound) {
    return <Notice kind="info">No route connects these stops in the current graph.</Notice>
  }
  return (
    <div className="rounded-2xl border border-[#dce5ed] bg-white p-4 shadow-[0_12px_35px_rgba(33,72,106,.06)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#7890a3]">Shortest route · Java BFS</p>
          <p className="mt-1 text-sm font-bold text-[#1c3956]">{route.connectionCount} {route.connectionCount === 1 ? 'connection' : 'connections'}</p>
        </div>
        <span className="rounded-full bg-[#e9f6ef] px-2.5 py-1 text-[10px] font-bold text-[#2e8b5d]">Route found</span>
      </div>
      <ol className="mt-4 flex flex-wrap items-center gap-2">
        {route.stops.map((stop, index) => (
          <li key={`${stop.stopId}-${index}`} className="flex items-center gap-2 text-xs font-semibold text-[#315f86]">
            {index > 0 && <ArrowDown className="size-3.5 rotate-[-90deg] text-[#9ab0c0]" />}
          <span className="rounded-lg bg-[#f1f6f9] px-2.5 py-2"><span className="mr-1.5 block text-[9px] font-bold uppercase tracking-wide text-[#8a9eae]">{index === 0 ? 'Start' : index === route.stops.length - 1 ? 'Destination' : 'Via'}</span>{stop.name} <span className="text-[#8095a5]">#{stop.stopId}</span></span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function UserView({ graph, signedIn, user, onRegister, onLogin }: {
  graph: GraphData
  signedIn: boolean
  user: AuthenticatedUser | null
  onRegister: () => void
  onLogin: (mode: LoginMode) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [sourceId, setSourceId] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [route, setRoute] = useState<RouteResponse | null>(null)
  const [routeError, setRouteError] = useState('')
  const [routeBusy, setRouteBusy] = useState(false)
  const [searchId, setSearchId] = useState('')
  const [searchResult, setSearchResult] = useState<StopResponse | null>(null)
  const [searchError, setSearchError] = useState('')
  const [searchBusy, setSearchBusy] = useState(false)

  useEffect(() => {
    if (!graph.stops.some((stop) => String(stop.stopId) === sourceId)) setSourceId(graph.stops[0] ? String(graph.stops[0].stopId) : '')
    if (!graph.stops.some((stop) => String(stop.stopId) === destinationId)) {
      setDestinationId(graph.stops[1] ? String(graph.stops[1].stopId) : graph.stops[0] ? String(graph.stops[0].stopId) : '')
    }
  }, [graph.stops, sourceId, destinationId])

  async function submitRoute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sourceId || !destinationId) {
      setRouteError('Choose both a starting stop and a destination.')
      return
    }
    setRouteBusy(true)
    setRouteError('')
    try {
      setRoute(await findShortestRoute(Number(sourceId), Number(destinationId)))
    } catch (cause) {
      setRoute(null)
      setRouteError(cause instanceof GraphApiError ? cause.message : 'Could not find a route. Try again.')
    } finally {
      setRouteBusy(false)
    }
  }

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = Number(searchId)
    if (!Number.isInteger(id) || id <= 0) {
      setSearchResult(null)
      setSearchError('Enter a positive stop ID.')
      return
    }
    setSearchBusy(true)
    setSearchError('')
    setSearchResult(null)
    try {
      setSearchResult(await searchStop(id))
    } catch (cause) {
      setSearchError(cause instanceof GraphApiError ? cause.message : 'Could not search for that stop.')
    } finally {
      setSearchBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f8fb] text-[#172d43] lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[#dce5ee] bg-[#f8fbfd] lg:w-[360px] lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-6 py-5"><Logo /><button className="rounded-lg p-2 text-[#66809a] hover:bg-[#eaf1f7] lg:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle route controls"><Menu className="size-5" /></button></div>
        <div className={`${menuOpen ? 'flex' : 'hidden'} flex-col gap-4 px-5 pb-5 lg:flex`}>
          <ApiStatus graph={graph} onRefresh={() => void graph.refresh()} />
          <form onSubmit={submitRoute} className="rounded-2xl border border-[#dce5ed] bg-white p-4 shadow-[0_12px_35px_rgba(33,72,106,.06)]">
            <div className="mb-4 flex items-center gap-2 text-[#2b689b]"><Route className="size-4" /><h2 className="text-sm font-bold text-[#1c3956]">Plan a trip</h2></div>
            <div className="space-y-3">
              <StopSelect id="user-source" label="From" value={sourceId} stops={graph.stops} onChange={(value) => { setSourceId(value); setRoute(null) }} />
              <StopSelect id="user-destination" label="To" value={destinationId} stops={graph.stops} onChange={(value) => { setDestinationId(value); setRoute(null) }} />
              <button type="submit" disabled={routeBusy || graph.loading || !graph.stops.length} className={`${buttonClass} w-full`}>
                {routeBusy ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
                Find shortest route
              </button>
              {routeError && <Notice kind="error">{routeError}</Notice>}
            </div>
          </form>

          <form onSubmit={submitSearch} className="rounded-2xl border border-[#dce5ed] bg-white p-4">
            <div className="mb-3 flex items-center gap-2 text-[#2b689b]"><MapPin className="size-4" /><h2 className="text-sm font-bold text-[#1c3956]">Search a stop</h2></div>
            <div className="flex gap-2">
              <input className={inputClass.replace('mt-1.5 ', '')} type="number" min="1" step="1" value={searchId} onChange={(event) => setSearchId(event.target.value)} placeholder="Stop ID" aria-label="Stop ID to search" />
              <button className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#edf5fa] text-[#20578e] hover:bg-[#e2eef6] disabled:opacity-50" type="submit" disabled={searchBusy} aria-label="Search stop">
                {searchBusy ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
              </button>
            </div>
            {searchError && <p role="alert" className="mt-3 text-xs text-[#a4473f]">{searchError}</p>}
            {searchResult && <p role="status" className="mt-3 rounded-lg bg-[#eff8f2] px-3 py-2 text-xs font-semibold text-[#347c56]">{searchResult.name} · Stop #{searchResult.stopId}</p>}
          </form>

          <div className="rounded-2xl bg-[#20578e] p-4 text-white shadow-[0_14px_30px_rgba(32,87,142,.16)]">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#b8d6eb]">Current graph</p>
            <div className="mt-2 flex items-end justify-between"><p className="text-2xl font-bold">{graph.stops.length} <span className="text-sm font-medium text-[#c9dce9]">stops</span></p><p className="text-sm font-semibold text-[#c9dce9]">{graph.connectionCount} connections</p></div>
          </div>
        </div>
        <div className="mt-auto border-t border-[#dce5ee] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#7c91a3]">
            <span className="flex items-center gap-1.5"><CircleHelp className="size-3.5" /> Route uses Java BFS</span>
            {user ? <span className="font-semibold text-[#426983]">{user.fullName} · {user.role}</span> : <div className="flex flex-wrap gap-2">
              <button onClick={onRegister} className="rounded-lg border border-[#cbdbe7] bg-white px-3 py-2 font-bold text-[#20578e] shadow-sm transition hover:border-[#8eb4cf]">Create student account</button>
              <button onClick={() => onLogin('student')} className="rounded-lg bg-[#20578e] px-3 py-2 font-bold text-white">Student login</button>
              <button onClick={() => onLogin('admin')} className="rounded-lg border border-[#cbdbe7] bg-white px-3 py-2 font-bold text-[#20578e]">Admin login</button>
            </div>}
          </div>
        </div>
      </aside>
      <main className="flex min-h-screen flex-1 flex-col gap-4 p-4 pb-24 lg:p-5 lg:pb-5">
        <header className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#7893aa]">Student application</p><h1 className="font-display text-2xl font-bold tracking-tight text-[#173b5f]">Plan a campus trip</h1></div>
          <div className="grid size-10 place-items-center rounded-full bg-[#dcebf5] text-sm font-bold text-[#225681]">CR</div>
        </header>
        <LeafletMap stops={graph.stops} adjacency={graph.adjacency} route={route} signedIn={signedIn} />
        {route && <RouteSummary route={route} />}
      </main>
    </div>
  )
}

function GraphStats({ graph }: { graph: GraphData }) {
  const stats = [
    { label: 'Stops / vertices', value: graph.stops.length, icon: MapPin },
    { label: 'Connections / edges', value: graph.connectionCount, icon: GitBranch },
  ]
  return <div className="grid gap-3 sm:grid-cols-2">{stats.map(({ label, value, icon: Icon }) => <div className="rounded-2xl border border-[#dce5ed] bg-white p-4" key={label}><div className="flex items-center gap-2 text-[#2b689b]"><Icon className="size-4" /><span className="text-xs font-semibold text-[#7890a3]">{label}</span></div><p className="mt-2 text-2xl font-bold text-[#173e63]">{value}</p></div>)}</div>
}

function AdjacencyList({ adjacency }: { adjacency: AdjacencyEntryResponse[] }) {
  if (!adjacency.length) return <p className="rounded-xl bg-[#f5f8fa] p-4 text-sm text-[#7890a3]">No stops are in the graph yet.</p>
  return <div className="grid gap-2 md:grid-cols-2">{adjacency.map(({ stop, connectedStops }) => <div key={stop.stopId} className="flex items-start justify-between gap-4 rounded-lg bg-[#f5f8fa] px-3 py-2.5 text-xs"><span className="font-bold text-[#2b567c]">{stop.name} <span className="font-normal text-[#7890a3]">#{stop.stopId}</span></span><span className="text-right text-[#71879a]">{connectedStops.length ? connectedStops.map((neighbor) => neighbor.name).join(', ') : 'No connections'}</span></div>)}</div>
}

function WorkflowView({ graph, canRunDfs }: { graph: GraphData; canRunDfs: boolean }) {
  const [sourceId, setSourceId] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [startId, setStartId] = useState('')
  const [route, setRoute] = useState<RouteResponse | null>(null)
  const [traversal, setTraversal] = useState<TraversalResponse | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'bfs' | 'dfs' | null>(null)
  const [expanded, setExpanded] = useState(true)

  useEffect(() => {
    if (!graph.stops.some((stop) => String(stop.stopId) === sourceId)) setSourceId(graph.stops[0] ? String(graph.stops[0].stopId) : '')
    if (!graph.stops.some((stop) => String(stop.stopId) === destinationId)) setDestinationId(graph.stops[1] ? String(graph.stops[1].stopId) : graph.stops[0] ? String(graph.stops[0].stopId) : '')
    if (!graph.stops.some((stop) => String(stop.stopId) === startId)) setStartId(graph.stops[0] ? String(graph.stops[0].stopId) : '')
  }, [graph.stops, sourceId, destinationId, startId])

  async function runBfs(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sourceId || !destinationId) return setError('Choose both stops before running BFS.')
    setBusy('bfs'); setError('')
    try { setRoute(await findShortestRoute(Number(sourceId), Number(destinationId))); setTraversal(null) }
    catch (cause) { setError(cause instanceof GraphApiError ? cause.message : 'BFS request failed.') }
    finally { setBusy(null) }
  }

  async function runDfs(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!startId) return setError('Choose a starting stop before running DFS.')
    setBusy('dfs'); setError('')
    try { setTraversal(await depthFirstSearch(Number(startId))); setRoute(null) }
    catch (cause) { setError(cause instanceof GraphApiError ? cause.message : 'DFS request failed.') }
    finally { setBusy(null) }
  }

  return (
    <div className="min-h-screen bg-[#f5f7fa] pb-24 text-[#1d2b3a]">
      <div className="flex min-h-screen">
        <aside className="hidden w-[270px] shrink-0 flex-col border-r border-[#dce4ec] bg-[#102f4f] text-white md:flex">
          <div className="p-6"><Logo /></div>
          <div className="px-4"><p className="px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-[#88a8c3]">Graph operations</p><div className="mt-3 rounded-xl bg-[#1d4c78] p-3 text-sm font-semibold"><div className="flex items-center gap-2"><Network className="size-4 text-[#8ad6b0]" /> Java graph API</div><p className="mt-1 pl-6 text-xs font-normal text-[#aac5d8]">Live adjacency data</p></div></div>
          <nav className="mt-7 flex flex-col gap-1 px-4 text-sm"><div className="flex items-center gap-3 rounded-lg bg-white/10 px-3 py-2.5 font-semibold"><Activity className="size-4" /> Live graph</div><div className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[#afc3d4]"><GitBranch className="size-4" /> BFS and DFS</div><div className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[#afc3d4]"><Database className="size-4" /> Adjacency list</div></nav>
          <div className="mt-auto p-5"><div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-[#b5c9d9]"><Network className="mb-2 size-4 text-[#8ad6b0]" /><p className="font-semibold text-white">Java algorithms</p><p className="mt-1">Routes and traversals come from the backend.</p></div></div>
        </aside>
        <main className="min-w-0 flex-1 overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce4ec] bg-white px-5 py-4 md:px-8"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6f8496]">College Bus Route Planner</p><h1 className="font-display text-xl font-bold text-[#163b60]">Workflow & data structures</h1></div><ApiStatus graph={graph} onRefresh={() => void graph.refresh()} /></header>
          <div className="space-y-5 overflow-auto p-5 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-[#70859a]">Current Java graph state</p><span className="rounded-full bg-[#e8f6ee] px-2.5 py-1 text-[11px] font-bold text-[#2c9462]">Live API data</span></div>
            <GraphStats graph={graph} />
            <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
              <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
                <div className="flex items-center justify-between gap-3"><div><h2 className="font-display font-bold text-[#183e62]">Graph explorer</h2><p className="mt-1 text-xs text-[#7890a3]">Map markers use saved coordinates; route results come from Java BFS.</p></div><span className="rounded-full bg-[#edf6fb] px-2.5 py-1 text-[11px] font-bold text-[#2c699c]">{graph.connectionCount} edges</span></div>
                <LeafletMap stops={graph.stops} adjacency={graph.adjacency} route={route} signedIn />
              </section>
              <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
                <div className="flex items-start justify-between"><div><h2 className="font-display font-bold text-[#183e62]">Algorithm execution</h2><p className="mt-1 text-xs text-[#7890a3]">Select inputs; Java returns the result</p></div><GitBranch className="size-4 text-[#e5aa3d]" /></div>
                <form className="mt-4 space-y-3" onSubmit={runBfs}>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#7a91a3]">Breadth-first search</p>
                  <StopSelect id="workflow-source" label="Source stop" value={sourceId} stops={graph.stops} onChange={setSourceId} disabled={busy !== null} />
                  <StopSelect id="workflow-destination" label="Destination stop" value={destinationId} stops={graph.stops} onChange={setDestinationId} disabled={busy !== null} />
                  <button className={buttonClass} type="submit" disabled={busy !== null || graph.loading || graph.stops.length === 0}>{busy === 'bfs' ? <LoaderCircle className="size-4 animate-spin" /> : <Route className="size-4" />} Run Java BFS</button>
                </form>
                {canRunDfs && <form className="mt-5 space-y-3 border-t border-[#e7edf2] pt-4" onSubmit={runDfs}>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#7a91a3]">Depth-first search</p>
                  <StopSelect id="workflow-start" label="Starting stop" value={startId} stops={graph.stops} onChange={setStartId} disabled={busy !== null} />
                  <button className={secondaryButtonClass} type="submit" disabled={busy !== null || graph.loading || graph.stops.length === 0}>{busy === 'dfs' ? <LoaderCircle className="size-4 animate-spin" /> : <GitBranch className="size-4" />} Run Java DFS</button>
                </form>}
                {error && <div className="mt-4"><Notice kind="error">{error}</Notice></div>}
                {route && <div className="mt-4"><RouteSummary route={route} /></div>}
                {traversal && <div className="mt-4 rounded-xl bg-[#102f4f] p-4 font-mono text-xs leading-6 text-[#c5dbe9]"><p className="text-[#8ad6b0]">// Java DFS · start #{traversal.startStopId}</p><p>visited: {traversal.stops.length} stops</p><p className="break-words">order: {traversal.stops.map((stop) => `${stop.name} (#${stop.stopId})`).join(' → ')}</p></div>}
              </section>
            </div>
            <section className="rounded-2xl border border-[#dce5ed] bg-white">
              <button onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between p-5 text-left"><div><h2 className="font-display font-bold text-[#183e62]">Adjacency list</h2><p className="mt-1 text-xs text-[#7890a3]">Returned by the Java graph API</p></div><ChevronDown className={`size-4 text-[#70899d] transition ${expanded ? 'rotate-180' : ''}`} /></button>
              {expanded && <div className="border-t border-[#e5ebf0] p-5"><AdjacencyList adjacency={graph.adjacency} /></div>}
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}

function AdminView({ graph }: { graph: GraphData }) {
  const [stopId, setStopId] = useState('')
  const [stopName, setStopName] = useState('')
  const [stopLatitude, setStopLatitude] = useState('')
  const [stopLongitude, setStopLongitude] = useState('')
  const [editStopId, setEditStopId] = useState('')
  const [editStopName, setEditStopName] = useState('')
  const [editLatitude, setEditLatitude] = useState('')
  const [editLongitude, setEditLongitude] = useState('')
  const [deleteId, setDeleteId] = useState('')
  const [firstStopId, setFirstStopId] = useState('')
  const [secondStopId, setSecondStopId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [routeSourceId, setRouteSourceId] = useState('')
  const [routeDestinationId, setRouteDestinationId] = useState('')
  const [testRoute, setTestRoute] = useState<RouteResponse | null>(null)
  const [routeBusy, setRouteBusy] = useState(false)

  useEffect(() => {
    if (!graph.stops.some((stop) => String(stop.stopId) === deleteId)) setDeleteId(graph.stops[0] ? String(graph.stops[0].stopId) : '')
    if (!graph.stops.some((stop) => String(stop.stopId) === firstStopId)) setFirstStopId(graph.stops[0] ? String(graph.stops[0].stopId) : '')
    if (!graph.stops.some((stop) => String(stop.stopId) === secondStopId) || firstStopId === secondStopId) {
      const other = graph.stops.find((stop) => String(stop.stopId) !== firstStopId)
      setSecondStopId(other ? String(other.stopId) : '')
    }
  }, [graph.stops, deleteId, firstStopId, secondStopId])

  useEffect(() => {
    const existing = graph.stops.find((stop) => String(stop.stopId) === editStopId)
    if (existing) {
      setEditStopName(existing.name)
      setEditLatitude(existing.latitude == null ? '' : String(existing.latitude))
      setEditLongitude(existing.longitude == null ? '' : String(existing.longitude))
      return
    }
    const first = graph.stops[0]
    setEditStopId(first ? String(first.stopId) : '')
  }, [graph.stops, editStopId])

  useEffect(() => {
    const first = graph.stops[0]
    if (!graph.stops.some((stop) => String(stop.stopId) === routeSourceId)) setRouteSourceId(first ? String(first.stopId) : '')
    const second = graph.stops.find((stop) => String(stop.stopId) !== routeSourceId)
    if (!graph.stops.some((stop) => String(stop.stopId) === routeDestinationId) || routeSourceId === routeDestinationId) {
      setRouteDestinationId(second ? String(second.stopId) : '')
    }
  }, [graph.stops, routeSourceId, routeDestinationId])

  const connections = useMemo(() => graph.adjacency.flatMap((entry) => entry.connectedStops
    .filter((neighbor) => entry.stop.stopId < neighbor.stopId)
    .map((neighbor) => ({ first: entry.stop, second: neighbor }))), [graph.adjacency])

  async function submitAddStop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = Number(stopId)
    if (!Number.isInteger(id) || id <= 0 || !stopName.trim()) {
      setError('Enter a positive integer ID and a nonblank stop name.')
      return
    }
    const latitude = stopLatitude.trim() ? Number(stopLatitude) : null
    const longitude = stopLongitude.trim() ? Number(stopLongitude) : null
    if ((latitude === null) !== (longitude === null)) return setError('Enter both latitude and longitude, or leave both blank.')
    if (latitude !== null && (latitude < -90 || latitude > 90)) return setError('Latitude must be between -90 and 90.')
    if (longitude !== null && (longitude < -180 || longitude > 180)) return setError('Longitude must be between -180 and 180.')
    setBusy(true); setError(''); setSuccess('')
    try {
      const created = await createStop({ stopId: id, name: stopName.trim(), latitude, longitude })
      setStopId(''); setStopName(''); setStopLatitude(''); setStopLongitude('')
      setSuccess(`Added ${created.name} (#${created.stopId}).`)
      await graph.refresh()
    } catch (cause) {
      setError(cause instanceof GraphApiError ? cause.message : 'Could not add the stop.')
    } finally { setBusy(false) }
  }

  async function submitEditStop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = Number(editStopId)
    const latitude = editLatitude.trim() ? Number(editLatitude) : null
    const longitude = editLongitude.trim() ? Number(editLongitude) : null
    if (!id || !editStopName.trim()) return setError('Choose a stop and enter its name.')
    if ((latitude === null) !== (longitude === null)) return setError('Enter both latitude and longitude, or leave both blank.')
    if (latitude !== null && (latitude < -90 || latitude > 90)) return setError('Latitude must be between -90 and 90.')
    if (longitude !== null && (longitude < -180 || longitude > 180)) return setError('Longitude must be between -180 and 180.')
    setBusy(true); setError(''); setSuccess('')
    try {
      const updated = await updateStop(id, { name: editStopName.trim(), latitude, longitude })
      setSuccess(`Updated ${updated.name} (#${updated.stopId}).`)
      await graph.refresh()
    } catch (cause) {
      setError(cause instanceof GraphApiError ? cause.message : 'Could not update the stop.')
    } finally { setBusy(false) }
  }

  async function submitAdminRoute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!routeSourceId || !routeDestinationId || routeSourceId === routeDestinationId) return
    setRouteBusy(true); setError(''); setTestRoute(null)
    try {
      setTestRoute(await findShortestRoute(Number(routeSourceId), Number(routeDestinationId)))
    } catch (cause) {
      setError(cause instanceof GraphApiError ? cause.message : 'Could not test the route.')
    } finally { setRouteBusy(false) }
  }

  async function submitDeleteStop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = Number(deleteId)
    const stop = graph.stops.find((item) => item.stopId === id)
    if (!stop) return setError('Choose an existing stop to delete.')
    if (!window.confirm(`Delete ${stop.name} (#${stop.stopId}) and all its connections?`)) return
    setBusy(true); setError(''); setSuccess('')
    try {
      await deleteStop(id)
      setSuccess(`Deleted ${stop.name} and its connected edges.`)
      await graph.refresh()
    } catch (cause) {
      setError(cause instanceof GraphApiError ? cause.message : 'Could not delete the stop.')
    } finally { setBusy(false) }
  }

  async function submitAddConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!firstStopId || !secondStopId || firstStopId === secondStopId) {
      setError('Choose two different stops for a connection.')
      return
    }
    setBusy(true); setError(''); setSuccess('')
    try {
      const result = await createConnection({ firstStopId: Number(firstStopId), secondStopId: Number(secondStopId) })
      setSuccess(`Connected ${result.firstStop.name} and ${result.secondStop.name} in both directions.`)
      await graph.refresh()
    } catch (cause) {
      setError(cause instanceof GraphApiError ? cause.message : 'Could not add the connection.')
    } finally { setBusy(false) }
  }

  async function removeConnection(first: StopResponse, second: StopResponse) {
    if (!window.confirm(`Remove the connection between ${first.name} and ${second.name}?`)) return
    setBusy(true); setError(''); setSuccess('')
    try {
      await deleteConnection(first.stopId, second.stopId)
      setSuccess(`Removed the connection between ${first.name} and ${second.name}.`)
      await graph.refresh()
    } catch (cause) {
      setError(cause instanceof GraphApiError ? cause.message : 'Could not remove the connection.')
    } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen bg-[#f5f7fa] pb-24 text-[#1d2b3a]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce4ec] bg-white px-5 py-4 md:px-10"><div className="flex items-center gap-4"><Logo /><div className="hidden h-8 w-px bg-[#dce5ed] sm:block" /><div className="hidden text-xs font-bold uppercase tracking-[0.16em] text-[#7890a3] sm:block">Graph controls</div></div><ApiStatus graph={graph} onRefresh={() => void graph.refresh()} /></header>
      <main className="mx-auto max-w-[1400px] space-y-5 p-5 md:p-10">
        <section className="rounded-2xl border border-[#d4e5f0] bg-[#f0f7fb] p-4 text-sm text-[#426983]"><div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 size-5 shrink-0" /><div><p className="font-bold">Administrator controls</p><p className="mt-1 leading-5">Graph management requires an administrator session. The backend enforces these permissions.</p></div></div></section>
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#7791a5]">College Bus Route Planner</p><h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#153a5e]">Bus stop and connection management</h1><p className="mt-2 text-sm text-[#70869a]">Changes persist in PostgreSQL and reload into the Java graph.</p></div>
        <GraphStats graph={graph} />
        {(error || success) && <Notice kind={error ? 'error' : 'success'}>{error || success}</Notice>}
        <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
          <div className="mb-4"><h2 className="font-display font-bold text-[#183e62]">Live campus map</h2><p className="mt-1 text-xs text-[#7890a3]">Only saved coordinates are plotted; coordinate-free stops remain in the graph and route results.</p></div>
          <LeafletMap stops={graph.stops} adjacency={graph.adjacency} route={testRoute} signedIn />
        </section>
        <div className="grid gap-5 xl:grid-cols-2">
          <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
            <div className="mb-4 flex items-center gap-2"><Plus className="size-4 text-[#2c699c]" /><h2 className="font-display font-bold text-[#183e62]">Add bus stop</h2></div>
            <form onSubmit={submitAddStop} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5 sm:items-end">
              <div><FieldLabel htmlFor="new-stop-id">Stop ID</FieldLabel><input id="new-stop-id" className={inputClass} type="number" min="1" step="1" required value={stopId} onChange={(event) => setStopId(event.target.value)} disabled={busy} placeholder="e.g. 12" /></div>
              <div><FieldLabel htmlFor="new-stop-name">Stop name</FieldLabel><input id="new-stop-name" className={inputClass} maxLength={120} required value={stopName} onChange={(event) => setStopName(event.target.value)} disabled={busy} placeholder="Enter bus stop name" /></div>
              <div><FieldLabel htmlFor="new-stop-latitude">Latitude</FieldLabel><input id="new-stop-latitude" className={inputClass} type="number" min="-90" max="90" step="any" value={stopLatitude} onChange={(event) => setStopLatitude(event.target.value)} disabled={busy} placeholder="Optional" /></div>
              <div><FieldLabel htmlFor="new-stop-longitude">Longitude</FieldLabel><input id="new-stop-longitude" className={inputClass} type="number" min="-180" max="180" step="any" value={stopLongitude} onChange={(event) => setStopLongitude(event.target.value)} disabled={busy} placeholder="Optional" /></div>
              <button className={buttonClass} type="submit" disabled={busy}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />} Add stop</button>
            </form>
            <p className="mt-3 text-xs text-[#8093a2]">Coordinates are optional. Leave both blank for a coordinate-free stop.</p>
          </section>

          <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
            <div className="mb-4 flex items-center gap-2"><Route className="size-4 text-[#2c699c]" /><h2 className="font-display font-bold text-[#183e62]">Test shortest route</h2></div>
            <form onSubmit={submitAdminRoute} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <StopSelect id="admin-route-source" label="From" value={routeSourceId} stops={graph.stops} onChange={(value) => { setRouteSourceId(value); setTestRoute(null) }} disabled={routeBusy} />
              <StopSelect id="admin-route-destination" label="To" value={routeDestinationId} stops={graph.stops} onChange={(value) => { setRouteDestinationId(value); setTestRoute(null) }} disabled={routeBusy} />
              <button type="submit" className={buttonClass} disabled={routeBusy || !routeSourceId || !routeDestinationId || routeSourceId === routeDestinationId}>{routeBusy ? <LoaderCircle className="size-4 animate-spin" /> : <Route className="size-4" />} Run Java BFS</button>
            </form>
            {testRoute && <div className="mt-4"><RouteSummary route={testRoute} /></div>}
          </section>

          <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
            <div className="mb-4 flex items-center gap-2"><MapPin className="size-4 text-[#2c699c]" /><h2 className="font-display font-bold text-[#183e62]">Edit stop details</h2></div>
            <form onSubmit={submitEditStop} className="grid gap-3 sm:grid-cols-2">
              <StopSelect id="edit-stop-select" label="Stop to edit" value={editStopId} stops={graph.stops} onChange={setEditStopId} disabled={busy} />
              <div><FieldLabel htmlFor="edit-stop-name">Stop name</FieldLabel><input id="edit-stop-name" className={inputClass} maxLength={120} required value={editStopName} onChange={(event) => setEditStopName(event.target.value)} disabled={busy || !editStopId} /></div>
              <div><FieldLabel htmlFor="edit-stop-latitude">Latitude</FieldLabel><input id="edit-stop-latitude" className={inputClass} type="number" min="-90" max="90" step="any" value={editLatitude} onChange={(event) => setEditLatitude(event.target.value)} disabled={busy || !editStopId} placeholder="Optional" /></div>
              <div><FieldLabel htmlFor="edit-stop-longitude">Longitude</FieldLabel><input id="edit-stop-longitude" className={inputClass} type="number" min="-180" max="180" step="any" value={editLongitude} onChange={(event) => setEditLongitude(event.target.value)} disabled={busy || !editStopId} placeholder="Optional" /></div>
              <button className={`${secondaryButtonClass} sm:col-span-2`} type="submit" disabled={busy || !editStopId}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Save stop details</button>
            </form>
            <p className="mt-3 text-xs text-[#8093a2]">Leave both coordinate fields empty to remove the stop from the map.</p>
          </section>

          <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
            <div className="mb-4 flex items-center gap-2"><Trash2 className="size-4 text-[#b74e47]" /><h2 className="font-display font-bold text-[#183e62]">Delete bus stop</h2></div>
            <form onSubmit={submitDeleteStop} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1"><StopSelect id="delete-stop" label="Stop to delete" value={deleteId} stops={graph.stops} onChange={setDeleteId} disabled={busy} /></div>
              <button className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#a94d48] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#8f3f3b] disabled:cursor-not-allowed disabled:opacity-55" type="submit" disabled={busy || !deleteId}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Delete stop</button>
            </form>
            <p className="mt-3 text-xs text-[#8093a2]">Confirmation is required. Deleting a stop also removes all incident connections.</p>
          </section>

          <section className="rounded-2xl border border-[#dce5ed] bg-white p-5 xl:col-span-2">
            <div className="mb-4 flex items-center gap-2"><GitBranch className="size-4 text-[#2c699c]" /><h2 className="font-display font-bold text-[#183e62]">Manage undirected connections</h2></div>
            <form onSubmit={submitAddConnection} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <StopSelect id="connection-first" label="First stop" value={firstStopId} stops={graph.stops} onChange={setFirstStopId} disabled={busy} />
              <StopSelect id="connection-second" label="Second stop" value={secondStopId} stops={graph.stops} onChange={setSecondStopId} disabled={busy} />
              <button className={buttonClass} type="submit" disabled={busy || !firstStopId || !secondStopId || firstStopId === secondStopId}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />} Add connection</button>
            </form>
            <p className="mt-2 text-xs text-[#8093a2]">Connections are bidirectional. Select two distinct stops.</p>
            <div className="mt-5 border-t border-[#e5ebf0] pt-4">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#7a91a3]">Current connections · {connections.length}</h3>
              {connections.length === 0 ? <p className="rounded-xl bg-[#f5f8fa] p-4 text-sm text-[#7890a3]">No connections to display.</p> : <div className="grid gap-2 md:grid-cols-2">{connections.map(({ first, second }) => <div key={`${first.stopId}-${second.stopId}`} className="flex items-center justify-between gap-3 rounded-xl border border-[#e7edf2] p-3"><div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[#42627a]"><span className="truncate">{first.name} <span className="text-[#8aa0b1]">#{first.stopId}</span></span><ArrowDown className="size-3 shrink-0 rotate-[-90deg] text-[#8aa0b1]" /><span className="truncate">{second.name} <span className="text-[#8aa0b1]">#{second.stopId}</span></span></div><button type="button" onClick={() => void removeConnection(first, second)} disabled={busy} className="grid size-8 shrink-0 place-items-center rounded-lg text-[#a94d48] hover:bg-[#fff0ee] disabled:opacity-50" aria-label={`Remove connection between ${first.name} and ${second.name}`}><Trash2 className="size-4" /></button></div>)}</div>}
            </div>
          </section>
        </div>

        <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-display font-bold text-[#183e62]">Available stops</h2><p className="mt-1 text-xs text-[#7890a3]">Fetched from the Java graph API</p></div><span className="rounded-full bg-[#edf5fa] px-2.5 py-1 text-[11px] font-bold text-[#2c699c]">{graph.stops.length}</span></div>
          {graph.stops.length === 0 ? <p className="rounded-xl bg-[#f5f8fa] p-4 text-sm text-[#7890a3]">{graph.loading ? 'Loading bus stops…' : 'No bus stops have been added yet.'}</p> : <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{graph.stops.map((stop) => <div key={stop.stopId} className="flex items-center gap-3 rounded-xl bg-[#f5f8fa] p-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#e5f0f7] text-[#2d6793]"><MapPin className="size-4" /></span><div className="min-w-0"><p className="truncate text-sm font-bold text-[#315875]">{stop.name}</p><p className="text-xs text-[#8297a8]">Stop #{stop.stopId} · {stop.latitude == null ? 'No map coordinates' : `${stop.latitude}, ${stop.longitude}`}</p></div></div>)}</div>}
        </section>
        <section className="rounded-2xl border border-[#dce5ed] bg-white p-5">
          <h2 className="mb-4 font-display font-bold text-[#183e62]">Adjacency list</h2>
          <AdjacencyList adjacency={graph.adjacency} />
        </section>
      </main>
    </div>
  )
}

export default function Page() {
  const auth = useAuthSession()
  const graph = useGraphData(!auth.loading && auth.user !== null)
  const [area, setArea] = useState<ViewArea>('user')
  const [loginOpen, setLoginOpen] = useState(false)
  const [registerOpen, setRegisterOpen] = useState(false)
  const [loginMode, setLoginMode] = useState<LoginMode>('student')
  const [authActionError, setAuthActionError] = useState('')

  useEffect(() => {
    if (auth.loading) return
    if (!auth.user && area !== 'user') setArea('user')
    if (auth.user?.role !== 'ADMIN' && area === 'admin') setArea('user')
  }, [area, auth.loading, auth.user])

  async function signOut() {
    try {
      await auth.signOut()
      setAuthActionError('')
      setArea('user')
    } catch (cause) {
      setAuthActionError(cause instanceof Error ? cause.message : 'Could not sign out.')
    }
  }

  function openLogin(mode: LoginMode) {
    setRegisterOpen(false)
    setLoginMode(mode)
    setLoginOpen(true)
  }

  async function submitLogin(email: string, password: string, mode: LoginMode) {
    const user = await auth.signIn(email, password)
    if (mode === 'admin' && user.role !== 'ADMIN') {
      await auth.signOut()
      throw new Error('This account does not have administrator access.')
    }
    setArea(user.role === 'ADMIN' ? 'admin' : 'user')
    setAuthActionError('')
  }

  async function submitRegistration(name: string, email: string, password: string, confirmPassword: string) {
    await auth.signUp({ name, email, password, confirmPassword })
    setArea('user')
    setAuthActionError('')
  }

  return <>
    {area === 'user' ? <UserView graph={graph} signedIn={auth.user !== null} user={auth.user} onRegister={() => setRegisterOpen(true)} onLogin={openLogin} /> : area === 'workflow' && auth.user ? <WorkflowView graph={graph} canRunDfs={process.env.NODE_ENV === 'development' && auth.user.role === 'ADMIN'} /> : area === 'admin' && auth.user?.role === 'ADMIN' ? <AdminView graph={graph} /> : <UserView graph={graph} signedIn={auth.user !== null} user={auth.user} onRegister={() => setRegisterOpen(true)} onLogin={openLogin} />}
    <div className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-1 rounded-full border border-[#d5e0e9] bg-white/95 p-1.5 shadow-2xl backdrop-blur">
      <button onClick={() => setArea('user')} className={`whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold ${area === 'user' ? 'bg-[#20578e] text-white' : 'text-[#6a8195]'}`}>User app</button>
      {!auth.loading && auth.user && <button onClick={() => setArea('workflow')} className={`whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold ${area === 'workflow' ? 'bg-[#20578e] text-white' : 'text-[#6a8195]'}`}>Workflow</button>}
      {!auth.loading && auth.user?.role === 'ADMIN' && <button onClick={() => setArea('admin')} className={`whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold ${area === 'admin' ? 'bg-[#20578e] text-white' : 'text-[#6a8195]'}`}>Admin</button>}
      {!auth.loading && (auth.user ? <button onClick={() => void signOut()} className="whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold text-[#6a8195]">Sign out</button> : <button onClick={() => openLogin('student')} className="whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold text-[#6a8195]">Sign in</button>)}
    </div>
    {authActionError && <div className="fixed bottom-20 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2"><Notice kind="error">{authActionError}</Notice></div>}
    <LoginDialog open={loginOpen} mode={loginMode} onModeChange={setLoginMode} onClose={() => setLoginOpen(false)} onSubmit={submitLogin} />
    <RegisterDialog open={registerOpen} onClose={() => setRegisterOpen(false)} onSubmit={submitRegistration} />
  </>
}
