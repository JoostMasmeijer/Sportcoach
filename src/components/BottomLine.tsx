import type { ReactNode } from 'react'

export type Tone = 'ok' | 'warn' | 'alert' | 'info'

/** The one-sentence conclusion at the top of every screen. */
export function BottomLine({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <p className={`bottom-line tone-${tone}`} role="status">
      {children}
    </p>
  )
}
