import type { CompanyDocument } from './documents'

/** The exact text that is chunked and embedded (the title is included once): the content, which starts with the title. */
export function docText(d: CompanyDocument) {
  return d.content.trimStart().startsWith(d.title) ? d.content : `${d.title}\n\n${d.content}`
}
