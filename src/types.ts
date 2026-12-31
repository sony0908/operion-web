export type ProjectStatus = 'draft' | 'active' | 'paused' | 'archived';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export type ShiftCycle = 'day1' | 'day2' | 'rest1' | 'rest2';
export type ShiftOverrideType = 'off' | 'swap' | 'extra';
export type ShiftPeriod = 'full' | 'morning' | 'afternoon';

export interface ShiftOverrideEntry {
  type: ShiftOverrideType;
  period?: ShiftPeriod; // 'full' | 'morning' (arriba) | 'afternoon' (abajo)
  swapWithDate?: string; // YYYY-MM-DD
  swapNote?: string;
}

export type PersonalArea = 'personal' | 'work' | 'university' | 'health';

export interface ShiftSettings {
  anchorDate: string;
  anchorCycle: ShiftCycle;
  workStart: string;
  workEnd: string;
}

export interface PersonalTask {
  id: number;
  title: string;
  area: PersonalArea;
  due: string;
  done: boolean;
}

export interface PersonalReminder {
  id: number;
  title: string;
  area: PersonalArea;
  when: string;
}

export type DayEntryType = 'note' | 'reminder' | 'alarm' | 'task';

export interface DayEntry {
  id: number;
  date: string; // YYYY-MM-DD
  type: DayEntryType;
  text: string;
  emoji?: string;
  time?: string; // HH:MM
  area?: PersonalArea;
  done?: boolean;
  createdAt: string;
}

export interface ProjectCompactContext {
  stack: string[];
  architecture: string;
  keyFiles: string[];
  openDecisions: string[];
  lastRepoReadAt: string | null;
}

export interface Project {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  description: string;
  purpose: string;
  status: ProjectStatus;
  repo_ref?: string;
  compact_context?: ProjectCompactContext;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  owner_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectNote {
  id: string;
  project_id: string;
  author: 'user';
  note_type: 'idea' | 'note' | 'fix';
  content: string;
  ai_response?: string;
  read_repo_used?: boolean;
  ai_status: 'pending' | 'answered';
  created_at: string;
}

export interface GitHubRepoSummary {
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  default_branch: string;
  private: boolean;
  updated_at: string;
}

export interface AnalysisFinding {
  item: string;
  details?: string;
  hypothesis?: string;
  rationale?: string;
  reason?: string;
  evidencePath?: string;
}

export interface RiskFinding {
  item: string;
  severity: 'critical' | 'high' | 'medium';
  description: string;
  recommendation: string;
}

export interface SuggestedTask {
  title: string;
  priority: TaskPriority;
  reason: string;
}

export interface ImprovementComment {
  id: string;
  category: string;
  title: string;
  comment: string;
  impact: 'high' | 'medium' | 'low';
  source?: 'repo_scan' | 'ai' | 'user';
}

export interface RepoReadResult {
  repoRef: string;
  branch: string;
  filesInspected: string[];
  totalFilesInTree: number;
  compactContext: ProjectCompactContext;
  summary: string;
  observed: AnalysisFinding[];
  risks: RiskFinding[];
  improvements: ImprovementComment[];
  suggestedTasks: SuggestedTask[];
  readAt: string;
}

export interface LearnedPattern {
  id: string;
  rule: string;
  confirmed: boolean;
}

export interface GeneratedSkillDraft {
  name: string;
  areaName: string;
  capabilitiesSummary: string;
  skillContent: string;
  notebookLmReport: string;
  generatedAt: string;
}

export interface LearningArea {
  id: string;
  name: string;
  description: string;
  learnedPct: number;
  remainingPct: number;
  evidenceCount: number;
  patterns: LearnedPattern[];
  gaps: string[];
  readyForSkill: boolean;
  skillDraft?: GeneratedSkillDraft;
}

export interface ToolUsageMetric {
  name: string;
  count: number;
  pct: number;
  category: string;
}

export interface AILearningProfile {
  updatedAt: string;
  reposScanned: number;
  notesAnalyzed: number;
  overallAutonomyPct: number;
  topTools: ToolUsageMetric[];
  areas: LearningArea[];
}

export interface BibliographySource {
  title: string;
  type: 'official_docs' | 'repo_file' | 'concept_guide' | 'architecture';
  url?: string;
  reason: string;
  summary: string;
}

export interface StudyBundle {
  projectId: string;
  projectName: string;
  repoRef: string;
  generatedAt: string;
  overview: string;
  learningPath: string[];
  keyConcepts: Array<{ term: string; explanation: string }>;
  bibliography: BibliographySource[];
  notebookLmText: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  relatedTopic: string;
}

export interface QuizEvaluation {
  scorePct: number;
  correctCount: number;
  totalQuestions: number;
  feedback: string;
  topicsToReview: string[];
  results: Array<{
    questionId: string;
    selectedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    explanation: string;
    relatedTopic: string;
  }>;
  evaluatedAt: string;
}

export interface QuizSession {
  id: string;
  projectId: string;
  projectName: string;
  generatedAt: string;
  questions: QuizQuestion[];
  evaluation?: QuizEvaluation;
}

export type AITrendCategory = 'all' | 'recommended' | 'saved' | 'rising' | 'github' | 'community';

export interface UserSetupProject {
  id: string;
  name: string;
  stack: string;
  goal?: string;
}

export interface UserSetupProfile {
  pc: {
    cpu: string;
    gpu: string;
    ram: string;
    os: string;
    notes: string;
  };
  platforms: string[];
  projects: UserSetupProject[];
}

export interface AITrendItem {
  id: string;
  title: string;
  category: 'rising' | 'github' | 'community' | 'recommended' | 'custom';
  categoryLabel: string;
  signalLabel: string;
  matchReason?: string;
  summary: string;
  whyItMatters: string;
  howToApply: string;
  difficulty: 'Básico' | 'Intermedio' | 'Avanzado';
  stars?: number;
  points?: number;
  publishedAt: string;
  sources: Array<{ title: string; url: string }>;
}

export interface ActivityLog {
  id: string;
  owner_id: string;
  project_id: string | null;
  action: string;
  details: Record<string, any>;
  created_at: string;
}

export type IdeaStatus = 'inbox' | 'ready' | 'archived';
export type IdeaKind = 'idea' | 'reminder' | 'calendar' | 'chat_import';

export interface IdeaStructuredSummary {
  title: string;
  kind: IdeaKind;
  suggestedDate?: string;
  summary: string;
  decisions: string[];
  actionPlan: string[];
  tags: string[];
}

export interface IdeaMessage {
  role: 'user' | 'assistant';
  text: string;
  at: string;
}

export interface VoiceIdeaItem {
  id: string;
  rawText: string;
  source: 'voice_mic' | 'macrodroid' | 'gemini_paste' | 'manual';
  status: IdeaStatus;
  createdAt: string;
  updatedAt: string;
  structured?: IdeaStructuredSummary;
  chat?: IdeaMessage[];
  sentToCalendarDate?: string;
  sentToProjectName?: string;
}
