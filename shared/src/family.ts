import type { Form } from './forms.ts'

export const LANGUAGES = ['zh-TW', 'en', 'ja'] as const
export type Language = (typeof LANGUAGES)[number]
export type Localized = Record<Language, string>
export type StageNames = readonly [Localized, Localized, Localized]

export interface Family {
  form: Form
  names: StageNames
}

export const family = (form: Form, ...names: [Localized, Localized, Localized]): Family => ({ form, names })

export const n = (zh: string, en: string, ja: string): Localized => ({ 'zh-TW': zh, en, ja })
