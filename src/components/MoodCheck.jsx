import { useEffect, useRef, useState } from 'react'
import { PART_1 } from '../mood'
import { Part1, Part2 } from './MoodFields'

const START = Object.fromEntries([...PART_1.map((q) => [q.id, 0]), ['emotion', null]])

/** Full-screen survey: part 1, a "sufficient" stop, then the optional part 2. */
export default function MoodCheck({ onSave, onClose }) {
  const ref = useRef(null)
  const [step, setStep] = useState('part1')
  const [answers, setAnswers] = useState(START)
  const set = (id, value) => setAnswers((a) => ({ ...a, [id]: value }))

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current.querySelector('.survey-body')?.scrollTo(0, 0)
  }, [step])

  return (
    <dialog ref={ref} className="survey" aria-label="Mood check" onCancel={(e) => { e.preventDefault(); onClose() }}>
      <header className="survey-head">
        <h2 tabIndex={-1} autoFocus>🙂 Mood check</h2>
        <span className="muted">{step === 'part2' ? 'Part 2 of 2' : 'Part 1 of 2'}</span>
        <button type="button" className="sheet-close" aria-label="Close without saving" onClick={onClose}>×</button>
      </header>

      <div className="survey-body">
        {step === 'part1' && <Part1 answers={answers} onChange={set} />}
        {step === 'enough' && (
          <div className="enough">
            <p className="enough-title">Sufficient</p>
            <p className="muted">That's enough for today's reading. Part 2 adds three more questions.</p>
          </div>
        )}
        {step === 'part2' && <Part2 answers={answers} onChange={set} />}
      </div>

      <footer className="survey-foot">
        {step === 'part1' && <button type="button" className="btn primary" onClick={() => setStep('enough')}>Next</button>}
        {step === 'enough' && (
          <div className="buttons">
            <button type="button" className="btn" onClick={() => { setAnswers((a) => ({ ...a, q9: 0, q10: 0, q11: 0 })); setStep('part2') }}>Continue</button>
            <button type="button" className="btn primary" onClick={() => onSave(answers)}>Finish</button>
          </div>
        )}
        {step === 'part2' && <button type="button" className="btn primary" onClick={() => onSave(answers)}>Finish</button>}
      </footer>
    </dialog>
  )
}
