/**
 * Semantic search over the indexed service knowledge base, used by the agent's
 * `search_service_knowledge` tool.
 *
 * The query text is `query`, plus the product model and error code when given,
 * embedded as one string. Every chunk of the language is scored by exact cosine
 * similarity. A product model only filters (documents that apply to all products
 * or to that model; see `productModel.ts` for inexact and unknown names); there is no lookup table from error codes to answers, so
 * what the agent gets is exactly what retrieval finds. Superseded documents stay
 * searchable and are returned flagged, so the agent has to notice the newer one.
 *
 * With an error code the search also returns the other sections of the best current
 * document written for the model (`completesDocument`): the passage that names the code
 * ranks first, while the steps to follow stand in the sections after it.
 */
import type { Lang } from '@shared/api-types'
import type { KnowledgeHit } from '@/data/kb/types'
import { kbDb } from './db'
import { loadCorpus, type EmbedFn } from './indexer'
import { matchProductModel } from './productModel'
import { rankBySimilarity, selectTopK } from './similarity'

export type { KnowledgeHit }
export type { EmbedFn, IndexInfo, StoredChunk } from './indexer'
export { chunksOf, indexKnowledgeBase, indexStatus } from './indexer'

export const KB_DEFAULT_K = 5

/**
 * The index for the language is missing or stale (other embedding model, older
 * documents). Carries `code: 'index_not_ready'`, which the tool layer passes
 * through as the error code of the tool result.
 */
export class KbNotReadyError extends Error {
  readonly code = 'index_not_ready' as const
  constructor(
    public readonly reason: 'missing' | 'stale',
    public readonly lang: Lang,
  ) {
    super(
      reason === 'missing'
        ? `The service knowledge base has not been indexed for language "${lang}" yet. Index it in the Knowledge system, then search again.`
        : `The service knowledge base index for language "${lang}" is out of date (built with another embedding model or for older documents). Re-index it, then search again.`,
    )
    this.name = 'KbNotReadyError'
  }
}

export async function searchKnowledge(
  q: { query: string; productModel?: string; errorCode?: string },
  opts: { lang: Lang; embed: EmbedFn; k?: number },
): Promise<KnowledgeHit[]> {
  const { lang, embed } = opts
  const meta = await kbDb.meta.get(lang)
  if (!meta) throw new KbNotReadyError('missing', lang)
  const corpus = await loadCorpus(lang)
  if (meta.corpusHash !== corpus.corpusHash) throw new KbNotReadyError('stale', lang)
  if (embed.model && embed.model !== meta.model) throw new KbNotReadyError('stale', lang)

  const text = [q.query, q.productModel, q.errorCode].map((s) => s?.trim()).filter(Boolean).join(' ')
  const res = await embed([text], lang)
  const queryVector = res.embeddings[0]
  if (res.model !== meta.model || !queryVector || queryVector.length !== meta.dimensions) throw new KbNotReadyError('stale', lang)

  const stored = await kbDb.vectors.bulkGet(corpus.chunks.map((c) => [lang, meta.model, c.hash] as [Lang, string, string]))
  if (stored.some((v) => !v)) throw new KbNotReadyError('stale', lang)

  const match = q.productModel?.trim() ? matchProductModel(q.productModel) : null
  const models = match && match.kind !== 'unknown' ? new Set(match.models) : null
  const items = corpus.chunks
    .map((chunk, i) => ({ id: chunk.chunkId, chunk, vector: stored[i]!.vector }))
    .filter(({ chunk }) => {
      if (!models) return true
      const applies = corpus.docs.get(chunk.docId)!.appliesTo
      return applies.length === 0 || applies.some((m) => models.has(m))
    })

  const ranked = rankBySimilarity(queryVector, items)
  const top = selectTopK(ranked, opts.k ?? KB_DEFAULT_K)
  const isGuide = (docId: string) => {
    const doc = corpus.docs.get(docId)!
    return doc.status === 'current' && (doc.authority === 'model_specific' || doc.authority === 'service_bulletin')
  }
  const guide = q.errorCode?.trim() ? top.find(({ item }) => isGuide(item.chunk.docId))?.item.chunk.docId : undefined
  const rest = ranked
    .filter((r) => r.item.chunk.docId === guide && !top.includes(r))
    .sort((a, b) => a.item.chunk.index - b.item.chunk.index)

  return [...top, ...rest].map((r) => {
    const { chunk } = r.item
    const doc = corpus.docs.get(chunk.docId)!
    return {
      chunkId: chunk.chunkId,
      docId: doc.id,
      docTitle: doc.title,
      section: chunk.section,
      text: chunk.text,
      score: Math.round(r.score * 1e4) / 1e4,
      authority: doc.authority,
      status: doc.status,
      ...(doc.supersededBy ? { supersededBy: doc.supersededBy } : {}),
      ...(rest.includes(r) ? { completesDocument: true as const } : {}),
      appliesTo: doc.appliesTo,
      effectiveDate: doc.effectiveDate,
    }
  })
}
