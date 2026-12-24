export type TranslationDirection = 'ru-lv' | 'lv-ru' | 'ru-en' | 'en-ru';

export type EngineId =
  | 'google'
  | 'microsoft'
  | 'yandex'
  | 'hugo'
  | 'mymemory'
  | 'lingva'
  | 'libre'
  | 'deepl'
  | 'gemini'
  | 'manual';

export type EngineStatus = 'ok' | 'requires_key' | 'error' | 'manual_only' | 'skipped';

export type TranslationStyle = 'neutral' | 'formal' | 'literary' | 'conversational';

export interface EngineMeta {
  id: EngineId;
  name: string;
  shortName: string;
  description: string;
  mode: 'free' | 'key_optional' | 'ai' | 'manual';
  webUrlBuilder?: (text: string) => string;
  configured?: boolean;
}

export interface EngineResult {
  id: EngineId;
  name: string;
  status: EngineStatus;
  translation: string;
  note?: string;
  latencyMs?: number;
  webUrl?: string;
  isManual?: boolean;
}

export interface EvaluationScore {
  id: EngineId;
  name: string;
  semanticFidelity: number;
  grammarMorphology: number;
  naturalness: number;
  overallScore: number;
  backTranslation: string;
  strengths: string;
  issues: string;
}

export interface InterlinearToken {
  source: string;
  literalTarget: string;
  bestTarget: string;
  baseForm?: string;
  partOfSpeech?: string;
  grammarForm?: string;
  note: string;
  alternatives?: string;
}

export interface InterlinearKeyPhrase {
  phrase: string;
  meaning: string;
  explanation: string;
}

export interface SentenceConstructionStep {
  step: number;
  title: string;
  fragment: string;
  fragmentRu?: string;
  rule: string;
}

export interface SentenceRoleItem {
  role: string;
  word: string;
  wordRu?: string;
  grammar: string;
  question: string;
}

export interface GrammarRuleItem {
  rule: string;
  example: string;
  exampleRu?: string;
}

export interface SentenceConstructionAnalysis {
  formula: string;
  sentenceType: string;
  wordOrderRule: string;
  roles: SentenceRoleItem[];
  steps: SentenceConstructionStep[];
  ruVsLvComparison: string;
  grammarRules: Array<string | GrammarRuleItem>;
  practiceTemplate?: string;
  practiceTemplateRu?: string;
}

export interface InterlinearSentence {
  sourceSentence: string;
  targetSentence: string;
  literalSentence: string;
  syntaxNote?: string;
  sentenceConstruction?: SentenceConstructionAnalysis;
  keyPhrases?: InterlinearKeyPhrase[];
  tokens: InterlinearToken[];
}

export interface TranslationAnalysis {
  winnerId: EngineId;
  winnerName: string;
  winnerTranslation: string;
  winnerBackTranslation: string;
  reasoning: string;
  recommendedComposite?: string;
  scores: EvaluationScore[];
  interlinear: InterlinearSentence[];
  keyNuances: string[];
}

export interface TranslateResponse {
  sourceText: string;
  direction: TranslationDirection;
  style: TranslationStyle;
  results: EngineResult[];
  analysis: TranslationAnalysis | null;
  analysisError?: string;
  timestamp: number;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  direction: TranslationDirection;
  sourceText: string;
  style: TranslationStyle;
  winnerName: string;
  winnerTranslation: string;
  winnerScore: number | null;
  engineCount: number;
  response: TranslateResponse;
}

export interface ManualTranslationInput {
  id: EngineId;
  name: string;
  translation: string;
}
