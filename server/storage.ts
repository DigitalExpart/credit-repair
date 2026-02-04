import { db } from "./db";
import {
  creditProfiles,
  disputes,
  tasks,
  resources,
  userProfiles,
  consents,
  creditPlans,
  scheduledPayments,
  transactions,
  paymentMethods,
  chatSessions,
  chatMessages,
  type CreditProfile,
  type InsertCreditProfile,
  type Dispute,
  type InsertDispute,
  type Task,
  type InsertTask,
  type Resource,
  type InsertResource,
  type UserProfile,
  type InsertUserProfile,
  type Consent,
  type InsertConsent,
  type CreditPlan,
  type InsertCreditPlan,
  type ScheduledPayment,
  type InsertScheduledPayment,
  type Transaction,
  type InsertTransaction,
  type PaymentMethod,
  type InsertPaymentMethod,
  type ChatSession,
  type InsertChatSession,
  type ChatMessage,
  type InsertChatMessage,
} from "@shared/schema";
import { eq, and, desc } from "drizzle-orm";

export interface IStorage {
  // User Profile
  getUserProfile(userId: string): Promise<UserProfile | undefined>;
  upsertUserProfile(userId: string, data: Partial<InsertUserProfile>): Promise<UserProfile>;

  // Consents
  getConsents(userId: string): Promise<Consent[]>;
  createConsent(userId: string, data: Omit<InsertConsent, 'userId'>): Promise<Consent>;
  hasConsent(userId: string, consentType: string): Promise<boolean>;

  // Credit Profile
  getCreditProfile(userId: string): Promise<CreditProfile | undefined>;
  upsertCreditProfile(userId: string, data: Partial<InsertCreditProfile>): Promise<CreditProfile>;

  // Credit Plans
  getCreditPlans(userId: string): Promise<CreditPlan[]>;
  getCreditPlan(id: number, userId: string): Promise<CreditPlan | undefined>;
  createCreditPlan(userId: string, data: Omit<InsertCreditPlan, 'userId'>): Promise<CreditPlan>;
  updateCreditPlan(id: number, userId: string, data: Partial<InsertCreditPlan>): Promise<CreditPlan | undefined>;

  // Scheduled Payments
  getScheduledPayments(userId: string, planId?: number): Promise<ScheduledPayment[]>;
  createScheduledPayment(userId: string, data: Omit<InsertScheduledPayment, 'userId'>): Promise<ScheduledPayment>;
  updateScheduledPayment(id: number, userId: string, data: Partial<InsertScheduledPayment>): Promise<ScheduledPayment | undefined>;

  // Transactions
  getTransactions(userId: string, planId?: number): Promise<Transaction[]>;
  createTransaction(userId: string, data: Omit<InsertTransaction, 'userId'>): Promise<Transaction>;

  // Payment Methods
  getPaymentMethods(userId: string): Promise<PaymentMethod[]>;
  createPaymentMethod(userId: string, data: Omit<InsertPaymentMethod, 'userId'>): Promise<PaymentMethod>;
  deletePaymentMethod(id: number, userId: string): Promise<boolean>;

  // Disputes
  getDisputes(userId: string): Promise<Dispute[]>;
  getDispute(id: number, userId: string): Promise<Dispute | undefined>;
  createDispute(userId: string, data: Omit<InsertDispute, 'userId'>): Promise<Dispute>;
  updateDispute(id: number, userId: string, data: Partial<InsertDispute>): Promise<Dispute | undefined>;
  deleteDispute(id: number, userId: string): Promise<boolean>;

  // Tasks
  getTasks(userId: string): Promise<Task[]>;
  createTask(userId: string, data: Omit<InsertTask, 'userId'>): Promise<Task>;
  updateTask(id: number, userId: string, data: Partial<InsertTask>): Promise<Task | undefined>;
  deleteTask(id: number, userId: string): Promise<boolean>;

  // Resources
  getResources(): Promise<Resource[]>;
  createResource(data: InsertResource): Promise<Resource>;

  // Dashboard stats
  getDashboardStats(userId: string): Promise<{
    totalDisputes: number;
    pendingDisputes: number;
    resolvedDisputes: number;
    pendingTasks: number;
    averageScore: number | null;
    activePlans: number;
    nextPaymentDue: Date | null;
  }>;

  // Chat Sessions
  getChatSessions(userId: string): Promise<ChatSession[]>;
  getChatSession(id: number, userId: string): Promise<ChatSession | undefined>;
  createChatSession(userId: string, data: Omit<InsertChatSession, 'userId'>): Promise<ChatSession>;
  updateChatSession(id: number, userId: string, data: Partial<InsertChatSession>): Promise<ChatSession | undefined>;

  // Chat Messages
  getChatMessages(sessionId: number): Promise<ChatMessage[]>;
  createChatMessage(data: InsertChatMessage): Promise<ChatMessage>;
}

export class DatabaseStorage implements IStorage {
  // User Profile
  async getUserProfile(userId: string): Promise<UserProfile | undefined> {
    const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId));
    return profile;
  }

  async upsertUserProfile(userId: string, data: Partial<InsertUserProfile>): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (existing) {
      const [updated] = await db
        .update(userProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userProfiles.userId, userId))
        .returning();
      return updated;
    } else {
      const [created] = await db
        .insert(userProfiles)
        .values({ userId, ...data })
        .returning();
      return created;
    }
  }

  // Consents
  async getConsents(userId: string): Promise<Consent[]> {
    return await db.select().from(consents).where(eq(consents.userId, userId));
  }

  async createConsent(userId: string, data: Omit<InsertConsent, 'userId'>): Promise<Consent> {
    const [consent] = await db.insert(consents).values({ ...data, userId }).returning();
    return consent;
  }

  async hasConsent(userId: string, consentType: string): Promise<boolean> {
    const [consent] = await db
      .select()
      .from(consents)
      .where(and(eq(consents.userId, userId), eq(consents.consentType, consentType)));
    return !!consent;
  }

  // Credit Profile
  async getCreditProfile(userId: string): Promise<CreditProfile | undefined> {
    const [profile] = await db.select().from(creditProfiles).where(eq(creditProfiles.userId, userId));
    return profile;
  }

  async upsertCreditProfile(userId: string, data: Partial<InsertCreditProfile>): Promise<CreditProfile> {
    const existing = await this.getCreditProfile(userId);
    if (existing) {
      const [updated] = await db
        .update(creditProfiles)
        .set({ ...data, lastUpdated: new Date() })
        .where(eq(creditProfiles.userId, userId))
        .returning();
      return updated;
    } else {
      const [created] = await db
        .insert(creditProfiles)
        .values({ userId, ...data })
        .returning();
      return created;
    }
  }

  // Credit Plans
  async getCreditPlans(userId: string): Promise<CreditPlan[]> {
    return await db.select().from(creditPlans).where(eq(creditPlans.userId, userId)).orderBy(desc(creditPlans.createdAt));
  }

  async getCreditPlan(id: number, userId: string): Promise<CreditPlan | undefined> {
    const [plan] = await db
      .select()
      .from(creditPlans)
      .where(and(eq(creditPlans.id, id), eq(creditPlans.userId, userId)));
    return plan;
  }

  async createCreditPlan(userId: string, data: Omit<InsertCreditPlan, 'userId'>): Promise<CreditPlan> {
    const [plan] = await db.insert(creditPlans).values({ ...data, userId }).returning();
    return plan;
  }

  async updateCreditPlan(id: number, userId: string, data: Partial<InsertCreditPlan>): Promise<CreditPlan | undefined> {
    const [updated] = await db
      .update(creditPlans)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(creditPlans.id, id), eq(creditPlans.userId, userId)))
      .returning();
    return updated;
  }

  // Scheduled Payments
  async getScheduledPayments(userId: string, planId?: number): Promise<ScheduledPayment[]> {
    if (planId) {
      return await db
        .select()
        .from(scheduledPayments)
        .where(and(eq(scheduledPayments.userId, userId), eq(scheduledPayments.planId, planId)));
    }
    return await db.select().from(scheduledPayments).where(eq(scheduledPayments.userId, userId));
  }

  async createScheduledPayment(userId: string, data: Omit<InsertScheduledPayment, 'userId'>): Promise<ScheduledPayment> {
    const [payment] = await db.insert(scheduledPayments).values({ ...data, userId }).returning();
    return payment;
  }

  async updateScheduledPayment(id: number, userId: string, data: Partial<InsertScheduledPayment>): Promise<ScheduledPayment | undefined> {
    const [updated] = await db
      .update(scheduledPayments)
      .set(data)
      .where(and(eq(scheduledPayments.id, id), eq(scheduledPayments.userId, userId)))
      .returning();
    return updated;
  }

  // Transactions
  async getTransactions(userId: string, planId?: number): Promise<Transaction[]> {
    if (planId) {
      return await db
        .select()
        .from(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.planId, planId)))
        .orderBy(desc(transactions.createdAt));
    }
    return await db.select().from(transactions).where(eq(transactions.userId, userId)).orderBy(desc(transactions.createdAt));
  }

  async createTransaction(userId: string, data: Omit<InsertTransaction, 'userId'>): Promise<Transaction> {
    const [transaction] = await db.insert(transactions).values({ ...data, userId }).returning();
    return transaction;
  }

  // Payment Methods
  async getPaymentMethods(userId: string): Promise<PaymentMethod[]> {
    return await db.select().from(paymentMethods).where(eq(paymentMethods.userId, userId));
  }

  async createPaymentMethod(userId: string, data: Omit<InsertPaymentMethod, 'userId'>): Promise<PaymentMethod> {
    const [method] = await db.insert(paymentMethods).values({ ...data, userId }).returning();
    return method;
  }

  async deletePaymentMethod(id: number, userId: string): Promise<boolean> {
    const result = await db
      .delete(paymentMethods)
      .where(and(eq(paymentMethods.id, id), eq(paymentMethods.userId, userId)))
      .returning();
    return result.length > 0;
  }

  // Disputes
  async getDisputes(userId: string): Promise<Dispute[]> {
    return await db.select().from(disputes).where(eq(disputes.userId, userId));
  }

  async getDispute(id: number, userId: string): Promise<Dispute | undefined> {
    const [dispute] = await db
      .select()
      .from(disputes)
      .where(and(eq(disputes.id, id), eq(disputes.userId, userId)));
    return dispute;
  }

  async createDispute(userId: string, data: Omit<InsertDispute, 'userId'>): Promise<Dispute> {
    const [dispute] = await db
      .insert(disputes)
      .values({ ...data, userId })
      .returning();
    return dispute;
  }

  async updateDispute(id: number, userId: string, data: Partial<InsertDispute>): Promise<Dispute | undefined> {
    const [updated] = await db
      .update(disputes)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(disputes.id, id), eq(disputes.userId, userId)))
      .returning();
    return updated;
  }

  async deleteDispute(id: number, userId: string): Promise<boolean> {
    const result = await db
      .delete(disputes)
      .where(and(eq(disputes.id, id), eq(disputes.userId, userId)))
      .returning();
    return result.length > 0;
  }

  // Tasks
  async getTasks(userId: string): Promise<Task[]> {
    return await db.select().from(tasks).where(eq(tasks.userId, userId));
  }

  async createTask(userId: string, data: Omit<InsertTask, 'userId'>): Promise<Task> {
    const [task] = await db
      .insert(tasks)
      .values({ ...data, userId })
      .returning();
    return task;
  }

  async updateTask(id: number, userId: string, data: Partial<InsertTask>): Promise<Task | undefined> {
    const [updated] = await db
      .update(tasks)
      .set(data)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning();
    return updated;
  }

  async deleteTask(id: number, userId: string): Promise<boolean> {
    const result = await db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning();
    return result.length > 0;
  }

  // Resources
  async getResources(): Promise<Resource[]> {
    return await db.select().from(resources);
  }

  async createResource(data: InsertResource): Promise<Resource> {
    const [resource] = await db.insert(resources).values(data).returning();
    return resource;
  }

  // Dashboard stats
  async getDashboardStats(userId: string) {
    const userDisputes = await this.getDisputes(userId);
    const userTasks = await this.getTasks(userId);
    const profile = await this.getCreditProfile(userId);
    const plans = await this.getCreditPlans(userId);
    const payments = await this.getScheduledPayments(userId);

    const scores = [profile?.experianScore, profile?.equifaxScore, profile?.transunionScore].filter(
      (s): s is number => s !== null && s !== undefined
    );

    const activePlans = plans.filter((p) => p.status === "active").length;
    const upcomingPayments = payments
      .filter((p) => p.status === "scheduled" && new Date(p.dueDate) > new Date())
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

    return {
      totalDisputes: userDisputes.length,
      pendingDisputes: userDisputes.filter((d) => d.status === "pending" || d.status === "in_progress").length,
      resolvedDisputes: userDisputes.filter((d) => d.status === "resolved").length,
      pendingTasks: userTasks.filter((t) => t.status === "pending").length,
      averageScore: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      activePlans,
      nextPaymentDue: upcomingPayments.length > 0 ? upcomingPayments[0].dueDate : null,
    };
  }

  // Chat Sessions
  async getChatSessions(userId: string): Promise<ChatSession[]> {
    return await db.select().from(chatSessions).where(eq(chatSessions.userId, userId)).orderBy(desc(chatSessions.createdAt));
  }

  async getChatSession(id: number, userId: string): Promise<ChatSession | undefined> {
    const [session] = await db
      .select()
      .from(chatSessions)
      .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, userId)));
    return session;
  }

  async createChatSession(userId: string, data: Omit<InsertChatSession, 'userId'>): Promise<ChatSession> {
    const [session] = await db.insert(chatSessions).values({ ...data, userId }).returning();
    return session;
  }

  async updateChatSession(id: number, userId: string, data: Partial<InsertChatSession>): Promise<ChatSession | undefined> {
    const [updated] = await db
      .update(chatSessions)
      .set(data)
      .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, userId)))
      .returning();
    return updated;
  }

  // Chat Messages
  async getChatMessages(sessionId: number): Promise<ChatMessage[]> {
    return await db.select().from(chatMessages).where(eq(chatMessages.sessionId, sessionId));
  }

  async createChatMessage(data: InsertChatMessage): Promise<ChatMessage> {
    const [message] = await db.insert(chatMessages).values(data).returning();
    return message;
  }
}

export const storage = new DatabaseStorage();
