export type RecoveryColor = 'green' | 'orange' | 'red'

export interface RecoveryInput {
  nightlyRechargeStatus: number | null // 1 very poor … 6 very good
  ansChargeStatus: number | null // 1 much below usual … 5 much above usual
  sleepScore: number | null // 1–100
  sleepDurationS: number | null
}

const NR_NL = ['', 'zeer slecht', 'slecht', 'matig', 'oké', 'goed', 'zeer goed']

/** Morning check: traffic light plus one sentence. */
export function recoveryStatus(r: RecoveryInput): { status: RecoveryColor; reason: string } | null {
  const { nightlyRechargeStatus: nr, ansChargeStatus: ans, sleepScore: sleep } = r
  if (nr == null && ans == null && sleep == null) return null
  const nrTxt = nr != null ? `Nightly Recharge ${NR_NL[nr] ?? nr}` : null
  if ((nr != null && nr <= 2) || ans === 1) {
    return { status: 'red', reason: `${nrTxt ?? 'Herstel'}${ans === 1 ? ', zenuwstelsel ver onder normaal' : ''}: kies rust of rustig joggen.` }
  }
  if (nr === 3 || ans === 2 || (sleep != null && sleep < 60) || (r.sleepDurationS != null && r.sleepDurationS < 6 * 3600)) {
    const why = [nrTxt && nr === 3 ? nrTxt : null, ans === 2 ? 'zenuwstelsel onder normaal' : null,
      sleep != null && sleep < 60 ? `slaapscore ${sleep}` : null,
      r.sleepDurationS != null && r.sleepDurationS < 6 * 3600 ? `${Math.round((r.sleepDurationS / 3600) * 10) / 10} uur geslapen` : null]
      .filter(Boolean).join(', ')
    return { status: 'orange', reason: `${why.charAt(0).toUpperCase()}${why.slice(1)}: rustig aan, geen extra intensiteit.` }
  }
  return { status: 'green', reason: `${nrTxt ?? 'Herstel in orde'}: je kunt de geplande training doen.` }
}

/** Recovery red + intensive session planned → advise to replace. */
export function recoveryAdvice(status: RecoveryColor | null, plannedType: string | null): string | null {
  if (status !== 'red' || !plannedType) return null
  if (['interval', 'tempo', 'race', 'long'].includes(plannedType)) {
    return 'Herstel is rood en er staat een zware sessie gepland: vervang die door een korte easy run of rust.'
  }
  return null
}
