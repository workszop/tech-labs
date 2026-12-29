/**
 * Reads the free-text `product_model` argument of the knowledge search. Models
 * (and customers) shorten names, so "Barista 500" must not silently hide every
 * document about the Barista Pro 500.
 */
import { PRODUCTS } from '@/data/company/products'

export interface ModelMatch {
  /**
   * `exact`: a catalogue name (case, spacing and the brand name do not matter);
   * `similar`: every word given occurs in the name of these models;
   * `unknown`: no model fits, so the search is not filtered.
   */
  kind: 'exact' | 'similar' | 'unknown'
  /** The name as it was given. */
  asked: string
  /** Matching catalogue names; empty when unknown. */
  models: string[]
}

/** Lowercase, single spaces, without the brand prefix: "Northstar PureAir 300" and "pureair 300" match. */
export function normalizeModel(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^northstar /, '')
}

const CATALOGUE = PRODUCTS.map((p) => ({ name: p.model, key: normalizeModel(p.model) }))

export function matchProductModel(asked: string): ModelMatch {
  const key = normalizeModel(asked)
  const exact = CATALOGUE.filter((m) => m.key === key)
  if (exact.length) return { kind: 'exact', asked, models: exact.map((m) => m.name) }
  const words = key.split(' ').filter(Boolean)
  const similar = words.length ? CATALOGUE.filter((m) => words.every((w) => m.key.split(' ').includes(w))) : []
  return similar.length ? { kind: 'similar', asked, models: similar.map((m) => m.name) } : { kind: 'unknown', asked, models: [] }
}
