import { BottomLine } from '../components/BottomLine'

export function Placeholder({ title, line }: { title: string; line: string }) {
  return (
    <section>
      <h1>{title}</h1>
      <BottomLine>{line}</BottomLine>
    </section>
  )
}
