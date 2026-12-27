import { explain } from '../explain'
import Sheet from './Sheet'

/** How an action is scored. Opens on top of the entry's edit window. */
export default function ExplainSheet({ action, ownFx, sections = explain(action, ownFx), onClose }) {
  return (
    <Sheet title={`How ${action?.emoji ?? ''} ${action?.name ?? 'this'} scores`} onClose={onClose}>
      <div className="explain">
        {sections.map(([heading, lines]) => (
          <section key={heading}>
            <h3>{heading}</h3>
            <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>
          </section>
        ))}
        {action && 'isDefault' in action && <p className="muted small">Written from this action's settings. Long press its tile in Log power to change them.</p>}
      </div>
    </Sheet>
  )
}
