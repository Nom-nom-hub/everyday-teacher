/// Drizzle schema for Everyday Teacher — production-grade AI-powered practical learning platform
/// Converted from Prisma schema — supports all core entities
import { pgTable, text, serial, integer, json, boolean, pgEnum, numeric } from 'drizzle-orm/pg-core'

// Auth and user models
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').unique().notNull(),
  name: text('name'),
  password: text('password'),
  role: text('role').default('user').notNull(),
  status: text('status').default('active').notNull(),
  createdAt: serial('created_at').notNull(),
  updatedAt: serial('updated_at').notNull(),
})

export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id),
  onboardingComplete: boolean('onboarding_complete').default(false).notNull(),
  preferredLanguage: text('preferred_language').default('en').notNull(),
  theme: text('theme').default('light').notNull(),
  accessibilitySettings: text('accessibility_settings').default('{}').notNull(),
  completedCategories: text('completed_categories').array().default([]).notNull(),
  completedLessons: text('completed_lessons').array().default([]).notNull(),
})

// Category model
export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(), // e.g., "Money & Finance", "Work & Careers"
  slug: text('slug').unique().notNull(),
  description: text('description'),
  orderIndex: integer('order_index'),
  icon: text('icon'),
  color: text('color'),
})

// Lesson model
export const lessons = pgTable('lessons', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id').references(() => categories.id),
  title: text('title').notNull(),
  slug: text('slug').unique().notNull(),
  description: text('description').notNull(),
  difficulty: text('difficulty').default('beginner').notNull(), // beginner, intermediate, advanced
  estimatedTime: integer('estimated_time').notNull(), // minutes
  prerequisites: text('prerequisites').array().default([]).notNull(),
  learningObjectives: text('learning_objectives').array().default([]).notNull(),
  completionCriteria: text('completion_criteria'),

  createdAt: serial('created_at').notNull(),
  updatedAt: serial('updated_at').notNull(),
})

export type Lesson = {
  id: number
  categoryId: number
  category: string
  title: string
  slug: string
  description: string
  difficulty: string
  estimatedTime: number
  prerequisites: string[]
  learningObjectives: string[]
  objectives: string[] // User-friendly objectives
  completionCriteria: string[] | null
  createdAt: Date
  updatedAt: Date
  sections: { id: number; title: string; content: string; type: string; orderIndex: number }[]
}

// Lesson section model
export const lessonSections = pgTable('lesson_sections', {
  id: serial('id').primaryKey(),
  lessonId: integer('lesson_id').notNull().references(() => lessons.id),
  title: text('title').notNull(),
  content: text('content').notNull(), // Educational content for this section
  orderIndex: integer('order_index').notNull(),
  type: text('type').notNull(), // "text", "video", "interactive", "quiz"
})

// Exercise model
export const exercises = pgTable('exercises', {
  id: serial('id').primaryKey(),
  lessonId: integer('lesson_id').notNull().references(() => lessons.id),
  title: text('title').notNull(),
  type: text('type').notNull(), // "multipleChoice", "scenario", "stepByStep", "knowledgeCheck"
  question: text('question').notNull(),
  options: json('options'), // For multipleChoice
  correctAnswer: json('correct_answer'), // For multipleChoice
  evaluationCriteria: text('evaluation_criteria'), // How answers are evaluated
  estimatedTime: integer('estimated_time'), // minutes
  orderIndex: integer('order_index').notNull(),
})

// Assessment attempt model
export const assessmentAttempts = pgTable('assessment_attempts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  exerciseId: integer('exercise_id').notNull().references(() => exercises.id),
  userAnswer: json('user_answer'),
  score: numeric('score'),
  completedAt: serial('completed_at').notNull(),
  passed: boolean('passed'),
})

// Saved lesson model
export const savedLessons = pgTable('saved_lessons', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  lessonId: integer('lesson_id').notNull().references(() => lessons.id),
  savedAt: serial('saved_at').notNull(),
  progress: numeric('progress').default('0').notNull(),
})

// Learning path model
export const learningPaths = pgTable('learning_paths', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  difficulty: text('difficulty').default('beginner').notNull(),
  targetAudience: text('target_audience'),
  orderIndex: integer('order_index'),

  createdAt: serial('created_at').notNull(),
  updatedAt: serial('updated_at').notNull(),
})

// LessonPathLesson model
export const lessonPathLessons = pgTable('lesson_path_lessons', {
  id: serial('id').primaryKey(),
  learningPathId: integer('learning_path_id').notNull().references(() => learningPaths.id),
  lessonId: integer('lesson_id').notNull().references(() => lessons.id),
  orderIndex: integer('order_index').notNull(),
  isRequired: boolean('is_required').default(true).notNull(),
})

// Conversation model
export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  title: text('title').default('AI Conversation'), // AI conversation title/summary
  lastMessageAt: serial('last_message_at').notNull(),
  messageCount: integer('message_count').default(0).notNull(),
})

// Message model
export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id').notNull().references(() => conversations.id),
  role: text('role').notNull(), // "user" or "assistant"
  content: text('content').notNull(),
  createdAt: serial('created_at').notNull(),
})

// Progress model
export const progress = pgTable('progress', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  lessonId: integer('lesson_id').notNull().references(() => lessons.id),
  startedAt: serial('started_at').notNull(),
  completedAt: serial('completed_at'),
  completed: boolean('completed').default(false).notNull(),
  progressPercent: numeric('progress_percent').default('0').notNull(),
  attempts: integer('attempts').default(0).notNull(),
})

// Content source model
export const contentSources = pgTable('content_sources', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  url: text('url'),
  type: text('type').notNull(), // "article", "video", "research", "book", "expert"
  category: text('category'),
  reliabilityScore: numeric('reliability_score').default('1.0').notNull(),
  lastVerified: serial('last_verified').notNull(),
  verificationNote: text('verification_note'),
})

// Content revision model
export const contentRevisions = pgTable('content_revisions', {
  id: serial('id').primaryKey(),
  contentSourceId: integer('content_source_id').notNull().references(() => contentSources.id),
  version: integer('version').default(1).notNull(),
  changedBy: text('changed_by'),
  changeNotes: text('change_notes').notNull(),
  changedAt: serial('changed_at').notNull(),
  appliesToLesson: integer('applies_to_lesson').references(() => lessons.id),
})

// Category recommendation model
export const categoryRecommendations = pgTable('category_recommendations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  categoryId: integer('category_id').notNull().references(() => categories.id),
  relevanceScore: numeric('relevance_score').default('0').notNull(),
  introducedAt: serial('introduced_at').notNull(),
  timesViewed: integer('times_viewed').default(0).notNull(),
})