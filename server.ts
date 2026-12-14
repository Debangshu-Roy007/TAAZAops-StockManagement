import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in environment variables.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiJson<T = Record<string, unknown>>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('Gemini returned an empty structured response.');
  }
  return JSON.parse(cleaned) as T;
}

async function withGeminiRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const errObj = error as { status?: number; statusCode?: number; message?: string };
      const code = errObj?.statusCode || errObj?.status;
      const msg = String(errObj?.message || '');
      const isTransient =
        code === 503 ||
        code === 429 ||
        code === 500 ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('"code":503') ||
        msg.includes('high demand') ||
        msg.includes('fetch failed');

      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      const delayMs = 850 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function handleGeminiError(res: Response, error: unknown): void {
  const errObj = error as { status?: number; statusCode?: number; message?: string };
  let statusCode = errObj?.statusCode || errObj?.status || 500;
  let message =
    errObj?.message || 'An unexpected error occurred while communicating with Gemini.';

  // Unwrap nested SDK JSON error string if present
  if (message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error?.message) {
        message = parsed.error.message;
      }
      if (parsed?.error?.code && statusCode === 500) {
        statusCode = parsed.error.code;
      }
    } catch {
      // keep original message
    }
  }

  if (
    statusCode === 403 ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID')
  ) {
    message =
      'Gemini API key was rejected or lacks permission. Verify GEMINI_API_KEY in Settings > Secrets.';
  } else if (statusCode === 429 || message.includes('RESOURCE_EXHAUSTED')) {
    message =
      'Gemini API rate limit or quota was exceeded. Wait a moment and retry, or check billing quota in Settings > Secrets.';
  } else if (statusCode === 503 || message.includes('high demand') || message.includes('UNAVAILABLE')) {
    message =
      'Gemini service is temporarily experiencing high demand. Please retry in a few seconds.';
  } else if (statusCode === 404 || message.includes('NOT_FOUND')) {
    message = `Configured Gemini model (${MODEL_NAME}) could not be reached: ${message}`;
  }

  console.error('[TaazaOps AI Error]', statusCode, message);
  res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
    error: message,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
}

// ---------------------------------------------------------------------------
// Strictly Scoped Read-Only Authorized Backend Tool Declarations & Executor
// ---------------------------------------------------------------------------
const ASSISTANT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_inventory_issues',
    description:
      'Retrieve authorized inventory issues for the active shop: expiry/overdue batch alerts, low-stock items, and slow-moving or excess-stock products.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: "Filter type: 'all', 'expiry', 'low_stock', or 'slow_or_excess'.",
        },
      },
      required: ['category'],
    },
  },
  {
    name: 'compare_sales_periods',
    description:
      'Compare sales performance between the last 7 days and the prior 7-day period, plus recent invoices and top-selling product.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeRecentInvoices: {
          type: Type.BOOLEAN,
          description: 'Whether to include the latest recorded invoices.',
        },
      },
    },
  },
  {
    name: 'get_report_summary',
    description:
      'Fetch the active shop KPI report summary including stock valuation, gross revenue, gross profit, waste/damage losses, demand forecasts, and daily suggested actions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeForecasts: {
          type: Type.BOOLEAN,
          description: 'Whether to include 7-day and 14-day demand forecast figures.',
        },
      },
    },
  },
  {
    name: 'explain_combo_recommendations',
    description:
      'Retrieve smart combo offers (suggested, approved, rejected), margins, discounts, and customer purchase co-occurrence patterns (support, confidence, lift) for the active shop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        statusFilter: {
          type: Type.STRING,
          description: "Optional filter: 'all', 'suggested', or 'approved'.",
        },
      },
    },
  },
  {
    name: 'search_product_catalog',
    description:
      'Retrieve full product catalog entries (including healthy/normal products, SKUs, barcodes, categories, prices, stock levels, and active/expired batches) for the active shop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional product name, category, SKU, barcode, or supplier filter. Leave empty to list all products.',
        },
        includeBatches: {
          type: Type.BOOLEAN,
          description: 'Whether to attach batch numbers, quantities, statuses, and expiry dates per product.',
        },
      },
    },
  },
  {
    name: 'get_supplier_summary',
    description:
      'Retrieve supplier directory details, contact terms, supplied SKUs, stock cost value, and purchase spend totals for the active shop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        supplierQuery: {
          type: Type.STRING,
          description: 'Optional partial supplier name to filter results.',
        },
      },
    },
  },
];

function executeScopedAssistantTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: Record<string, unknown>
): Record<string, unknown> {
  const business = (ctx.business as Record<string, unknown>) || {};
  const shopName = String(business.name || 'Current Shop');
  const currency = String(business.currency || '₹');

  switch (toolName) {
    case 'get_inventory_issues': {
      const category = String(args.category || 'all').toLowerCase();
      const expiryAlerts = Array.isArray(ctx.expiryAlerts) ? ctx.expiryAlerts : [];
      const lowStockItems = Array.isArray(ctx.lowStockItems) ? ctx.lowStockItems : [];
      const slowMovingAndExcess = Array.isArray(ctx.slowMovingAndExcess)
        ? ctx.slowMovingAndExcess
        : [];

      return {
        shopName,
        currency,
        thresholds: business.thresholds ?? {},
        expiryAlerts:
          category === 'all' || category === 'expiry' ? expiryAlerts : undefined,
        lowStockItems:
          category === 'all' || category === 'low_stock' ? lowStockItems : undefined,
        slowMovingAndExcess:
          category === 'all' || category === 'slow_or_excess'
            ? slowMovingAndExcess
            : undefined,
      };
    }

    case 'compare_sales_periods': {
      const salesPerf = (ctx.salesPerformanceComparison as Record<string, unknown>) || {};
      const todaySalesSummary = (ctx.todaySalesSummary as Record<string, unknown>) || {};
      const recentSales = Array.isArray(ctx.recentSales) ? ctx.recentSales : [];
      return {
        shopName,
        currency,
        todaySalesSummary,
        salesPerformanceComparison: salesPerf,
        recentInvoices: args.includeRecentInvoices === false ? [] : recentSales.slice(0, 15),
      };
    }

    case 'get_report_summary': {
      const kpis = (ctx.summaryKPIs as Record<string, unknown>) || {};
      const forecasts = Array.isArray(ctx.forecasts) ? ctx.forecasts : [];
      const dailySuggestedActions = Array.isArray(ctx.dailySuggestedActions)
        ? ctx.dailySuggestedActions
        : [];
      return {
        shopName,
        currency,
        isDemoData: Boolean(business.isDemoData),
        summaryKPIs: kpis,
        dailySuggestedActions,
        forecasts: args.includeForecasts === false ? undefined : forecasts,
      };
    }

    case 'explain_combo_recommendations': {
      const statusFilter = String(args.statusFilter || 'all').toLowerCase();
      const combos = Array.isArray(ctx.combos)
        ? (ctx.combos as Array<Record<string, unknown>>)
        : [];
      const filteredCombos =
        statusFilter === 'suggested' || statusFilter === 'approved'
          ? combos.filter((c) => String(c.status).toLowerCase() === statusFilter)
          : combos;
      const purchasePatterns = Array.isArray(ctx.purchasePatterns) ? ctx.purchasePatterns : [];

      return {
        shopName,
        currency,
        minGrossMarginPct: (business.thresholds as Record<string, unknown>)?.minGrossMarginPct,
        combos: filteredCombos,
        purchasePatterns,
      };
    }

    case 'search_product_catalog': {
      const queryText = String(args.query || '').trim().toLowerCase();
      const includeBatches = args.includeBatches !== false;
      const products = Array.isArray(ctx.products)
        ? (ctx.products as Array<Record<string, unknown>>)
        : [];
      const batches = Array.isArray(ctx.batches)
        ? (ctx.batches as Array<Record<string, unknown>>)
        : [];

      const matched = queryText
        ? products.filter((p) => {
            const hay = `${p.name || ''} ${p.category || ''} ${p.sku || ''} ${p.barcode || ''} ${p.supplier || ''}`.toLowerCase();
            return hay.includes(queryText);
          })
        : products;

      return {
        shopName,
        currency,
        totalCatalogProducts: products.length,
        matchedCount: matched.length,
        products: matched.slice(0, 40).map((p) => {
          const prodBatches = includeBatches
            ? batches.filter((b) => b.productId === p.id)
            : undefined;
          return {
            ...p,
            batches: prodBatches,
          };
        }),
      };
    }

    case 'get_supplier_summary': {
      const queryText = String(args.supplierQuery || '').trim().toLowerCase();
      const suppliers = Array.isArray(ctx.suppliers)
        ? (ctx.suppliers as Array<Record<string, unknown>>)
        : [];
      const matched = queryText
        ? suppliers.filter((s) => String(s.name || '').toLowerCase().includes(queryText))
        : suppliers;

      return {
        shopName,
        currency,
        supplierCount: matched.length,
        suppliers: matched,
      };
    }

    default:
      return { error: `Tool "${toolName}" is not authorized.` };
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (!err) {
      next();
      return;
    }
    const e = err as { type?: string; status?: number; message?: string };
    if (e.type === 'entity.too.large' || e.status === 413) {
      res.status(413).json({ error: 'Uploaded file or payload exceeds the 10MB server limit. Please use a smaller image.' });
      return;
    }
    if (e instanceof SyntaxError || e.type === 'entity.parse.failed' || e.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'TaazaOps API',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      emailConfigured: Boolean(process.env.EMAIL_WEBHOOK_URL?.trim()),
    });
  });

  app.post('/api/notifications/send-email', async (req: Request, res: Response) => {
    try {
      const { recipientEmail, shopName, alerts } = req.body as {
        recipientEmail?: string;
        shopName?: string;
        alerts?: Array<{ priority?: string; title?: string; message?: string; status?: string }>;
      };

      const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
      if (!webhookUrl) {
        res.status(503).json({
          emailConfigured: false,
          error:
            'External email delivery is not configured yet. Set EMAIL_WEBHOOK_URL in your server environment variables to enable email alert dispatch.',
        });
        return;
      }

      if (
        !recipientEmail ||
        typeof recipientEmail !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim())
      ) {
        res.status(400).json({ error: 'A valid recipient email address is required.' });
        return;
      }

      if (!Array.isArray(alerts) || alerts.length === 0) {
        res.status(400).json({ error: 'At least one alert item is required to send an email digest.' });
        return;
      }

      const webhookResponse = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'TaazaOps',
          recipientEmail: recipientEmail.trim(),
          shopName: typeof shopName === 'string' ? shopName.slice(0, 120) : 'TaazaOps Store',
          sentAt: new Date().toISOString(),
          alerts: alerts.slice(0, 25).map((a) => ({
            priority: String(a.priority || 'medium'),
            status: String(a.status || 'open'),
            title: String(a.title || '').slice(0, 160),
            message: String(a.message || '').slice(0, 400),
          })),
        }),
      });

      if (!webhookResponse.ok) {
        const text = await webhookResponse.text().catch(() => '');
        res.status(502).json({
          emailConfigured: true,
          error: `Email webhook returned HTTP ${webhookResponse.status}${text ? `: ${text.slice(0, 160)}` : ''}`,
        });
        return;
      }

      res.json({
        ok: true,
        emailConfigured: true,
        sentCount: Math.min(25, alerts.length),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to dispatch email notification.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/assistant', async (req: Request, res: Response) => {
    try {
      const { messages, businessContext, imageBase64, imageMimeType } = req.body as {
        messages?: Array<{ role: string; content: string }>;
        businessContext?: Record<string, unknown>;
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Conversation messages array is required.' });
        return;
      }
      if (!businessContext || typeof businessContext !== 'object') {
        res.status(400).json({ error: 'Business context payload is required.' });
        return;
      }

      const allowedImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      let imagePart: { inlineData: { mimeType: string; data: string } } | null = null;
      if (imageBase64 && typeof imageBase64 === 'string' && imageBase64.trim().length > 0) {
        if (!imageMimeType || !allowedImageMimes.has(imageMimeType)) {
          res.status(400).json({
            error: 'Unsupported assistant image format. Upload JPG, PNG, or WEBP.',
          });
          return;
        }
        const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
        if (cleanBase64.length > 9_500_000) {
          res.status(413).json({
            error: 'Attached image exceeds 7MB limit. Please upload a smaller photo.',
          });
          return;
        }
        imagePart = {
          inlineData: {
            mimeType: imageMimeType,
            data: cleanBase64,
          },
        };
      }

      const rawSanitized: Content[] = messages
        .slice(-12)
        .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 4000) }],
        }));

      // Gemini chat histories must start with a 'user' turn
      const firstUserIdx = rawSanitized.findIndex((m) => m.role === 'user');
      const sanitizedMessages = firstUserIdx >= 0 ? rawSanitized.slice(firstUserIdx) : [];

      if (sanitizedMessages.length === 0) {
        res.status(400).json({ error: 'At least one non-empty user message is required.' });
        return;
      }

      if (imagePart) {
        for (let i = sanitizedMessages.length - 1; i >= 0; i -= 1) {
          if (sanitizedMessages[i].role === 'user') {
            const prevParts = sanitizedMessages[i].parts || [];
            sanitizedMessages[i] = {
              role: 'user',
              parts: [imagePart, ...prevParts],
            };
            break;
          }
        }
      }

      const ai = getGeminiClient();
      const bizMeta = (businessContext.business as Record<string, unknown>) || {};

      const systemInstruction = [
        'You are "TaazaOps AI Assistant", an operations analyst for a retail shop or grocery store.',
        `Currently authorized shop workspace: "${String(bizMeta.name || 'Shop')}" (Currency: ${String(bizMeta.currency || '₹')}, Demo Data: ${Boolean(bizMeta.isDemoData)}).`,
        'You do NOT have unrestricted database access. Use the authorized read-only backend functions provided to retrieve the product catalog/batches, inventory issues, sales period comparisons, report summaries, combo recommendations/basket patterns, and supplier data for this shop.',
        'If the user attaches a photo (product label, shelf photo, damaged item, or receipt), analyze ONLY what is clearly visible and cross-check it with the authorized shop catalog tools when helpful; never invent illegible dates or numbers.',
        'CRITICAL RULES:',
        '1. Always call the appropriate authorized function(s) before answering questions about products, stock, batches, expiry, sales periods, combos, suppliers, or reports. Use search_product_catalog for specific product or category lookups.',
        '2. NEVER invent, estimate, or extrapolate sales figures, stock quantities, expiry dates, batch numbers, lift values, or profit amounts.',
        '3. If a period has 0 sales or missing comparison data (e.g., revenueDeltaPct is null), explicitly report that there is insufficient prior-period data instead of guessing.',
        '4. Distinguish gross profit from net profit (the platform tracks gross profit: revenue minus product purchase cost; operating overhead is not tracked).',
        '5. You CANNOT directly modify inventory, record sales, or approve combo offers. Remind the owner to review and confirm actions in the relevant TaazaOps screen.',
        '6. Keep responses clear, structured, plain-language, and cite exact product names, batch numbers, and metrics returned by the functions.',
      ].join('\n');

      const tools = [{ functionDeclarations: ASSISTANT_FUNCTION_DECLARATIONS }];
      const contents: Content[] = [...sanitizedMessages];
      const toolsUsedSet = new Set<string>();

      let finalReply = '';
      for (let round = 0; round < 4; round += 1) {
        const response = await withGeminiRetry(() =>
          ai.models.generateContent({
            model: MODEL_NAME,
            contents,
            config: {
              systemInstruction,
              tools,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );

        const functionCalls = response.functionCalls;
        const previousContent = response.candidates?.[0]?.content;

        if (!functionCalls || functionCalls.length === 0) {
          finalReply = (response.text ?? '').trim();
          break;
        }

        if (previousContent) {
          contents.push(previousContent);
        }

        const functionResponseParts = functionCalls.map((fc) => {
          const toolName = fc.name || 'unknown';
          toolsUsedSet.add(toolName);
          const result = executeScopedAssistantTool(
            toolName,
            (fc.args as Record<string, unknown>) || {},
            businessContext
          );
          return {
            functionResponse: {
              id: fc.id,
              name: toolName,
              response: result,
            },
          };
        });

        contents.push({
          role: 'user',
          parts: functionResponseParts,
        });
      }

      if (!finalReply) {
        // Fallback synthesis call if model ended on tool calls
        const fallbackResp = await withGeminiRetry(() =>
          ai.models.generateContent({
            model: MODEL_NAME,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );
        finalReply = (fallbackResp.text ?? '').trim();
      }

      if (!finalReply) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      res.json({
        reply: finalReply,
        toolsUsed: Array.from(toolsUsedSet),
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post('/api/ai/insights', async (req: Request, res: Response) => {
    try {
      const { businessContext } = req.body as { businessContext?: Record<string, unknown> };
      if (!businessContext || typeof businessContext !== 'object') {
        res.status(400).json({ error: 'Business context payload is required.' });
        return;
      }

      const ai = getGeminiClient();
      const contextJson = JSON.stringify(businessContext).slice(0, 50000);

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Analyze this shop snapshot and produce 3 to 4 concise daily operational insights strictly grounded in the numbers provided:\n\n${contextJson}`,
        config: {
          systemInstruction:
            'You are TaazaOps Daily Briefing Analyst. Produce factual, short operational insights grounded strictly in the provided JSON. Never invent numbers. Distinguish gross profit from net profit.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING, description: 'One concise summary sentence for today.' },
              insights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    category: { type: Type.STRING, description: 'expiry | stock | velocity | combo | sales' },
                    priority: { type: Type.STRING, description: 'high | medium | low' },
                    metricHighlight: { type: Type.STRING },
                    summary: { type: Type.STRING },
                  },
                  required: ['title', 'category', 'priority', 'metricHighlight', 'summary'],
                },
              },
            },
            required: ['headline', 'insights'],
          },
        },
      })
      );

      const parsed = parseGeminiJson(response.text);
      res.json(parsed);
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post('/api/ai/parse-invoice', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
      const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Base64 file content is required.' });
        return;
      }
      if (!mimeType || !allowedMimes.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported file format. Please upload PNG, JPG, WEBP, or PDF.' });
        return;
      }

      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const ai = getGeminiClient();

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanBase64,
                },
              },
              {
                text: 'Extract supplier invoice details and line items for human verification. Only extract values clearly visible in the document; if a field is illegible or absent, leave it empty or 0 and mention it in confidenceNote.',
              },
            ],
          },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: { type: Type.STRING },
              invoiceNumber: { type: Type.STRING },
              invoiceDate: { type: Type.STRING },
              currencySymbol: { type: Type.STRING },
              grandTotal: { type: Type.NUMBER },
              confidenceNote: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productName: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    unitPrice: { type: Type.NUMBER },
                    lineTotal: { type: Type.NUMBER },
                  },
                  required: ['productName', 'quantity', 'unit', 'unitPrice', 'lineTotal'],
                },
              },
            },
            required: ['supplierName', 'invoiceNumber', 'invoiceDate', 'items', 'grandTotal', 'confidenceNote'],
          },
        },
      })
      );

      const parsed = parseGeminiJson(response.text);
      res.json(parsed);
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post('/api/ai/scan-product', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
      const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Base64 product image content is required.' });
        return;
      }
      if (!mimeType || !allowedMimes.has(mimeType)) {
        res.status(400).json({
          error: 'Unsupported product image format. Please capture or upload JPG, PNG, or WEBP.',
        });
        return;
      }

      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const ai = getGeminiClient();

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanBase64,
                },
              },
              {
                text: [
                  'Inspect this retail grocery product photo for inventory onboarding and safety screening.',
                  'Extract ONLY readable information clearly visible on the packaging or label:',
                  '- productName, brand, category, packageSizeOrQty (e.g. "500g", "1L"), suggested unit (e.g. "packs", "bottles", "bags"), batchNumber, manufacturingDate (YYYY-MM-DD if possible), expiryDate (YYYY-MM-DD if possible), and barcode digits if visible.',
                  '- NEVER invent, guess, or fabricate unreadable dates, batch codes, weights, or barcodes. Leave unreadable fields as empty strings "" and list their names in uncertainFields.',
                  '- Inspect the packaging visually for physical damage (dents, tears, leaks, moisture stains, broken seal, bloating/swelling, or mold). Set damageObserved=true if any concern is visible, and provide a cautious damageWarning instructing human staff to physically inspect the item—NEVER declare an item safe or unsafe as a final verdict.',
                ].join('\n'),
              },
            ],
          },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              productName: { type: Type.STRING },
              brand: { type: Type.STRING },
              category: { type: Type.STRING },
              packageSizeOrQty: { type: Type.STRING },
              unit: { type: Type.STRING },
              batchNumber: { type: Type.STRING },
              manufacturingDate: { type: Type.STRING },
              expiryDate: { type: Type.STRING },
              barcode: { type: Type.STRING },
              damageObserved: { type: Type.BOOLEAN },
              damageWarning: { type: Type.STRING },
              uncertainFields: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              confidenceNote: { type: Type.STRING },
            },
            required: [
              'productName',
              'brand',
              'category',
              'packageSizeOrQty',
              'unit',
              'batchNumber',
              'manufacturingDate',
              'expiryDate',
              'barcode',
              'damageObserved',
              'damageWarning',
              'uncertainFields',
              'confidenceNote',
            ],
          },
        },
      })
      );

      const parsed = parseGeminiJson(response.text);
      res.json(parsed);
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TaazaOps server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TaazaOps server:', err);
  process.exit(1);
});
