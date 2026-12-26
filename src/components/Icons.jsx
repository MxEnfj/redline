export const TrashIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
  </svg>
)

export const GearIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M10.2 3h3.6l.5 2.6 1.7.95 2.5-.9 1.8 3.1-2 1.75v2l2 1.75-1.8 3.1-2.5-.9-1.7.95-.5 2.6h-3.6l-.5-2.6-1.7-.95-2.5.9-1.8-3.1 2-1.75v-2l-2-1.75 1.8-3.1 2.5.9 1.7-.95Z" />
    <circle cx="12" cy="11.5" r="2.8" />
  </svg>
)

export const NoteIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 11.5V6.5A2 2 0 0 0 17 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h5M8 9h7M8 13h4M14 19.5l.6-2.6 4.6-4.6 2 2-4.6 4.6Z" />
  </svg>
)

/**
 * The protocol mark: a solid black wrench in a white circle. Drawn, not the 🔧 emoji, so it looks the
 * same on every phone.
 */
export const ProtocolIcon = ({ size = 20, className = '' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className={`protocol-icon ${className}`}>
    <circle cx="12" cy="12" r="12" fill="#fff" />
    <g transform="rotate(45 12 12)">
      <path fill="#000" d="M12 3.1a4.1 4.1 0 0 0-1.45 7.94v8.2a1.45 1.45 0 0 0 2.9 0v-8.2A4.1 4.1 0 0 0 12 3.1Z" />
      <path fill="#fff" d="M10.85 2.4h2.3v3.3a1.15 1.15 0 0 1-2.3 0Z" />
    </g>
  </svg>
)
