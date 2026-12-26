import { useState } from 'react'
import type { InspectNode } from '../../../shared/types'

interface ValueInspectorProps {
  root: InspectNode
}

interface NodeProps {
  node: InspectNode
  path: string
  label?: string
  depth: number
}

function NodeView({ node, path, label, depth }: NodeProps) {
  const children = node.entries ?? []
  const expandable = children.length > 0
  const [open, setOpen] = useState(depth < 1)

  return (
    <div className={`inspect-node inspect-kind-${node.kind} ${node.circular ? 'is-circular' : ''}`}>
      <div className="inspect-row">
        {expandable ? (
          <button
            type="button"
            className="inspect-toggle"
            aria-expanded={open}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${label ?? node.preview}`}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="inspect-arrow" aria-hidden="true">
              {open ? '▾' : '▸'}
            </span>
          </button>
        ) : (
          <span className="inspect-toggle-spacer" aria-hidden="true">
            ·
          </span>
        )}
        <span className="inspect-line">
          {label !== undefined && <span className="inspect-key">{label}: </span>}
          <span className="inspect-preview">{node.preview}</span>
          {node.custom && <span className="inspect-badge">custom</span>}
          {node.truncated && <span className="inspect-badge muted">truncated</span>}
        </span>
      </div>
      {expandable && open && (
        <div className="inspect-children" role="group">
          {children.map((entry, index) => (
            <NodeView
              key={`${entry.key}-${index}`}
              node={entry.value}
              path={`${path}.${index}`}
              label={entry.key}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Expandable console value graph. Branches render only when expanded. */
export function ValueInspector({ root }: ValueInspectorProps) {
  return (
    <div className="value-inspector" aria-label="Value inspector">
      <NodeView node={root} path="root" depth={0} />
    </div>
  )
}
