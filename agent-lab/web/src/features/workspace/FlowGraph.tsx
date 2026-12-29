/**
 * The execution graph: Customer, AI Agent, the seven company systems on an arc
 * and the Final response. Every node state and edge animation comes from the
 * selected run's recorded events (`TraceView`). Nodes are buttons, so they are
 * reachable with Tab and selectable with Enter; nodes cannot be dragged.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { BaseEdge, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, getBezierPath, getViewportForBounds, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import {
  BookText, Bot, Check, Contact, MessageSquareText, Package, PauseCircle, Receipt, ShieldCheck, Ticket, Truck, User, X, type LucideIcon,
} from 'lucide-react'
import { TOOLS, type SystemId } from '@shared/tools'
import { cn } from '@/lib/utils'
import { useT } from '@/i18n'
import { SYSTEM_IDS, type NodeId, type NodeStatus, type TraceView } from './trace'

export const SYSTEM_ICON: Record<SystemId, LucideIcon> = {
  orders: Receipt,
  products: Package,
  warranty: ShieldCheck,
  logistics: Truck,
  crm: Contact,
  knowledge: BookText,
  tickets: Ticket,
}

// ---------------------------------------------------------------- layout

type Layout = Record<NodeId, { x: number; y: number }>
const WIDTH = { customer: 88, agent: 116, final: 116, system: 176 }
const systems = (at: (i: number) => { x: number; y: number }) => Object.fromEntries(SYSTEM_IDS.map((id, i) => [id, at(i)])) as Record<SystemId, { x: number; y: number }>

/** Narrow panels (phone): one column on an arc, the middle systems further right. */
const ARC = [0, 16, 26, 30, 26, 16, 0]
const TALL: Layout = {
  customer: { x: 0, y: 196 },
  agent: { x: 114, y: 178 },
  final: { x: 114, y: 352 },
  ...systems((i) => ({ x: 270 + ARC[i]!, y: i * 68 })),
}

/**
 * Wide panels: two columns, half a row apart, so the map stays low and leaves room
 * for the timeline. The arrows to the second column run between the tiles of the first.
 */
const COLUMN_1 = 268
const ROW = 72
const FIRST_COLUMN = 4
const WIDE: Layout = {
  customer: { x: 0, y: 66 },
  agent: { x: 114, y: 50 },
  final: { x: 114, y: 214 },
  ...systems((i) => (i < FIRST_COLUMN ? { x: COLUMN_1, y: i * ROW } : { x: COLUMN_1 + WIDTH.system + 30, y: (i - FIRST_COLUMN + 0.5) * ROW })),
}
/** Panel width from which the wide layout is used. */
const WIDE_FROM = 440
/** Space the tiles take in each layout (a tile is at most 62 high). */
const TALL_SIZE = { width: 476, height: 470 }
const WIDE_SIZE = { width: 650, height: 278 }
const ZOOM = { min: 0.3, max: 1.15 }

/**
 * The nodes never change: what they show comes from `GraphContext`. React Flow hides a node
 * until it has measured it and forgets the size when it gets a new node object without one;
 * nodes rebuilt on every trace event could stay hidden for good.
 */
const toNodes = (layout: Layout): Node[] =>
  (['customer', 'agent', ...SYSTEM_IDS, 'final'] as NodeId[]).map((id) => ({
    id,
    type: id === 'customer' || id === 'agent' || id === 'final' ? id : 'system',
    position: layout[id],
    draggable: false,
    selectable: false,
    focusable: false,
    data: {},
  }))
const TALL_NODES = toNodes(TALL)
const WIDE_NODES = toNodes(WIDE)

// React Flow draws edges in SVG with colours passed from JS: literal edulab hex (tokens in index.css).
const EDGE = {
  idle: '#C9C2B7', // --line-2
  base: '#857C69', // --line-strong
  ink: '#1C1917', // --ink
  done: '#078342', // --green-600
  error: '#C92823', // --red-600
  warn: '#625B53', // --ink-3
}

// ---------------------------------------------------------------- node look

/** Whole-contour state styles (never a coloured side): see the edulab "full contours only" rule. */
const NODE_STATE: Record<NodeStatus | 'off', string> = {
  idle: 'border border-border bg-card',
  active: 'border border-foreground bg-card wl-active',
  waiting: 'border border-foreground bg-primary text-primary-foreground',
  done: 'border-2 border-ok bg-card',
  error: 'border-2 border-danger bg-card',
  warning: 'border-2 border-[var(--yellow-600)] bg-card',
  neutral: 'border border-input bg-subtle',
  off: 'border-[1.5px] border-dashed border-input bg-subtle text-[var(--ink-2)]',
}
const PILL: Record<NodeStatus | 'off', string> = {
  idle: 'bg-muted text-foreground',
  active: 'bg-primary text-primary-foreground',
  waiting: 'bg-foreground text-[var(--yellow)]',
  done: 'bg-ok text-[var(--green-ink)]',
  error: 'bg-danger text-[var(--red-ink)]',
  warning: 'bg-primary text-primary-foreground',
  neutral: 'bg-muted text-foreground',
  off: 'bg-muted text-foreground',
}

const GraphContext = createContext<FlowGraphProps | null>(null)
const useGraph = () => useContext(GraphContext)!

function Pill({ tone, children }: { tone: NodeStatus | 'off'; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 font-mono text-[9.5px] font-medium uppercase leading-[15px] tracking-[0.04em] [&_svg]:size-2.5', PILL[tone])}>
      {children}
    </span>
  )
}

function Shell({ node, status, width, label, children }: { node: NodeId; status: NodeStatus | 'off'; width: number; label: string; children: React.ReactNode }) {
  const { highlighted, onSelect } = useGraph()
  const selected = highlighted === node
  return (
    <button
      type="button"
      onClick={() => onSelect(node)}
      aria-pressed={selected}
      aria-label={label}
      data-node={node}
      data-state={status}
      style={{ width }}
      className={cn(
        'nodrag nopan block cursor-pointer rounded-[12px] px-2 py-1.5 text-left shadow-sm transition-colors',
        NODE_STATE[status],
        selected && 'outline-2 outline-offset-[3px] outline-foreground',
      )}
    >
      {children}
    </button>
  )
}

const handle = '!size-1.5 !min-h-0 !min-w-0 !border-0 !bg-[var(--line-strong)] !opacity-0'

function SystemNode({ id }: NodeProps) {
  const { flow: tx, learn: learnTx } = useT()
  const { trace } = useGraph()
  const sys = trace.systems[id as SystemId]
  const Icon = SYSTEM_ICON[sys.id]
  const status: NodeStatus | 'off' = sys.status === 'idle' && sys.off ? 'off' : sys.status
  const name = tx.nodes.systems[sys.id]
  const n = sys.calls.length
  const last = sys.last
  const summary =
    status === 'off'
      ? tx.state.offHint
      : status === 'active' || status === 'waiting'
        ? last?.name
        : // a neutral result (not run, result not recorded) has nothing to add to its state word
          status === 'idle' || status === 'neutral'
          ? null
          : last?.result?.summary
  const stateWord = status === 'off' ? tx.state.off : tx.state[status]
  // Some (not all) tools of this system were switched off for the run.
  const someOff = TOOLS.filter((t) => t.system === sys.id && !trace.enabledTools.includes(t.name)).length
  const someOffText = learnTx.tools.nodeSomeOff(someOff)
  return (
    <Shell node={sys.id} status={status} width={WIDTH.system} label={`${name}: ${stateWord}${n ? `, ${tx.calls(n)}` : ''}${summary ? `. ${summary}` : ''}${status === 'idle' && someOff ? `. ${someOffText}` : ''}`}>
      <Handle type="target" position={Position.Left} className={handle} isConnectable={false} />
      <div className="flex h-[26px] items-center gap-1.5">
        <span aria-hidden="true" className={cn('inline-grid size-[22px] shrink-0 place-items-center rounded-md [&_svg]:size-3.5', status === 'off' ? 'bg-muted text-foreground' : 'bg-doc text-[var(--blue-ink)]')}>
          <Icon />
        </span>
        <span className="line-clamp-2 min-w-0 flex-1 font-display text-[11.5px] font-bold leading-[13px]">{name}</span>
      </div>
      <div className="mt-1 flex h-[15px] min-w-0 items-center gap-1">
        {status === 'idle' ? (
          <span className="truncate text-[10px] leading-[15px] text-muted-foreground">{someOff ? someOffText : tx.state.idle}</span>
        ) : (
          <>
            <Pill tone={status}>
              {status === 'done' && <Check aria-hidden="true" />}
              {status === 'error' && <X aria-hidden="true" />}
              {status === 'done' ? `${n}×` : stateWord}
            </Pill>
            {status === 'error' && n > 1 && <span className="shrink-0 font-mono text-[9.5px]">{n}×</span>}
            {summary && <span className={cn('min-w-0 truncate text-[10px] leading-[15px]', status === 'active' || status === 'waiting' ? 'font-mono' : '', status === 'waiting' ? '' : 'text-[var(--ink-2)]')}>{summary}</span>}
          </>
        )}
      </div>
    </Shell>
  )
}

function AgentNode() {
  const tx = useT().flow
  const { trace, model } = useGraph()
  const a = trace.agent
  const rejected = a.rejected.length
  return (
    <Shell node="agent" status={a.status} width={WIDTH.agent} label={`${tx.nodes.agent}: ${a.step ? tx.agent.step(a.step) : tx.agent.noStep}, ${tx.agent.phase[a.phase]}${model ? `, ${tx.agent.model} ${model}` : ''}${rejected ? `, ${tx.agent.rejected(rejected)}` : ''}`}>
      <Handle type="target" position={Position.Left} className={handle} isConnectable={false} />
      <Handle type="source" position={Position.Right} className={handle} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handle} isConnectable={false} />
      <div className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-grid size-[26px] shrink-0 place-items-center rounded-md bg-query text-[var(--grape-ink)] [&_svg]:size-4"><Bot /></span>
        <span className="font-display text-[12.5px] font-bold leading-tight">{tx.nodes.agent}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <Pill tone={a.status === 'idle' ? 'idle' : a.status}>{a.step ? tx.agent.step(a.step) : tx.agent.noStep}</Pill>
      </div>
      <div className="mt-1 text-[10px] leading-tight text-[var(--ink-2)]">{tx.agent.phase[a.phase]}</div>
      {model && <div className="mt-0.5 truncate font-mono text-[9px] leading-tight text-muted-foreground" title={model}>{model}</div>}
      {rejected > 0 && (
        <div className="mt-1"><Pill tone="error"><X aria-hidden="true" />{tx.agent.rejected(rejected)}</Pill></div>
      )}
    </Shell>
  )
}

function CustomerNode() {
  const tx = useT().flow
  const c = useGraph().trace.customer
  return (
    <Shell node="customer" status="idle" width={WIDTH.customer} label={`${tx.nodes.customer}${c.customerId ? ` ${c.customerId}` : ''}: ${c.status === 'done' ? tx.customerNode.sent : tx.customerNode.none}`}>
      <Handle type="source" position={Position.Right} className={handle} isConnectable={false} />
      <Handle type="target" position={Position.Bottom} id="bottom" className={handle} isConnectable={false} />
      <span aria-hidden="true" className="inline-grid size-[26px] place-items-center rounded-md bg-foreground text-[var(--yellow)] [&_svg]:size-4"><User /></span>
      <div className="mt-1 font-display text-[12.5px] font-bold leading-tight">{tx.nodes.customer}</div>
      {c.customerId && <div className="truncate font-mono text-[9.5px] leading-tight text-[var(--ink-2)]">{c.customerId}</div>}
    </Shell>
  )
}

function FinalNode() {
  const tx = useT().flow
  const f = useGraph().trace.final
  const word = f.outcome ? tx.finalNode[f.outcome] : tx.finalNode.pending
  return (
    <Shell node="final" status={f.status} width={WIDTH.final} label={`${tx.nodes.final}: ${word}`}>
      <Handle type="target" position={Position.Top} className={handle} isConnectable={false} />
      <Handle type="source" position={Position.Left} className={handle} isConnectable={false} />
      <div className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-grid size-[22px] shrink-0 place-items-center rounded-md bg-foreground text-[var(--yellow)] [&_svg]:size-3.5"><MessageSquareText /></span>
        <span className="font-display text-[11.5px] font-bold leading-[13px]">{tx.nodes.final}</span>
      </div>
      <div className="mt-1">
        {f.status === 'idle' ? (
          <span className="text-[10px] text-muted-foreground">{word}</span>
        ) : (
          <Pill tone={f.status}>
            {f.status === 'done' ? <Check aria-hidden="true" /> : f.status === 'error' ? <X aria-hidden="true" /> : <PauseCircle aria-hidden="true" />}
            {word}
          </Pill>
        )}
      </div>
    </Shell>
  )
}

const nodeTypes = { system: SystemNode, agent: AgentNode, customer: CustomerNode, final: FinalNode }

// ---------------------------------------------------------------- edges

/** To the second column of the wide layout: a curve up to the first column, then straight on between its tiles. */
function BetweenTiles({ sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const x = COLUMN_1 - 4
  const [curve] = getBezierPath({ sourceX, sourceY, sourcePosition: Position.Right, targetX: x, targetY, targetPosition: Position.Left })
  return <BaseEdge path={`${curve} L${targetX},${targetY}`} style={style} markerEnd={markerEnd} />
}
const edgeTypes = { between: BetweenTiles }

function edgeStyle(status: NodeStatus | 'off', reduced: boolean): Pick<Edge, 'animated' | 'style' | 'markerEnd'> {
  const map: Record<NodeStatus | 'off', { stroke: string; width: number; dash?: string }> = {
    idle: { stroke: EDGE.idle, width: 1.25 },
    off: { stroke: EDGE.idle, width: 1.25, dash: '3 4' },
    active: { stroke: EDGE.ink, width: 2 },
    waiting: { stroke: EDGE.ink, width: 2, dash: '2 3' },
    done: { stroke: EDGE.done, width: 1.75 },
    error: { stroke: EDGE.error, width: 1.75 },
    warning: { stroke: EDGE.warn, width: 1.5, dash: '5 3' },
    neutral: { stroke: EDGE.base, width: 1.25, dash: '5 3' },
  }
  const m = map[status]
  return {
    // Only a call in progress (an event says so) animates its edge, and never with reduced motion.
    animated: status === 'active' && !reduced,
    style: { stroke: m.stroke, strokeWidth: status === 'active' && reduced ? 2.5 : m.width, ...(m.dash ? { strokeDasharray: m.dash } : {}) },
    markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: m.stroke },
  }
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const fn = () => setReduced(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  return reduced
}

// ---------------------------------------------------------------- graph

export interface FlowGraphProps {
  trace: TraceView
  model: string
  highlighted: NodeId | null
  onSelect: (node: NodeId) => void
}

export function FlowGraph(props: FlowGraphProps) {
  return (
    <ReactFlowProvider>
      <GraphContext.Provider value={props}>
        <Graph trace={props.trace} />
      </GraphContext.Provider>
    </ReactFlowProvider>
  )
}

function Graph({ trace }: { trace: TraceView }) {
  const tx = useT().flow
  const reduced = useReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  const rf = useReactFlow()

  const [wide, setWide] = useState(true)

  const edges: Edge[] = useMemo(() => {
    const sysEdges = SYSTEM_IDS.map((id, i) => {
      const s = trace.systems[id]
      return { id: `agent-${id}`, source: 'agent', target: id, ...(wide && i >= FIRST_COLUMN ? { type: 'between' } : {}), ...edgeStyle(s.status === 'idle' && s.off ? 'off' : s.status, reduced) }
    })
    const started: NodeStatus = trace.started ? 'done' : 'idle'
    return [
      { id: 'customer-agent', source: 'customer', target: 'agent', ...edgeStyle(started, reduced), ...(trace.started ? { style: { stroke: EDGE.ink, strokeWidth: 1.5 }, markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: EDGE.ink } } : {}) },
      ...sysEdges,
      { id: 'agent-final', source: 'agent', sourceHandle: 'bottom', target: 'final', ...edgeStyle(trace.final.status, reduced) },
      { id: 'final-customer', source: 'final', target: 'customer', targetHandle: 'bottom', type: 'smoothstep', ...edgeStyle(trace.final.status, reduced) },
    ]
  }, [trace, reduced, wide])

  // Fit the layout into the panel whenever the panel changes size (resize handle, tabs, window) or the layout changes.
  useEffect(() => {
    const el = box.current
    if (!el) return
    let frame = 0
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0) setWide(el.clientWidth >= WIDE_FROM)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // Not `fitView`: during a resize it still knows the previous panel size and cuts tiles off.
        if (el.clientWidth > 0 && el.clientHeight > 0) void rf.setViewport(getViewportForBounds({ x: 0, y: 0, ...(wide ? WIDE_SIZE : TALL_SIZE) }, el.clientWidth, el.clientHeight, ZOOM.min, ZOOM.max, 10))
      })
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [rf, wide])

  return (
    <div ref={box} className="relative h-full w-full" role="group" aria-label={tx.panel.graphLabel} data-testid="flow-graph">
      <ReactFlow
        nodes={wide ? WIDE_NODES : TALL_NODES}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        disableKeyboardA11y
        panOnDrag={false}
        panOnScroll={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
        minZoom={ZOOM.min}
        maxZoom={ZOOM.max}
        attributionPosition="bottom-left"
      />
    </div>
  )
}
