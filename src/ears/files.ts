import type { Pack } from './core'
export const STORE = 'ears-v1'
export type List = Record<Pack, { as: string; size: number; parts: number }[]>
