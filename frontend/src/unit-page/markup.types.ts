import { Markup } from './markup';

export type MarkupValue =
  | Markup
  | string
  | number
  | false
  | null
  | undefined
  | MarkupValue[];
