import { useState } from 'react'

export default function DeleteButton({ question, onDelete }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return <button type="button" className="btn danger" onClick={() => setAsking(true)}>Delete</button>
  }
  return (
    <div className="confirm" role="alert">
      <p>{question}</p>
      <div className="buttons">
        <button type="button" className="btn" onClick={() => setAsking(false)}>Keep</button>
        <button type="button" className="btn primary" onClick={onDelete}>Delete</button>
      </div>
    </div>
  )
}
