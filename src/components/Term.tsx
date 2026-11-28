import type { ReactNode } from 'react'

/** Plain-language label with the technical term small underneath (2C). */
export function Term({ children, term }: { children: ReactNode; term?: string }) {
  return <>{children}{term && <span className="term">{term}</span>}</>
}
