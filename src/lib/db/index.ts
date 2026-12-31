// Database module for Everyday Teacher
// Uses Drizzle ORM with PostgreSQL
// In development without a running PostgreSQL, uses a mock connection

import {
  users,
  profiles,
  categories,
  lessons,
  lessonSections,
  exercises,
  assessmentAttempts,
  savedLessons,
  learningPaths,
  lessonPathLessons,
  conversations,
  messages,
  progress,
  contentSources,
  contentRevisions,
  categoryRecommendations,
} from './schema';

// Mock database connection for development without PostgreSQL
// In production, this would be replaced with actual Drizzle database connection
export const db = {
  $run: async (query: any) => query,
  $transaction: async (fn: any) => fn(),
} as const;

// Type exports for use in components
export type User = typeof users.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Lesson = typeof lessons.$inferSelect;
export type LessonSection = typeof lessonSections.$inferSelect;
export type Exercise = typeof exercises.$inferSelect;
export type AssessmentAttempt = typeof assessmentAttempts.$inferSelect;
export type SavedLesson = typeof savedLessons.$inferSelect;
export type LearningPath = typeof learningPaths.$inferSelect;
export type LessonPathLesson = typeof lessonPathLessons.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Progress = typeof progress.$inferSelect;
export type ContentSource = typeof contentSources.$inferSelect;
export type ContentRevision = typeof contentRevisions.$inferSelect;
export type CategoryRecommendation = typeof categoryRecommendations.$inferSelect;

// Database export - in production, this connects to PostgreSQL via Drizzle
// In development without a running DB, we export a mock connection object
export const database = {
  // User operations
  async getUserByEmail(email: string) {
    // In production, this would query the DB
    // For now, return mock data or null
    return null;
  },

  async createUser(userData: { email: string; password: string; name?: string }) {
    // In production, this would insert into the DB
    console.log('Would create user:', userData.email);
    return { id: 1, ...userData, role: 'user', status: 'active' };
  },

  async updateUser(id: number, data: Partial<User>) {
    console.log('Would update user:', id);
    return { id, ...data };
  },

  // Category operations
  async getAllCategories() {
    // Mock data - in production, query from DB
    return [
      { id: 1, name: "Money & Finance", slug: "money-finance", description: "Financial literacy" },
      { id: 2, name: "Work & Careers", slug: "work-careers", description: "Career development" },
      { id: 3, name: "Adult Responsibilities", slug: "adult-responsibilities", description: "Life skills" },
      { id: 4, name: "Practical Skills", slug: "practical-skills", description: "Hands-on skills" },
      { id: 5, name: "People & Communication", slug: "people-communication", description: "Communication skills" },
      { id: 6, name: "Technology & Digital Life", slug: "tech-digital", description: "Tech literacy" },
      { id: 7, name: "Health Literacy & Everyday Wellness", slug: "health-wellness", description: "Health knowledge" },
      { id: 8, name: "Consumer Knowledge", slug: "consumer-knowledge", description: "Consumer awareness" },
      { id: 9, name: "Business & Entrepreneurship", slug: "business-entrepreneurship", description: "Business skills" },
      { id: 10, name: "Critical Thinking & Decision Making", slug: "critical-thinking", description: "Critical thinking" },
    ];
  },

  async getCategoryBySlug(slug: string) {
    const categories = await this.getAllCategories();
    return categories.find((cat) => cat.slug === slug) || null;
  },

  // Lesson operations
  async getLessonsByCategory(categoryId: number) {
    // Mock data based on the lesson data module
    const lessonMap: Record<number, any> = {
      1: { id: 1, title: "Understanding Credit Cards", description: "Learn how credit cards work", difficulty: "beginner", estimatedTime: 20 },
      2: { id: 2, title: "Preparing for Job Interviews", description: "Master the art of the interview", difficulty: "beginner", estimatedTime: 30 },
      3: { id: 3, title: "Understanding Renting an Apartment", description: "Everything about leases", difficulty: "beginner", estimatedTime: 25 },
      4: { id: 4, title: "Basic Vehicle Maintenance", description: "Essential car maintenance", difficulty: "beginner", estimatedTime: 35 },
      5: { id: 5, title: "Professional Communication", description: "Workplace communication", difficulty: "beginner", estimatedTime: 20 },
    };
    return (lessonMap[categoryId] || []).map((lesson: any) => ({
      ...lesson,
      sections: [],
    }));
  },

  async getLessonBySlug(slug: string) {
    // Lessons are generated on demand by the AI teacher, not stored here.
    return null;
  },

  // Progress operations
  async getUserProgress(userId: number, lessonId?: number) {
    // Mock progress data
    return {
      completedLessons: 0,
      totalLessons: 25,
      progressPercent: 0,
      streakDays: 0,
    };
  },

  async updateProgress(userId: number, lessonId: number, completed: boolean) {
    console.log(`Would update progress for user ${userId}, lesson ${lessonId}: completed=${completed}`);
    return { userId, lessonId, completed, updatedAt: new Date() };
  },

  // Conversation operations
  async createConversation(userId: number, title?: string) {
    console.log(`Would create conversation for user ${userId}`);
    return { id: 1, userId, title: title || 'AI Conversation', messageCount: 0 };
  },

  async addMessage(conversationId: number, role: string, content: string) {
    console.log(`Would add message to conversation ${conversationId}`);
    return { id: 1, conversationId, role, content };
  },

  // Content operations
  async getContentSources() {
    return [
      { id: 1, title: "Sample Article", type: "article", category: "finance", reliabilityScore: 0.9 },
      { id: 2, title: "Sample Video", type: "video", category: "health", reliabilityScore: 0.85 },
    ];
  },
};


// db is already exported above as the mock connection object

// Export all schema tables for type usage
export {
  users,
  profiles,
  categories,
  lessons,
  lessonSections,
  exercises,
  assessmentAttempts,
  savedLessons,
  learningPaths,
  lessonPathLessons,
  conversations,
  messages,
  progress,
  contentSources,
  contentRevisions,
  categoryRecommendations,
}