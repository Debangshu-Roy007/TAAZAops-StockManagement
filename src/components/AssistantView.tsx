import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ImagePlus,
  Mic,
  MicOff,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { buildAssistantBusinessContext } from '../lib/analytics';
import type { NavSection, WorkspaceSnapshot } from '../types/taaza';

interface AssistantViewProps {
  snapshot: WorkspaceSnapshot;
  onNavigate: (section: NavSection) => void;
  onSearchInventory: (query: string) => void;
  onGenerateCombos: () => Promise<number>;
}

type PendingAction =
  | {
      type: 'generate_combos';
      label: string;
      summary: string;
      status: 'pending' | 'confirmed' | 'cancelled';
    }
  | {
      type: 'open_module';
      targetSection: NavSection;
      label: string;
      summary: string;
      status: 'pending' | 'confirmed' | 'cancelled';
    };

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imagePreview?: string;
  toolsUsed?: string[];
  searchTerm?: string;
  pendingAction?: PendingAction;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

const SUGGESTED_QUESTIONS = [
  "Show products expiring this week.",
  'Which products are selling slowly?',
  'Show me low-stock products.',
  'Suggest a combo offer.',
  "Show today's sales.",
  'Search for rice.',
  'Generate and save new combo drafts.',
];

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/[*_`#>]/g, ' ')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  snapshot,
  onNavigate,
  onSearchInventory,
  onGenerateCombos,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hello! I am TaazaOps AI Assistant for ${snapshot.business.name}. Ask by voice or text about expiring stock, slow-moving items, low inventory, combo ideas, today's sales, or product searches. Data-changing actions always pause for your confirmation.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Voice Recognition & Speech Synthesis states
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [geminiHealthy, setGeminiHealthy] = useState<boolean | null>(null);
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    mimeType: string;
    name: string;
  } | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const sendQuestionRef = useRef<(q: string) => Promise<void>>(async () => {});

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, error]);

  useEffect(() => {
    setMessages([
      {
        id: `welcome-${snapshot.business.id}`,
        role: 'assistant',
        content: `Hello! I am TaazaOps AI Assistant for ${snapshot.business.name}. Ask by voice or text about expiring stock, slow-moving items, low inventory, combo ideas, today's sales, or product searches. Data-changing actions always pause for your confirmation.`,
      },
    ]);
    setError(null);
  }, [snapshot.business.id, snapshot.business.name]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.geminiConfigured === 'boolean') {
          setGeminiHealthy(data.geminiConfigured);
        }
      })
      .catch(() => {
        // Keep null if network unreachable; errors surface on submit
      });
    return () => {
      active = false;
    };
  }, []);

  const speechRecSupported = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    []
  );
  const speechSynthSupported = useMemo(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    []
  );

  // Stop speech synthesis & microphone on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = (msgId: string, text: string) => {
    if (!speechSynthSupported) {
      setVoiceError('Spoken voice replies (Web SpeechSynthesis) are not supported in this browser.');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(stripMarkdownForSpeech(text));
      utterance.lang = 'en-IN';
      utterance.rate = 1.0;
      utterance.onstart = () => setSpeakingMsgId(msgId);
      utterance.onend = () => setSpeakingMsgId((prev) => (prev === msgId ? null : prev));
      utterance.onerror = () => setSpeakingMsgId(null);
      window.speechSynthesis.speak(utterance);
    } catch {
      setVoiceError('Browser blocked spoken audio playback.');
      setSpeakingMsgId(null);
    }
  };

  const stopSpeaking = () => {
    if (speechSynthSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const appendAssistantReply = (msg: Omit<ChatMessage, 'id' | 'role'>) => {
    const id = `ast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const full: ChatMessage = { id, role: 'assistant', ...msg };
    setMessages((prev) => [...prev, full]);
    if (ttsEnabled && speechSynthSupported) {
      speakText(id, full.content);
    }
  };

  const detectCommandIntent = (rawText: string): ChatMessage | null => {
    const q = rawText.trim();
    const lower = q.toLowerCase();

    // 1. Product search lookup (read-only)
    const searchMatch = lower.match(
      /^(?:please\s+)?(?:search|find|look\s*up|check\s+stock\s+for)\s+(?:for\s+)?(.+)$/i
    );
    if (searchMatch && searchMatch[1]) {
      const term = searchMatch[1].replace(/[.?!]+$/, '').trim();
      if (term.length > 0 && !lower.includes('low-stock') && !lower.includes('expiring')) {
        const matches = snapshot.products.filter((p) => {
          const hay = `${p.name} ${p.supplier || ''} ${p.category} ${p.sku} ${p.barcode || ''} ${p.description || ''}`.toLowerCase();
          return hay.includes(term.toLowerCase());
        });

        const currency = snapshot.business.currency;
        if (matches.length === 0) {
          return {
            id: `ast-${Date.now()}`,
            role: 'assistant',
            content: `No products matched "${term}" in ${snapshot.business.name}. You can open Inventory to inspect all ${snapshot.products.length} products or add a new item.`,
            toolsUsed: ['local_catalog_search'],
            searchTerm: term,
          };
        }

        const lines = matches.slice(0, 6).map((p) => {
          const batches = snapshot.batches
            .filter((b) => b.productId === p.id && b.quantity > 0)
            .sort((a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'));
          const nearestExp = batches[0]?.expiryDate || 'No expiry set';
          return `• ${p.name} (${p.supplier}) — ${p.currentStock} ${p.unit} in stock | Sell ${currency}${p.sellingPrice} | Nearest expiry: ${nearestExp}`;
        });

        return {
          id: `ast-${Date.now()}`,
          role: 'assistant',
          content: `Found ${matches.length} product(s) matching "${term}" in ${snapshot.business.name}:\n\n${lines.join('\n')}`,
          toolsUsed: ['local_catalog_search'],
          searchTerm: term,
        };
      }
    }

    // 2. Data-changing command: Generate / Save Combo Offers (requires human confirmation!)
    const wantsGenerateCombos =
      /(generate|create|make|save|publish|build)\b.*\bcombo/i.test(lower) &&
      !/suggest|recommend|explain|show/i.test(lower);
    if (wantsGenerateCombos) {
      return {
        id: `ast-${Date.now()}`,
        role: 'assistant',
        content: `Confirmation required: You asked to generate and save new combo offer drafts for ${snapshot.business.name}. No offers have been written yet. Confirm below to run the slow-moving and co-purchase combo generator (drafts still require your price/margin approval before publishing).`,
        pendingAction: {
          type: 'generate_combos',
          label: 'Confirm & Generate Combo Drafts',
          summary: `Creates draft combo suggestions in ${snapshot.business.name}`,
          status: 'pending',
        },
      };
    }

    // 3. Other data-changing voice/text commands -> Confirmation gate + guided navigation
    const writeIntentMatch: Array<{ pattern: RegExp; target: NavSection; label: string; summary: string }> = [
      {
        pattern: /\b(add|create|delete|remove|edit|update)\b.*\b(product|stock|batch|inventory|item)\b/i,
        target: 'inventory',
        label: 'Confirm & Open Inventory Editor',
        summary: 'Review and enter exact product/batch details in Inventory before saving',
      },
      {
        pattern: /\b(record|save|create|add)\b.*\b(sale|invoice|bill|checkout)\b/i,
        target: 'sales',
        label: 'Confirm & Open Sales Checkout',
        summary: 'Verify FEFO batches, payment method, and customer bill before deducting stock',
      },
      {
        pattern: /\b(remove|dispose|write\s*off|log|mark)\b.*\b(expired|damaged|spoiled|waste)\b/i,
        target: 'expiry',
        label: 'Confirm & Open Expiry Inspection',
        summary: 'Physical inspection notes are required before removing expired or damaged stock',
      },
      {
        pattern: /\b(add|edit|delete)\b.*\bsupplier\b/i,
        target: 'suppliers',
        label: 'Confirm & Open Suppliers',
        summary: 'Review supplier contact and payment terms before updating vendor records',
      },
    ];

    for (const rule of writeIntentMatch) {
      if (rule.pattern.test(lower)) {
        return {
          id: `ast-${Date.now()}`,
          role: 'assistant',
          content: `Human confirmation required: TaazaOps never modifies inventory, sales, expiry write-offs, or supplier records automatically from a voice or chat prompt. Confirm below if you want to open the corresponding module to review and save changes safely.`,
          pendingAction: {
            type: 'open_module',
            targetSection: rule.target,
            label: rule.label,
            summary: rule.summary,
            status: 'pending',
          },
        };
      }
    }

    return null;
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Unsupported image format. Please attach a JPG, PNG, or WEBP photo.');
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      setError('Attached photo exceeds 7 MB limit. Choose a smaller image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (result) {
        setError(null);
        setAttachedImage({
          dataUrl: result,
          mimeType: file.type,
          name: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const sendQuestion = async (questionText: string) => {
    const pendingPhoto = attachedImage;
    const trimmed =
      questionText.trim() ||
      (pendingPhoto ? 'Inspect this product or store photo and compare with our inventory.' : '');
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: trimmed,
      imagePreview: pendingPhoto?.dataUrl,
    };
    const updatedHistory = [...messagesRef.current, userMsg];
    messagesRef.current = updatedHistory;
    setMessages(updatedHistory);
    setInput('');
    setAttachedImage(null);
    setError(null);

    // Check deterministic product lookup or data-changing confirmation gate first (skip when user attached an image for Gemini analysis)
    if (!pendingPhoto) {
      const intercepted = detectCommandIntent(trimmed);
      if (intercepted) {
        setMessages((prev) => [...prev, intercepted]);
        if (ttsEnabled && speechSynthSupported) {
          speakText(intercepted.id, intercepted.content);
        }
        return;
      }
    }

    setLoading(true);
    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: updatedHistory.map((m) => ({ role: m.role, content: m.content })),
          businessContext: buildAssistantBusinessContext(snapshot),
          ...(pendingPhoto
            ? {
                imageBase64: pendingPhoto.dataUrl,
                imageMimeType: pendingPhoto.mimeType,
              }
            : {}),
        }),
      });
      const rawText = await res.text();
      let data: { reply?: string; toolsUsed?: string[]; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(
          data.error ||
            `TaazaOps AI Assistant returned HTTP ${res.status}. Check server logs or configuration.`
        );
      }
      if (!data.reply || !data.reply.trim()) {
        throw new Error('Assistant returned an empty response. Please try again.');
      }
      appendAssistantReply({
        content: data.reply,
        toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to Gemini backend.');
    } finally {
      setLoading(false);
    }
  };

  sendQuestionRef.current = sendQuestion;

  const handleConfirmPendingAction = async (msgId: string, action: PendingAction) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.pendingAction
          ? { ...m, pendingAction: { ...m.pendingAction, status: 'confirmed' } }
          : m
      )
    );

    if (action.type === 'generate_combos') {
      try {
        const added = await onGenerateCombos();
        appendAssistantReply({
          content:
            added > 0
              ? `Confirmed and saved ${added} new combo offer draft(s) in ${snapshot.business.name}. Open Smart Combo Offers to review margins and approve before publishing.`
              : `Confirmed check completed: no additional unique combo pairings were needed for current slow-moving or excess stock.`,
          toolsUsed: ['confirmed_generate_combos'],
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to generate combo drafts.');
      }
    } else if (action.type === 'open_module') {
      onNavigate(action.targetSection);
    }
  };

  const handleCancelPendingAction = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.pendingAction
          ? { ...m, pendingAction: { ...m.pendingAction, status: 'cancelled' } }
          : m
      )
    );
    appendAssistantReply({
      content: 'Cancelled. No changes were made to your store records.',
    });
  };

  const toggleVoiceListening = () => {
    setVoiceError(null);

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        setIsListening(false);
      }
      return;
    }

    if (!speechRecSupported) {
      setVoiceError(
        'Voice input (Web SpeechRecognition) is not supported in this browser. Use the text input below as a fallback (Chrome or Edge recommended for microphone commands).'
      );
      return;
    }

    try {
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Ctor) return;

      const recognition = new Ctor();
      recognition.lang = 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = false;

      let finalCaptured = '';

      recognition.onstart = () => {
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalCaptured += `${piece} `;
          } else {
            interim += piece;
          }
        }
        setInterimTranscript(interim.trim());
        if (finalCaptured.trim()) {
          setInput(finalCaptured.trim());
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript('');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError(
            'Microphone permission was denied. Allow microphone access in your browser site settings or type your question below.'
          );
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Speak clearly near your microphone or type below.');
        } else if (event.error === 'audio-capture') {
          setVoiceError('No working microphone was detected on this device. Use the text input below.');
        } else {
          setVoiceError(`Voice recognition stopped (${event.error}). Type your question below.`);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        const textToRun = finalCaptured.trim();
        if (textToRun) {
          void sendQuestionRef.current(textToRun);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start browser speech recognition. Use text input below.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            TaazaOps Voice &amp; AI Business Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Voice commands, spoken responses, and scoped read-only operational queries for {snapshot.business.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!speechSynthSupported) {
                setVoiceError('Spoken responses are unavailable in this browser.');
                return;
              }
              const next = !ttsEnabled;
              setTtsEnabled(next);
              if (!next) stopSpeaking();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              ttsEnabled
                ? 'bg-[#064E3B] text-white border-[#064E3B]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {ttsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            Voice Replies: {ttsEnabled ? 'On' : 'Off'}
          </button>

          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <ShieldCheck className="w-4 h-4" />
            Scoped queries · Confirmation for writes
          </div>
        </div>
      </div>

      {geminiHealthy === false && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <span>
            Gemini API key is not configured on the server (GEMINI_API_KEY missing). AI chat queries require a configured server-side key in environment secrets; local catalog search still works.
          </span>
        </div>
      )}

      {/* Browser Voice Capability / Error Notice */}
      {!speechRecSupported && (
        <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Browser microphone speech recognition is unavailable in this browser engine (best supported in Chrome/Edge). All commands work normally via the text input or preset buttons below.
          </span>
        </div>
      )}

      {voiceError && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>{voiceError}</span>
          </div>
          <button
            type="button"
            onClick={() => setVoiceError(null)}
            className="text-amber-800 hover:text-amber-950 p-1"
            aria-label="Dismiss voice notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Suggested Voice & Text Commands */}
      <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-4">
        <p className="text-xs font-semibold text-slate-600 mb-2.5">
          Sample Voice &amp; Quick Commands
        </p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => sendQuestion(q)}
              className="px-3 py-1.5 text-xs font-medium text-[#064E3B] bg-slate-50 border border-slate-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-200 transition-colors text-left"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Container */}
      <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl flex flex-col h-[520px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] sm:max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[#064E3B] text-white shadow-xs'
                    : 'bg-slate-50 border border-slate-200/80 text-slate-900'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B]">
                      <Sparkles className="w-3.5 h-3.5 text-[#059669]" />
                      TaazaOps AI Assistant
                    </div>
                    {speechSynthSupported && (
                      <button
                        type="button"
                        onClick={() =>
                          speakingMsgId === msg.id
                            ? stopSpeaking()
                            : speakText(msg.id, msg.content)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-[#064E3B] transition-colors"
                      >
                        {speakingMsgId === msg.id ? (
                          <>
                            <VolumeX className="w-3 h-3" /> Stop Audio
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" /> Listen
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}

                {msg.role === 'user' && msg.imagePreview && (
                  <img
                    src={msg.imagePreview}
                    alt="Attached product or document"
                    referrerPolicy="no-referrer"
                    className="mb-2.5 max-h-44 rounded-lg border border-white/25 object-contain bg-black/10"
                  />
                )}

                {msg.content}

                {/* Product Search Action Button */}
                {msg.role === 'assistant' && msg.searchTerm && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => onSearchInventory(msg.searchTerm || '')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#064E3B] bg-white border border-slate-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
                    >
                      <Search className="w-3.5 h-3.5" />
                      Filter "{msg.searchTerm}" in Inventory
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Data-Changing Confirmation Gate */}
                {msg.role === 'assistant' && msg.pendingAction && (
                  <div className="mt-3 p-3 rounded-lg bg-white border border-amber-300 space-y-2.5">
                    <p className="text-xs font-semibold text-amber-900">
                      {msg.pendingAction.summary}
                    </p>
                    {msg.pendingAction.status === 'pending' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleConfirmPendingAction(msg.id, msg.pendingAction!)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {msg.pendingAction.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelPendingAction(msg.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs font-medium text-slate-600">
                        Action {msg.pendingAction.status}.
                      </p>
                    )}
                  </div>
                )}

                {msg.role === 'assistant' && msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200/80 flex items-center gap-1.5 text-[11px] font-mono-num text-slate-500">
                    <Wrench className="w-3 h-3 shrink-0 text-[#059669]" />
                    <span>Authorized queries: {msg.toolsUsed.join(', ')}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="rounded-xl px-4 py-3 bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669] taaza-typing-dot" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669] taaza-typing-dot-2" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669] taaza-typing-dot-3" />
                </span>
                <span>Analyzing store data &amp; running authorized queries...</span>
              </div>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {(isListening || attachedImage) && (
          <div className="px-3.5 pt-2.5 pb-1 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
            {isListening && (
              <span className="text-rose-700 font-medium">
                Listening via microphone — speak your TaazaOps command clearly...
              </span>
            )}
            {attachedImage && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
                <img
                  src={attachedImage.dataUrl}
                  alt={attachedImage.name}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded object-cover"
                />
                <span className="max-w-[180px] truncate font-medium text-slate-900">
                  {attachedImage.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  aria-label="Remove attached photo"
                  className="p-0.5 text-slate-400 hover:text-rose-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2"
        >
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImageSelect}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            disabled={loading}
            title="Attach product or invoice photo (JPG/PNG/WEBP)"
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg border bg-slate-50 text-[#064E3B] border-slate-200 hover:bg-emerald-50 hover:border-emerald-200 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <ImagePlus className="w-4 h-4" />
            <span className="hidden md:inline">Photo</span>
          </button>

          <button
            type="button"
            onClick={toggleVoiceListening}
            disabled={loading}
            title={isListening ? 'Stop voice listening' : 'Speak voice command'}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              isListening
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-slate-50 text-[#064E3B] border-slate-200 hover:bg-emerald-50 hover:border-emerald-200'
            }`}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span className="hidden sm:inline">{isListening ? 'Stop Mic' : 'Voice'}</span>
          </button>

          <input
            type="text"
            value={isListening && interimTranscript ? interimTranscript : input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isListening
                ? 'Listening for your command...'
                : attachedImage
                  ? 'Ask a question about the attached photo...'
                  : "Type, speak, or attach a photo (e.g. Show today's sales)..."
            }
            className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
          />
          <button
            type="submit"
            disabled={loading || (!input.trim() && !attachedImage)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors shadow-xs disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ask Assistant</span>
            <span className="sm:hidden">Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
};
