import { useSearchParams } from 'react-router-dom'
import { Week } from './Week'
import { Sessions } from './Sessions'
import { GoalBanner } from '../components/GoalBanner'

/** Training tab: this week's plan and all sessions in one place (4B). */
export function Training() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'sessies' ? 'sessies' : 'week'
  return (
    <section>
      <h1>Training</h1>
      <GoalBanner />
      <div className="segtabs" role="tablist">
        <button role="tab" aria-selected={tab === 'week'} className={tab === 'week' ? 'on' : ''} onClick={() => setParams({}, { replace: true })}>Weekplan</button>
        <button role="tab" aria-selected={tab === 'sessies'} className={tab === 'sessies' ? 'on' : ''} onClick={() => setParams({ tab: 'sessies' }, { replace: true })}>Alle trainingen</button>
      </div>
      {tab === 'week' ? <Week embedded /> : <Sessions embedded />}
    </section>
  )
}
