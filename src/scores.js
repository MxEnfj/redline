// The only place score values come from. Replace the body of getScores() with
// real formulas later; the UI reads nothing else.

export const DEFAULT_SCORES = {
  livePower: 50, // Power right now, 0 to 100
  avgPower: 50, // today's average Power, 0 to 100
  baseline: 50, // 4 week Power average, 0 to 100
  actionScore: 0, // today's Action Score, 0 and up
}

export function getScores() {
  return { ...DEFAULT_SCORES }
}

export function derive({ livePower, avgPower, baseline, actionScore }) {
  return {
    potential: avgPower === 0 ? null : Math.round((actionScore / avgPower) * 100),
    baselineDiff: baseline === 0 ? null : Math.round(((livePower - baseline) / baseline) * 100),
    status: getStatus({ livePower, avgPower, baseline, actionScore }),
  }
}

function getStatus({ livePower, avgPower, baseline, actionScore }) {
  const over = Math.round(actionScore - avgPower)
  if (actionScore > 100) return { text: `Redline · Overwork +${over}`, red: true }
  if (actionScore > avgPower) return { text: `Overwork +${over}`, red: true }
  if (livePower >= baseline) return { text: 'Above your Power baseline · act', red: false }
  return { text: 'Below your Power baseline', red: false }
}

export function formatDiff(diff) {
  if (diff === null) return ''
  return `(${diff > 0 ? '+' : ''}${diff}%)`
}
