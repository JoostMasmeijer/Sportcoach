export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="4" y="28" width="56" height="8" rx="4" fill="#e02a2f" />
      <rect x="28" y="4" width="8" height="30" rx="4" fill="#1f5fc4" />
      <circle cx="32" cy="32" r="13" fill="#fff" stroke="#1b1b1f" strokeWidth="3" />
      <circle cx="32" cy="32" r="4" fill="#1b1b1f" />
      <path d="M32 19v-6M45 32h6M19 32h-6M41 23l4-4M23 23l-4-4" stroke="#1b1b1f" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
