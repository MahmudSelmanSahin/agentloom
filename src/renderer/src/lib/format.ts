export function formatUsd(value: number): string {
  if (value === 0) return '$0'
  if (value < 0.001) return '<$0.001'
  return `$${value < 1 ? value.toFixed(3) : value.toFixed(2)}`
}

export function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`
}

export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value)
}
