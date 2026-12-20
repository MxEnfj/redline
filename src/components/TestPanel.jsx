const SLIDERS = [
  ['livePower', 'Live Power', 100],
  ['avgPower', 'Avg Power', 100],
  ['baseline', 'Baseline', 100],
  ['actionScore', 'Action Score', 200],
]

export default function TestPanel({ scores, onChange, onReset, onClose }) {
  return (
    <section className="test-panel" aria-label="Test panel">
      {SLIDERS.map(([key, label, max]) => (
        <label key={key}>
          <span>{label}</span>
          <input
            type="range"
            min="0"
            max={max}
            value={scores[key]}
            onChange={(e) => onChange({ ...scores, [key]: Number(e.target.value) })}
          />
          <output>{scores[key]}</output>
        </label>
      ))}
      <div className="buttons">
        <button type="button" className="btn" onClick={onReset}>Reset</button>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </section>
  )
}
