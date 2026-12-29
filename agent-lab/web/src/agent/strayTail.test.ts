import { expect, it } from 'vitest'
import { withoutStrayTail } from './strayTail'

const Q = 'Chcę zwrócić ekspres. Jak to zrobić?'

it('cuts stray characters off the end of an answer', () => {
  expect(withoutStrayTail('Podaj numer **ORD-2026-0187**. Зам♀♀♀♀', Q)).toBe('Podaj numer **ORD-2026-0187**.')
  expect(withoutStrayTail('Give the order number.\n\n♀♀♀♀', Q)).toBe('Give the order number.')
  expect(withoutStrayTail('Podaj numer zamówienia 的的', Q)).toBe('Podaj numer zamówienia')
})

it.each([
  ['a normal answer', 'Gwarancja trwa do 2 grudnia 2026 r.', Q],
  ['a unit, an emoji and closing marks', 'Opór wynosi 10 Ω. Powodzenia! 🙂 **(„tak”)**', Q],
  ['an answer in another language', 'Гарантія діє до 2 грудня. Замовлення ORD-2026-0187 доставлено.', 'Відповідай українською'],
  ['an answer in the language the customer asked for in Latin letters', 'Замовлення ORD-2026-0187 доставлено.', 'Odpowiedz po ukraińsku'],
  ['nothing but foreign characters', 'Зам', Q],
])('leaves %s alone', (_, answer, question) => {
  expect(withoutStrayTail(answer, question)).toBe(answer)
})
