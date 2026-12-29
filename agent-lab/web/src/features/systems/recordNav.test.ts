import { beforeEach, describe, expect, it } from 'vitest'
import { backRecord, closeRecord, getRecordStack, openRecord, pushRecord, recordIds, recordKindOf, subscribeRecords } from './recordNav'

describe('record dialog navigation', () => {
  beforeEach(() => closeRecord())

  it('openRecord starts a new stack, pushRecord follows a link, backRecord returns', () => {
    openRecord({ kind: 'order', id: 'ORD-2026-0187' })
    expect(getRecordStack()).toEqual([{ kind: 'order', id: 'ORD-2026-0187' }])
    pushRecord({ kind: 'customer', id: 'CUST-1042' })
    expect(getRecordStack().map((r) => r.id)).toEqual(['ORD-2026-0187', 'CUST-1042'])
    backRecord()
    expect(getRecordStack().map((r) => r.id)).toEqual(['ORD-2026-0187'])
    openRecord({ kind: 'document', id: 'DOC-warranty-terms' })
    expect(getRecordStack()).toEqual([{ kind: 'document', id: 'DOC-warranty-terms' }])
    closeRecord()
    expect(getRecordStack()).toEqual([])
  })

  it('pushing the record that is already shown does not grow the stack', () => {
    openRecord({ kind: 'order', id: 'ORD-2026-0187' })
    pushRecord({ kind: 'order', id: 'ORD-2026-0187' })
    expect(getRecordStack()).toHaveLength(1)
  })

  it('notifies subscribers on every change', () => {
    let n = 0
    const off = subscribeRecords(() => n++)
    openRecord({ kind: 'case', id: 'CASE-2026-033' })
    pushRecord({ kind: 'customer', id: 'CUST-1051' })
    backRecord()
    closeRecord()
    off()
    openRecord({ kind: 'case', id: 'CASE-2026-033' })
    expect(n).toBe(4)
  })
})

describe('record IDs', () => {
  it('finds each ID in a text once, in order, and knows its kind', () => {
    const ids = recordIds('{"order_id":"ORD-2026-0187","w":"WAR-0031"}', 'See DOC-sb-2026-07, ORD-2026-0187 and TCK-2026-0001. Not XORD-2026-1 or CUST-12.')
    expect(ids).toEqual(['ORD-2026-0187', 'WAR-0031', 'DOC-sb-2026-07', 'TCK-2026-0001'])
    expect(ids.map(recordKindOf)).toEqual(['order', 'warranty', 'document', 'ticket'])
    expect(recordKindOf('ORD-2026-0187 ')).toBeNull()
  })
})
