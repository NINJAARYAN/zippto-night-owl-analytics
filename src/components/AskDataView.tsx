import { useState, useRef, useEffect } from 'react';
import { Send } from 'lucide-react';

interface Message {
  role: 'user' | 'assistant';
  text: string;
}

const STARTER_QUESTIONS = [
  'Should Zippto keep Night Owl running in Bengaluru and Mumbai?',
  'Why did free delivery fail even though it gave +14.85% lift?',
  'Which single store makes money at night today?',
  'What happened to the 12,071 orders misclassified by UTC?',
  'Is there any daytime halo effect for night users?',
];

export function AskDataView() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'Ask anything about the cleaned Zippto Night Owl dataset — unit economics, city & store profitability, the A/B experiment, data quality fixes, or the 4-week forecast. Every answer is grounded strictly in our verified dataset summary.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || loading) return;
    setError(null);
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, text: q }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      const resp = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          history: messages.slice(1), // skip initial welcome blurb
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Request failed');
      }
      setMessages([...nextHistory, { role: 'assistant', text: json.answer }]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to reach server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-ink">Ask the Data</h2>
        <p className="text-xs text-ink-subtle mt-0.5">
          Interactive Q&A grounded strictly in verified Zippto Night Owl metrics, SQL results, and statistical tests
        </p>
      </div>

      {/* Starter Chips */}
      <div className="flex flex-wrap gap-2">
        {STARTER_QUESTIONS.map((sq) => (
          <button
            key={sq}
            onClick={() => ask(sq)}
            disabled={loading}
            className="px-3 py-1.5 text-xs font-medium bg-surface border border-border rounded-lg text-ink-muted hover:text-ink hover:border-border-strong transition-colors cursor-pointer disabled:opacity-50"
          >
            {sq}
          </button>
        ))}
      </div>

      {/* Chat Surface */}
      <div className="bg-surface border border-border rounded-xl flex flex-col h-[540px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-accent text-white'
                    : 'bg-surface-subtle text-ink border border-border/60'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-surface-subtle border border-border/60 rounded-xl px-4 py-3 text-xs text-ink-subtle">
                Analyzing verified dataset metrics...
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-negative/30 bg-negative/5 px-4 py-2.5 text-xs text-negative">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="p-3 border-t border-border flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question (e.g., Compare Gurugram vs Bengaluru breakeven)..."
            className="flex-1 h-10 px-3.5 text-sm bg-canvas border border-border rounded-lg text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-accent/20"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
