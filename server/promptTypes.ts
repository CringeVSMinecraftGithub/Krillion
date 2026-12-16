import type { CategoryId, Difficulty } from '../src/shared/types.ts';
import type { DictionaryAnalysis } from './germanDictionary.ts';

export interface PromptDefinition {
  id: string;
  category: CategoryId;
  difficulty: Difficulty;
  promptText: string;
  constraintHint: string;
  mode: 'semantic' | 'structural';
  commonExamples: string[];
  rareExamples: string[];
  commonWords?: string[];
  mediumWords?: string[];
  rareWords?: string[];
  krillionWords?: string[];
  compoundHeads?: string[];
  /**
   * Optional IDs of other prompts or named shared pools whose word lists
   * (and compound heads) are also valid answers for this prompt.
   * Example: 'alltag-urlaub' inherits 'alltag-kleidung', 'alltag-tasche', 'toiletries'.
   */
  includePools?: string[];
  /**
   * When true, single-word answers must be capitalized nouns (auto-promoted when valid).
   * Multi-word titles/phrases and proper nouns set this to false.
   */
  requireNoun?: boolean;
  /**
   * For structural prompts, defaults to false (single word only).
   * Set true when multi-word entries are valid (e.g. 'San Francisco', 'Bad Homburg').
   */
  allowMultiWord?: boolean;
  structuralCheck?: (
    word: string,
    analysis: DictionaryAnalysis
  ) => { ok: boolean; reason?: string; rarityOverride?: number };
}
