import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth, registerAuthRoutes, isAuthenticated } from "./auth";
import { getUncachableStripeClient, getStripePublishableKey } from "./stripeClient";
import OpenAI from "openai";

// the newest OpenAI model is "gpt-5" which was released August 7, 2025. do not change this unless explicitly requested by the user
// Lazy-initialize OpenAI so it picks up env vars loaded after module import
let _openai: OpenAI | null | undefined = undefined; // undefined = not yet checked
function getOpenAI(): OpenAI | null {
  if (_openai === undefined) {
    _openai = process.env.OPENAI_API_KEY
      ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
      : null;
    console.log("[OpenAI] Initialized:", !!_openai, "Key present:", !!process.env.OPENAI_API_KEY);
  }
  return _openai;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Setup authentication
  await setupAuth(app);
  registerAuthRoutes(app);

  // User Profile endpoints
  app.get("/api/user-profile", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const profile = await storage.getUserProfile(userId);
      res.json(profile || null);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user profile" });
    }
  });

  app.put("/api/user-profile", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const profile = await storage.upsertUserProfile(userId, req.body);
      res.json(profile);
    } catch (error) {
      res.status(500).json({ message: "Failed to update user profile" });
    }
  });

  // Consents endpoints
  app.get("/api/consents", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const consents = await storage.getConsents(userId);
      res.json(consents);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch consents" });
    }
  });

  app.post("/api/consents", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const consent = await storage.createConsent(userId, req.body);
      res.status(201).json(consent);
    } catch (error) {
      res.status(500).json({ message: "Failed to create consent" });
    }
  });

  // Credit Profile endpoints
  app.get(api.creditProfile.get.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const profile = await storage.getCreditProfile(userId);
      res.json(profile || null);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch credit profile" });
    }
  });

  app.put(api.creditProfile.update.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const input = api.creditProfile.update.input.parse(req.body);
      const profile = await storage.upsertCreditProfile(userId, input);
      res.json(profile);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message, field: error.errors[0].path.join('.') });
      }
      res.status(500).json({ message: "Failed to update credit profile" });
    }
  });

  // Credit Plans endpoints
  app.get("/api/credit-plans", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const plans = await storage.getCreditPlans(userId);
      res.json(plans);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch credit plans" });
    }
  });

  app.get("/api/credit-plans/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const plan = await storage.getCreditPlan(Number(req.params.id), userId);
      if (!plan) {
        return res.status(404).json({ message: "Credit plan not found" });
      }
      res.json(plan);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch credit plan" });
    }
  });

  app.post("/api/credit-plans", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const plan = await storage.createCreditPlan(userId, req.body);

      // Generate scheduled payments for the plan
      const termMonths = req.body.termMonths;
      const monthlyPayment = req.body.monthlyPayment;
      const startDate = new Date(req.body.startDate);

      for (let i = 0; i < termMonths; i++) {
        const dueDate = new Date(startDate);
        dueDate.setMonth(dueDate.getMonth() + i + 1);
        await storage.createScheduledPayment(userId, {
          planId: plan.id,
          amount: monthlyPayment,
          dueDate: dueDate,
          status: "scheduled",
        });
      }

      res.status(201).json(plan);
    } catch (error) {
      res.status(500).json({ message: "Failed to create credit plan" });
    }
  });

  app.put("/api/credit-plans/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const plan = await storage.updateCreditPlan(Number(req.params.id), userId, req.body);
      if (!plan) {
        return res.status(404).json({ message: "Credit plan not found" });
      }
      res.json(plan);
    } catch (error) {
      res.status(500).json({ message: "Failed to update credit plan" });
    }
  });

  // Scheduled Payments endpoints
  app.get("/api/scheduled-payments", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const planId = req.query.planId ? Number(req.query.planId) : undefined;
      const payments = await storage.getScheduledPayments(userId, planId);
      res.json(payments);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch scheduled payments" });
    }
  });

  app.put("/api/scheduled-payments/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const payment = await storage.updateScheduledPayment(Number(req.params.id), userId, req.body);
      if (!payment) {
        return res.status(404).json({ message: "Payment not found" });
      }
      res.json(payment);
    } catch (error) {
      res.status(500).json({ message: "Failed to update payment" });
    }
  });

  // Transactions endpoints
  app.get("/api/transactions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const planId = req.query.planId ? Number(req.query.planId) : undefined;
      const transactions = await storage.getTransactions(userId, planId);
      res.json(transactions);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch transactions" });
    }
  });

  // Payment Methods endpoints
  app.get("/api/payment-methods", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const methods = await storage.getPaymentMethods(userId);
      res.json(methods);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch payment methods" });
    }
  });

  app.post("/api/payment-methods", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const method = await storage.createPaymentMethod(userId, req.body);
      res.status(201).json(method);
    } catch (error) {
      res.status(500).json({ message: "Failed to create payment method" });
    }
  });

  app.delete("/api/payment-methods/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const deleted = await storage.deletePaymentMethod(Number(req.params.id), userId);
      if (!deleted) {
        return res.status(404).json({ message: "Payment method not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete payment method" });
    }
  });

  // Disputes endpoints
  app.get(api.disputes.list.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const disputes = await storage.getDisputes(userId);
      res.json(disputes);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch disputes" });
    }
  });

  app.get(api.disputes.get.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const dispute = await storage.getDispute(Number(req.params.id), userId);
      if (!dispute) {
        return res.status(404).json({ message: "Dispute not found" });
      }
      res.json(dispute);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch dispute" });
    }
  });

  app.post(api.disputes.create.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const input = api.disputes.create.input.parse(req.body);
      const dispute = await storage.createDispute(userId, input);
      res.status(201).json(dispute);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message, field: error.errors[0].path.join('.') });
      }
      res.status(500).json({ message: "Failed to create dispute" });
    }
  });

  app.put(api.disputes.update.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const input = api.disputes.update.input.parse(req.body);
      const dispute = await storage.updateDispute(Number(req.params.id), userId, input);
      if (!dispute) {
        return res.status(404).json({ message: "Dispute not found" });
      }
      res.json(dispute);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message, field: error.errors[0].path.join('.') });
      }
      res.status(500).json({ message: "Failed to update dispute" });
    }
  });

  app.delete(api.disputes.delete.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const deleted = await storage.deleteDispute(Number(req.params.id), userId);
      if (!deleted) {
        return res.status(404).json({ message: "Dispute not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete dispute" });
    }
  });

  // Tasks endpoints
  app.get(api.tasks.list.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const tasks = await storage.getTasks(userId);
      res.json(tasks);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch tasks" });
    }
  });

  app.post(api.tasks.create.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const input = api.tasks.create.input.parse(req.body);
      const task = await storage.createTask(userId, input);
      res.status(201).json(task);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message, field: error.errors[0].path.join('.') });
      }
      res.status(500).json({ message: "Failed to create task" });
    }
  });

  app.put(api.tasks.update.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const input = api.tasks.update.input.parse(req.body);
      const task = await storage.updateTask(Number(req.params.id), userId, input);
      if (!task) {
        return res.status(404).json({ message: "Task not found" });
      }
      res.json(task);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message, field: error.errors[0].path.join('.') });
      }
      res.status(500).json({ message: "Failed to update task" });
    }
  });

  app.delete(api.tasks.delete.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const deleted = await storage.deleteTask(Number(req.params.id), userId);
      if (!deleted) {
        return res.status(404).json({ message: "Task not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete task" });
    }
  });

  // Resources endpoints (public)
  app.get(api.resources.list.path, async (req, res) => {
    try {
      const resourcesList = await storage.getResources();
      res.json(resourcesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch resources" });
    }
  });

  // Dashboard stats
  app.get(api.dashboard.stats.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const stats = await storage.getDashboardStats(userId);
      res.json(stats);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch dashboard stats" });
    }
  });

  // Stripe Payment endpoints
  app.get("/api/stripe/config", isAuthenticated, async (req, res) => {
    try {
      const publishableKey = await getStripePublishableKey();
      res.json({ publishableKey });
    } catch (error) {
      res.status(500).json({ message: "Failed to get Stripe config" });
    }
  });

  app.post("/api/stripe/create-payment-intent", isAuthenticated, async (req: any, res) => {
    try {
      const { amount, planId, paymentId } = req.body;
      const userId = req.user.claims.sub;

      if (!amount || amount < 50) {
        return res.status(400).json({ message: "Amount must be at least 50 cents" });
      }

      const stripe = await getUncachableStripeClient();

      const paymentIntent = await stripe.paymentIntents.create({
        amount,
        currency: 'usd',
        automatic_payment_methods: {
          enabled: true,
        },
        metadata: {
          userId,
          planId: planId?.toString() || '',
          paymentId: paymentId?.toString() || '',
        },
      });

      res.json({
        clientSecret: paymentIntent.client_secret,
      });
    } catch (error: any) {
      console.error('Error creating payment intent:', error);
      res.status(500).json({ message: error.message || "Failed to create payment intent" });
    }
  });

  app.post("/api/stripe/confirm-payment", isAuthenticated, async (req: any, res) => {
    try {
      const { paymentIntentId, planId, paymentId } = req.body;
      const userId = req.user.claims.sub;

      const stripe = await getUncachableStripeClient();
      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

      if (paymentIntent.status === 'succeeded') {
        if (paymentId) {
          await storage.updateScheduledPayment(Number(paymentId), userId, {
            status: 'completed',
            paidAt: new Date(),
          });
        }

        if (planId) {
          await storage.createTransaction(userId, {
            planId: Number(planId),
            type: 'payment',
            amount: paymentIntent.amount,
            externalId: paymentIntentId,
            status: 'completed',
            description: paymentId ? `Payment for scheduled payment #${paymentId}` : 'Credit plan payment',
          });
        }

        res.json({ success: true, status: paymentIntent.status });
      } else {
        res.json({ success: false, status: paymentIntent.status });
      }
    } catch (error: any) {
      console.error('Error confirming payment:', error);
      res.status(500).json({ message: error.message || "Failed to confirm payment" });
    }
  });

  // Chat Sessions endpoints
  app.get("/api/chat/sessions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const sessions = await storage.getChatSessions(userId);
      res.json(sessions);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch chat sessions" });
    }
  });

  app.get("/api/chat/sessions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.getChatSession(Number(req.params.id), userId);
      if (!session) {
        return res.status(404).json({ message: "Chat session not found" });
      }
      res.json(session);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch chat session" });
    }
  });

  app.post("/api/chat/sessions", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.createChatSession(userId, { mode: req.body.mode || "ai" });

      await storage.createChatMessage({
        sessionId: session.id,
        userId,
        role: "assistant",
        content: "Hi! I'm your virtual credit repair assistant. I'm here to help you understand your credit scores, create dispute letters, and guide you through improving your credit. How can I assist you today?",
      });

      res.status(201).json(session);
    } catch (error) {
      res.status(500).json({ message: "Failed to create chat session" });
    }
  });

  app.put("/api/chat/sessions/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.updateChatSession(Number(req.params.id), userId, req.body);
      if (!session) {
        return res.status(404).json({ message: "Chat session not found" });
      }
      res.json(session);
    } catch (error) {
      res.status(500).json({ message: "Failed to update chat session" });
    }
  });

  // Chat Messages endpoints
  app.get("/api/chat/sessions/:id/messages", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.getChatSession(Number(req.params.id), userId);
      if (!session) {
        return res.status(404).json({ message: "Chat session not found" });
      }
      const messages = await storage.getChatMessages(session.id);
      res.json(messages);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch messages" });
    }
  });

  app.post("/api/chat/sessions/:id/messages", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.getChatSession(Number(req.params.id), userId);
      if (!session) {
        return res.status(404).json({ message: "Chat session not found" });
      }

      const { content } = req.body;
      if (!content || typeof content !== "string") {
        return res.status(400).json({ message: "Message content is required" });
      }

      const userMessage = await storage.createChatMessage({
        sessionId: session.id,
        userId,
        role: "user",
        content,
      });

      if (session.mode === "ai") {
        const openai = getOpenAI();
        if (!openai) {
          const errorMessage = await storage.createChatMessage({
            sessionId: session.id,
            userId,
            role: "assistant",
            content: "AI chat is temporarily unavailable. Please request to speak with a human agent, or try again later.",
          });
          return res.status(201).json({ userMessage, aiMessage: errorMessage });
        }

        const messages = await storage.getChatMessages(session.id);
        const chatHistory = messages.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

        try {
          const completion = await openai.chat.completions.create({
            model: "gpt-5",
            messages: [
              {
                role: "system",
                content: `You are a helpful credit repair assistant for Credit Repair Pro. You help users understand credit scores, dispute errors on their credit reports, and improve their credit. Be friendly, professional, and provide actionable advice. If users need to speak with a human agent, let them know they can request to connect with one.`,
              },
              ...chatHistory,
            ],
            max_completion_tokens: 1024,
          });

          const aiResponse = completion.choices[0]?.message?.content || "I apologize, I couldn't generate a response. Please try again.";

          const aiMessage = await storage.createChatMessage({
            sessionId: session.id,
            userId,
            role: "assistant",
            content: aiResponse,
          });

          res.status(201).json({ userMessage, aiMessage });
        } catch (aiError: any) {
          console.error("OpenAI API error:", aiError);
          const errorMessage = await storage.createChatMessage({
            sessionId: session.id,
            userId,
            role: "assistant",
            content: "I'm sorry, I'm having trouble connecting to the AI service right now. Please try again in a moment or request to speak with a human agent.",
          });
          res.status(201).json({ userMessage, aiMessage: errorMessage });
        }
      } else if (session.mode === "waiting") {
        res.status(201).json({ userMessage, status: "waiting_for_agent" });
      } else {
        res.status(201).json({ userMessage });
      }
    } catch (error) {
      console.error("Chat message error:", error);
      res.status(500).json({ message: "Failed to send message" });
    }
  });

  app.post("/api/chat/sessions/:id/request-human", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const session = await storage.updateChatSession(Number(req.params.id), userId, { mode: "waiting" });
      if (!session) {
        return res.status(404).json({ message: "Chat session not found" });
      }

      await storage.createChatMessage({
        sessionId: session.id,
        userId,
        role: "assistant",
        content: "You've requested to speak with a human agent. Please wait while we connect you with the next available representative. A team member will be with you shortly.",
      });

      res.json({ message: "Request submitted", session });
    } catch (error) {
      res.status(500).json({ message: "Failed to request human agent" });
    }
  });

  // Seed resources if empty
  await seedResources();

  return httpServer;
}

async function seedResources() {
  const existing = await storage.getResources();
  if (existing.length === 0) {
    const seedData = [
      {
        title: "Understanding Your Credit Score",
        content: "Your credit score is a three-digit number that represents your creditworthiness. It ranges from 300 to 850, with higher scores indicating better credit. The three major credit bureaus - Experian, Equifax, and TransUnion - each calculate your score based on payment history, credit utilization, length of credit history, types of credit, and new credit inquiries.",
        category: "guides"
      },
      {
        title: "How to Dispute Errors on Your Credit Report",
        content: "If you find errors on your credit report, you have the right to dispute them under the Fair Credit Reporting Act (FCRA). Start by obtaining your free credit reports from annualcreditreport.com. Identify any inaccuracies, gather supporting documentation, and submit a dispute letter to the credit bureau. They must investigate within 30 days.",
        category: "guides"
      },
      {
        title: "Top 5 Tips for Improving Your Credit Score",
        content: "1. Pay all bills on time - payment history is 35% of your score. 2. Keep credit utilization below 30% of your limit. 3. Don't close old credit accounts. 4. Limit new credit applications. 5. Regularly check your credit reports for errors and dispute any inaccuracies.",
        category: "tips"
      },
      {
        title: "Your Rights Under the FCRA",
        content: "The Fair Credit Reporting Act gives you the right to: access your credit report for free once a year from each bureau, dispute inaccurate information, have outdated negative information removed (7 years for most items, 10 years for bankruptcies), and be notified when your credit report is used against you.",
        category: "laws"
      },
      {
        title: "Sample Dispute Letter Template",
        content: "[Your Name]\\n[Your Address]\\n[Date]\\n\\n[Credit Bureau Name]\\n[Address]\\n\\nRe: Dispute of Inaccurate Information\\n\\nDear Sir/Madam,\\n\\nI am writing to dispute the following information in my credit report. I have circled the items I dispute on the attached copy of my credit report.\\n\\n[Describe the inaccurate item and explain why it is wrong]\\n\\nI am requesting that the item be removed/corrected to show [correct information].\\n\\nEnclosed are copies of [describe documents supporting your dispute].\\n\\nPlease investigate this matter and correct the disputed item as soon as possible.\\n\\nSincerely,\\n[Your Signature]",
        category: "templates"
      }
    ];

    for (const resource of seedData) {
      await storage.createResource(resource);
    }
  }
}
