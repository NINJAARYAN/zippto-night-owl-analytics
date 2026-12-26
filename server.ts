import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

// Load verified analytics summary once at startup for grounded Q&A
const analyticsPath = path.resolve(process.cwd(), 'src/data/analytics.json');
const sqlPath = path.resolve(process.cwd(), 'sql/zippto_night_owl_queries.sql');
const analyticsRaw = fs.existsSync(analyticsPath)
  ? JSON.parse(fs.readFileSync(analyticsPath, 'utf-8'))
  : null;

function buildGroundingContext(): string {
  if (!analyticsRaw) return 'Analytics data unavailable.';
  const compact = {
    meta: analyticsRaw.meta,
    summary: analyticsRaw.summary,
    data_quality_issues: analyticsRaw.data_quality.issues,
    tz_misclass_since_launch: analyticsRaw.data_quality.tz_misclass_since_launch,
    questions_12: analyticsRaw.questions_12.map((q: { id: number; question: string; answer: string; detail: string }) => ({
      id: q.id,
      q: q.question,
      a: q.answer,
      detail: q.detail,
    })),
    city_summary: analyticsRaw.unit_economics.city_summary,
    band_summary: analyticsRaw.unit_economics.band_summary,
    sla_check: analyticsRaw.unit_economics.sla_check,
    night_stores: analyticsRaw.unit_economics.stores.filter((s: { night_enabled: boolean }) => s.night_enabled),
    experiment: {
      srm: analyticsRaw.experiment.srm,
      balance_pre_orders: analyticsRaw.experiment.balance.pre_launch_orders_per_user,
      balance_pre_aov: analyticsRaw.experiment.balance.pre_launch_aov,
      metrics: analyticsRaw.experiment.metrics,
      weekly_novelty: analyticsRaw.experiment.weekly_novelty,
      by_city: analyticsRaw.experiment.by_city,
    },
    halo: analyticsRaw.bonus.halo,
    forecast_summary: {
      method: analyticsRaw.bonus.forecast.method,
      slope_orders_per_day: analyticsRaw.bonus.forecast.slope_orders_per_day,
      weekly_growth_pct: analyticsRaw.bonus.forecast.weekly_growth_pct,
      mape_pct: analyticsRaw.bonus.forecast.mape_pct,
      total_4w_forecast: analyticsRaw.bonus.forecast.total_4w_forecast,
      weekly_forecast: analyticsRaw.bonus.forecast.weekly_forecast,
      dow_profile: analyticsRaw.bonus.forecast.dow_profile,
      scenarios: analyticsRaw.bonus.forecast.scenarios,
    },
  };
  return JSON.stringify(compact);
}

const groundingContext = buildGroundingContext();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const SYSTEM_INSTRUCTION = `You are a sharp, concise senior data analyst answering questions about the Zippto Night Owl dataset (v1.1).
Use ONLY the verified JSON facts provided below. Never invent numbers, dates, p-values, or store metrics.
If a question asks for a slice not present in the context, state that clearly and give the closest verified number.
Use Indian Rupee formatting (₹) and keep answers structured, direct, and easy to scan (short paragraphs or crisp bullet points, max ~200 words unless asked for more).
Always distinguish clearly between variable contribution margin (before ₹2,300/store-night fixed cost) and total contribution margin (after fixed cost).

VERIFIED DATASET SUMMARY (JSON):
${groundingContext}`;

// Downloadable SQL script endpoint
app.get('/api/sql', (_req, res) => {
  if (!fs.existsSync(sqlPath)) {
    res.status(404).send('SQL file not found');
    return;
  }
  res.setHeader('Content-Type', 'application/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="zippto_night_owl_queries.sql"');
  res.send(fs.readFileSync(sqlPath, 'utf-8'));
});

// Grounded "Ask the Data" endpoint using @google/genai Interactions API
app.post('/api/ask', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured in Settings > Secrets.' });
      return;
    }

    const { question, history } = req.body as {
      question?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    };

    const trimmed = typeof question === 'string' ? question.trim() : '';
    if (!trimmed) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }
    if (trimmed.length > 1000) {
      res.status(400).json({ error: 'Question is too long (max 1000 characters).' });
      return;
    }

    const inputItems: Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }> = [];
    if (Array.isArray(history)) {
      for (const turn of history.slice(-6)) {
        if (turn && typeof turn.text === 'string' && (turn.role === 'user' || turn.role === 'assistant')) {
          inputItems.push({
            type: turn.role === 'user' ? 'user_input' : 'model_output',
            content: [{ type: 'text', text: turn.text.slice(0, 2000) }],
          });
        }
      }
    }
    inputItems.push({
      type: 'user_input',
      content: [{ type: 'text', text: trimmed }],
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputItems.length === 1 ? trimmed : inputItems,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'No response text was returned. Please try rephrasing your question.' });
      return;
    }

    res.json({ answer });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    console.error('[/api/ask] Error:', message);
    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
      res.status(502).json({ error: 'Invalid or unauthorized Gemini API key. Check Settings > Secrets.' });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a moment and try again.' });
      return;
    }
    res.status(500).json({ error: 'Unable to answer right now. Please try again.' });
  }
});

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zippto Night Owl Analytics listening on http://localhost:${PORT}`);
  });
}

start();
