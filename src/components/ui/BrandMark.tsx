/** Marca local: uma página com checklist. Nenhum recurso externo. */
export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand-mark ${className}`.trim()} aria-hidden="true">
      <svg viewBox="0 0 32 32" role="presentation" focusable="false">
        <path
          d="M8 2.75h10.6L24 8.2V27a2.25 2.25 0 0 1-2.25 2.25H8A2.25 2.25 0 0 1 5.75 27V5A2.25 2.25 0 0 1 8 2.75Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M18.4 3v5.4H23.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <rect x="9.4" y="12.2" width="4" height="4" rx="1" fill="currentColor" />
        <path d="m10.4 14.2 1.1 1.1 2.1-2.2" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16.3 14.2h6.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="9.4" y="19" width="4" height="4" rx="1" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M16.3 21h6.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  )
}
