// Derived numbers and the status line. Power itself comes from engine.js.

/** Act at or above this Power, rest below it. Fixed on purpose: a high baseline shouldn't turn a strong day into rest. */
export const ACT_LINE = 50

export const DEFAULT_SCORES = {
  livePower: 50, // Power right now, 0 to 100
  avgPower: 50, // today's average Power, 0 to 100
  baseline: 50, // 4 week Power average, 0 to 100
  actionScore: 0, // today's Action Score, 0 and up, or null on a rest day
}

export function derive({ livePower, avgPower, baseline, actionScore }) {
  return {
    potential: avgPower === 0 || actionScore === null ? null : Math.round((actionScore / avgPower) * 100),
    baselineDiff: baseline === 0 ? null : Math.round(((livePower - baseline) / baseline) * 100),
    status: getStatus({ livePower, avgPower, baseline, actionScore }),
  }
}

function getStatus({ livePower, avgPower, baseline, actionScore }) {
  const over = Math.round(actionScore - avgPower)
  if (actionScore > 100) return { text: `Redline · Overwork +${over}`, red: true }
  if (actionScore > avgPower) return { text: `Overwork +${over}`, red: true }
  return { text: `${livePower >= baseline ? 'Above' : 'Below'} your Power baseline · ${livePower >= ACT_LINE ? 'act' : 'rest'}`, red: false }
}

export function formatDiff(diff) {
  if (diff === null) return ''
  return `(${diff > 0 ? '+' : ''}${diff}%)`
}
