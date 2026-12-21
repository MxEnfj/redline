export const TrashIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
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
