import type { Lang } from '../lang'
import { useStore } from '../store'
import { en, type Dict } from './en'
import { pl } from './pl'

const DICTS: Record<Lang, Dict> = { en, pl }
export function useT(): Dict { return DICTS[useStore((s) => s.lang)] }
