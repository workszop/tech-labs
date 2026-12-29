import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown, plainText } from './DocumentView'

const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text })).replace(/ class="[^"]*"/g, '')

describe('Markdown', () => {
  it('renders bold, italic and code, also in headings and lists', () => {
    expect(html('## Error `E04` and **water**')).toBe('<h3>Error <code>E04</code> and <strong>water</strong></h3>')
    expect(html('- press *Start*')).toBe('<ul><li>press <em>Start</em></li></ul>')
  })
  it('leaves single stars and stars inside code alone', () => {
    expect(html('2 * 3 * 4 and a*b*c')).toBe('<p>2 * 3 * 4 and a*b*c</p>')
    expect(html('`a **b** c`')).toBe('<p><code>a **b** c</code></p>')
  })
})

describe('plainText', () => {
  it('drops the markup of a preview and keeps other stars', () => {
    expect(plainText('## Zamówienie **ORD-2026-0187**\n\n- wyłącz *ekspres*\n1. wpisz `E04`\n2 * 3 * 4')).toBe('Zamówienie ORD-2026-0187 wyłącz ekspres 1. wpisz E04 2 * 3 * 4')
  })
})
