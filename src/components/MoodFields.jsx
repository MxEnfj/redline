import { FEELINGS, PART_1, PART_2 } from '../mood'

function Slider({ q, value, onChange }) {
  return (
    <div className="question">
      <p id={`${q.id}-text`}>{q.text}</p>
      <input
        type="range" min="-2" max="2" step="1" value={value ?? 0}
        aria-labelledby={`${q.id}-text`}
        aria-valuetext={`${value ?? 0}`}
        onChange={(e) => onChange(q.id, Number(e.target.value))}
      />
      <div className="ends"><span>{q.left}</span><span>{q.right}</span></div>
    </div>
  )
}

export function Feelings({ value, onChange }) {
  return (
    <fieldset className="question">
      <legend>How do you feel right now?</legend>
      <div className="feelings">
        {FEELINGS.map(([id, label]) => (
          <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange('emotion', value === id ? null : id)}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function Part1({ answers, onChange }) {
  return (
    <>
      {PART_1.map((q) => <Slider key={q.id} q={q} value={answers[q.id]} onChange={onChange} />)}
      <Feelings value={answers.emotion} onChange={onChange} />
    </>
  )
}

export function Part2({ answers, onChange }) {
  return PART_2.map((q) => <Slider key={q.id} q={q} value={answers[q.id]} onChange={onChange} />)
}
