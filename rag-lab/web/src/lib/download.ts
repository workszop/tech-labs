/** Save a CSV in the browser as `<baseName>-YYYY-MM-DD-HH-MM.csv` (UTC time, like both exports always did). */
export function downloadCsv(csv: string, baseName: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${baseName}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
