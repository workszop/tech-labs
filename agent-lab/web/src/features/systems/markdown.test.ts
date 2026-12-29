import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown } from './DocumentView'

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
