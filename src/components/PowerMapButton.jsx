/** The compass beside the gauge. Its badge shows one "!" per warning and pulses faster the more there are. */
export default function PowerMapButton({ marks, onOpen }) {
  return (
    <button type="button" className="map-button" aria-label={`Power map${marks ? `, ${marks} warning${marks > 1 ? 's' : ''}` : ''}`} onClick={onOpen}>
      <img src={`${import.meta.env.BASE_URL}power-map-icon.webp`} alt="" width="176" height="176" />
      {marks > 0 && <b className={`map-badge marks-${marks}`} aria-hidden="true">{'!'.repeat(marks)}</b>}
    </button>
  )
}
