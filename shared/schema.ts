import { sql } from "drizzle-orm";
import { pgTable, text, serial, integer, boolean, timestamp, varchar, decimal } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Re-export auth models
export * from "./models/auth";

// Credit Bureaus enum values
export const CREDIT_BUREAUS = ["Experian", "Equifax", "TransUnion"] as const;
export type CreditBureau = typeof CREDIT_BUREAUS[number];

// Dispute status enum values
export const DISPUTE_STATUSES = ["pending", "in_progress", "resolved", "rejected"] as const;
export type DisputeStatus = typeof DISPUTE_STATUSES[number];

// Task status enum values
export const TASK_STATUSES = ["pending", "completed"] as const;
export type TaskStatus = typeof TASK_STATUSES[number];

// Credit plan status enum values
export const PLAN_STATUSES = ["active", "completed", "cancelled", "defaulted"] as const;
export type PlanStatus = typeof PLAN_STATUSES[number];

// Payment status enum values
export const PAYMENT_STATUSES = ["scheduled", "pending", "completed", "failed", "late"] as const;
export type PaymentStatus = typeof PAYMENT_STATUSES[number];

// ============================================
// USER PROFILES TABLE (extended profile info)
// ============================================
export const userProfiles = pgTable("user_profiles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().unique(),
  phone: varchar("phone"),
  addressLine1: text("address_line_1"),
  addressLine2: text("address_line_2"),
  city: text("city"),
  state: text("state"),
  zipCode: varchar("zip_code"),
  dateOfBirth: timestamp("date_of_birth"),
  ssn4: varchar("ssn_4"), // Last 4 digits only for display
  kycStatus: text("kyc_status").default("not_started"), // not_started, pending, verified, failed
  kycVerifiedAt: timestamp("kyc_verified_at"),
  tourCompleted: boolean("tour_completed").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ============================================
// CONSENTS TABLE (disclosures/agreements)
// ============================================
export const consents = pgTable("consents", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  consentType: text("consent_type").notNull(), // terms_of_service, privacy_policy, credit_reporting, esign, autopay
  consentVersion: varchar("consent_version").notNull(),
  acceptedAt: timestamp("accepted_at").defaultNow(),
  ipAddress: varchar("ip_address"),
  userAgent: text("user_agent"),
});

// ============================================
// CREDIT PROFILES TABLE
// ============================================
export const creditProfiles = pgTable("credit_profiles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  experianScore: integer("experian_score"),
  equifaxScore: integer("equifax_score"),
  transunionScore: integer("transunion_score"),
  lastUpdated: timestamp("last_updated").defaultNow(),
});

export const creditProfilesRelations = relations(creditProfiles, ({ many }) => ({
  disputes: many(disputes),
}));

// ============================================
// CREDIT PLANS TABLE (credit-builder product)
// ============================================
export const creditPlans = pgTable("credit_plans", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  planName: text("plan_name").notNull(),
  totalAmount: integer("total_amount").notNull(), // in cents
  monthlyPayment: integer("monthly_payment").notNull(), // in cents
  termMonths: integer("term_months").notNull(),
  interestRate: decimal("interest_rate", { precision: 5, scale: 2 }).default("0"),
  status: text("status").notNull().default("active"), // active, completed, cancelled, defaulted
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date"),
  autopayEnabled: boolean("autopay_enabled").default(false),
  paymentMethodId: varchar("payment_method_id"), // linked bank/card
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const creditPlansRelations = relations(creditPlans, ({ many }) => ({
  payments: many(scheduledPayments),
  transactions: many(transactions),
}));

// ============================================
// SCHEDULED PAYMENTS TABLE
// ============================================
export const scheduledPayments = pgTable("scheduled_payments", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  planId: integer("plan_id").notNull(),
  amount: integer("amount").notNull(), // in cents
  dueDate: timestamp("due_date").notNull(),
  status: text("status").notNull().default("scheduled"), // scheduled, pending, completed, failed, late
  paidAt: timestamp("paid_at"),
  lateFee: integer("late_fee").default(0), // in cents
  createdAt: timestamp("created_at").defaultNow(),
});

export const scheduledPaymentsRelations = relations(scheduledPayments, ({ one }) => ({
  plan: one(creditPlans, {
    fields: [scheduledPayments.planId],
    references: [creditPlans.id],
  }),
}));

// ============================================
// TRANSACTIONS TABLE (wallet/ledger)
// ============================================
export const transactions = pgTable("transactions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  planId: integer("plan_id"),
  type: text("type").notNull(), // payment, refund, fee, adjustment
  amount: integer("amount").notNull(), // in cents (positive or negative)
  description: text("description"),
  status: text("status").notNull().default("pending"), // pending, completed, failed
  externalId: varchar("external_id"), // Stripe/ACH reference
  createdAt: timestamp("created_at").defaultNow(),
});

export const transactionsRelations = relations(transactions, ({ one }) => ({
  plan: one(creditPlans, {
    fields: [transactions.planId],
    references: [creditPlans.id],
  }),
}));

// ============================================
// PAYMENT METHODS TABLE
// ============================================
export const paymentMethods = pgTable("payment_methods", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  type: text("type").notNull(), // bank_account, card
  last4: varchar("last4"),
  bankName: text("bank_name"),
  isDefault: boolean("is_default").default(false),
  externalId: varchar("external_id"), // Plaid/Stripe reference
  status: text("status").default("active"), // active, expired, removed
  createdAt: timestamp("created_at").defaultNow(),
});

// ============================================
// DISPUTES TABLE
// ============================================
export const disputes = pgTable("disputes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  creditorName: text("creditor_name").notNull(),
  accountNumber: text("account_number"),
  bureau: text("bureau").notNull(),
  disputeReason: text("dispute_reason").notNull(),
  status: text("status").notNull().default("pending"),
  amount: integer("amount"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const disputesRelations = relations(disputes, ({ many }) => ({
  documents: many(documents),
}));

// ============================================
// DOCUMENTS TABLE
// ============================================
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  disputeId: integer("dispute_id"),
  fileName: text("file_name").notNull(),
  fileType: text("file_type").notNull(),
  fileUrl: text("file_url").notNull(),
  uploadedAt: timestamp("uploaded_at").defaultNow(),
});

export const documentsRelations = relations(documents, ({ one }) => ({
  dispute: one(disputes, {
    fields: [documents.disputeId],
    references: [disputes.id],
  }),
}));

// ============================================
// TASKS TABLE
// ============================================
export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  dueDate: timestamp("due_date"),
  status: text("status").notNull().default("pending"),
  priority: text("priority").default("medium"),
  createdAt: timestamp("created_at").defaultNow(),
});

// ============================================
// RESOURCES TABLE (Educational content)
// ============================================
export const resources = pgTable("resources", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  category: text("category").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// ============================================
// CHAT SESSIONS TABLE
// ============================================
export const CHAT_MODES = ["ai", "human", "waiting"] as const;
export type ChatMode = typeof CHAT_MODES[number];

export const chatSessions = pgTable("chat_sessions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  mode: text("mode").notNull().default("ai"), // ai, human, waiting
  agentId: varchar("agent_id"), // assigned human agent
  status: text("status").notNull().default("active"), // active, closed
  createdAt: timestamp("created_at").defaultNow(),
  closedAt: timestamp("closed_at"),
});

// ============================================
// CHAT MESSAGES TABLE
// ============================================
export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull(),
  userId: varchar("user_id").notNull(),
  role: text("role").notNull(), // user, assistant, agent
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  session: one(chatSessions, {
    fields: [chatMessages.sessionId],
    references: [chatSessions.id],
  }),
}));

// ============================================
// INSERT SCHEMAS
// ============================================
export const insertUserProfileSchema = createInsertSchema(userProfiles).omit({ id: true, createdAt: true, updatedAt: true });
export const insertConsentSchema = createInsertSchema(consents).omit({ id: true, acceptedAt: true });
export const insertCreditProfileSchema = createInsertSchema(creditProfiles).omit({ id: true, lastUpdated: true });
export const insertCreditPlanSchema = createInsertSchema(creditPlans).omit({ id: true, createdAt: true, updatedAt: true });
export const insertScheduledPaymentSchema = createInsertSchema(scheduledPayments).omit({ id: true, createdAt: true });
export const insertTransactionSchema = createInsertSchema(transactions).omit({ id: true, createdAt: true });
export const insertPaymentMethodSchema = createInsertSchema(paymentMethods).omit({ id: true, createdAt: true });
export const insertDisputeSchema = createInsertSchema(disputes).omit({ id: true, createdAt: true, updatedAt: true });
export const insertDocumentSchema = createInsertSchema(documents).omit({ id: true, uploadedAt: true });
export const insertTaskSchema = createInsertSchema(tasks).omit({ id: true, createdAt: true });
export const insertResourceSchema = createInsertSchema(resources).omit({ id: true, createdAt: true });
export const insertChatSessionSchema = createInsertSchema(chatSessions).omit({ id: true, createdAt: true, closedAt: true });
export const insertChatMessageSchema = createInsertSchema(chatMessages).omit({ id: true, createdAt: true });

// ============================================
// TYPE EXPORTS
// ============================================
export type UserProfile = typeof userProfiles.$inferSelect;
export type InsertUserProfile = z.infer<typeof insertUserProfileSchema>;

export type Consent = typeof consents.$inferSelect;
export type InsertConsent = z.infer<typeof insertConsentSchema>;

export type CreditProfile = typeof creditProfiles.$inferSelect;
export type InsertCreditProfile = z.infer<typeof insertCreditProfileSchema>;

export type CreditPlan = typeof creditPlans.$inferSelect;
export type InsertCreditPlan = z.infer<typeof insertCreditPlanSchema>;

export type ScheduledPayment = typeof scheduledPayments.$inferSelect;
export type InsertScheduledPayment = z.infer<typeof insertScheduledPaymentSchema>;

export type Transaction = typeof transactions.$inferSelect;
export type InsertTransaction = z.infer<typeof insertTransactionSchema>;

export type PaymentMethod = typeof paymentMethods.$inferSelect;
export type InsertPaymentMethod = z.infer<typeof insertPaymentMethodSchema>;

export type Dispute = typeof disputes.$inferSelect;
export type InsertDispute = z.infer<typeof insertDisputeSchema>;

export type Document = typeof documents.$inferSelect;
export type InsertDocument = z.infer<typeof insertDocumentSchema>;

export type Task = typeof tasks.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;

export type Resource = typeof resources.$inferSelect;
export type InsertResource = z.infer<typeof insertResourceSchema>;

export type ChatSession = typeof chatSessions.$inferSelect;
export type InsertChatSession = z.infer<typeof insertChatSessionSchema>;

export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertChatMessage = z.infer<typeof insertChatMessageSchema>;

// ============================================
// API REQUEST/RESPONSE TYPES
// ============================================
export type CreateDisputeRequest = Omit<InsertDispute, 'userId'>;
export type UpdateDisputeRequest = Partial<CreateDisputeRequest>;

export type CreateTaskRequest = Omit<InsertTask, 'userId'>;
export type UpdateTaskRequest = Partial<CreateTaskRequest>;

export type UpdateCreditProfileRequest = Omit<InsertCreditProfile, 'userId'>;
export type UpdateUserProfileRequest = Omit<InsertUserProfile, 'userId'>;

export type CreateCreditPlanRequest = Omit<InsertCreditPlan, 'userId'>;
export type CreateConsentRequest = Omit<InsertConsent, 'userId'>;
