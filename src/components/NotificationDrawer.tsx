import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Mail,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  NavSection,
  NotificationItem,
  NotificationStatus,
  PriorityLevel,
} from '../types/taaza';

interface NotificationDrawerProps {
  open: boolean;
  shopName: string;
  defaultEmail?: string;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onAcknowledge: (id: string) => Promise<void>;
  onResolve: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  shopName,
  defaultEmail,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onAcknowledge,
  onResolve,
  onReopen,
  onNavigate,
}) => {
  const [filterPriority, setFilterPriority] = useState<'all' | PriorityLevel>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | NotificationStatus>('open');
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [recipientEmail, setRecipientEmail] = useState(defaultEmail || '');
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultEmail && !recipientEmail) {
      setRecipientEmail(defaultEmail);
    }
  }, [defaultEmail, recipientEmail]);

  useEffect(() => {
    if (!open) return;
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setEmailConfigured(Boolean(d?.emailConfigured)))
      .catch(() => setEmailConfigured(false));
  }, [open]);

  if (!open) return null;

  const filtered = notifications.filter((n) => {
    if (filterStatus !== 'all' && n.status !== filterStatus) return false;
    if (filterPriority !== 'all' && n.priority !== filterPriority) return false;
    return true;
  });

  const openCount = notifications.filter((n) => n.status === 'open').length;
  const ackCount = notifications.filter((n) => n.status === 'acknowledged').length;
  const resolvedCount = notifications.filter((n) => n.status === 'resolved').length;

  const sectionForType = (type: NotificationItem['type']): NavSection => {
    if (type === 'expiry' || type === 'overdue') return 'expiry';
    if (type === 'low_stock') return 'inventory';
    if (type === 'combo') return 'combos';
    return 'intelligence';
  };

  const priorityTextColor = (priority: PriorityLevel) => {
    if (priority === 'high') return 'text-rose-700';
    if (priority === 'medium') return 'text-amber-700';
    return 'text-emerald-700';
  };

  const formatTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleTriggerBrowserPush = async () => {
    setPushStatusMsg(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushStatusMsg('Browser Web Notifications API is not supported in this browser.');
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch {
        setPushStatusMsg('Browser blocked permission prompt (common in embedded preview frames).');
        return;
      }
    }

    if (perm !== 'granted') {
      setPushStatusMsg(
        `Browser push permission is "${perm}". Enable notifications in browser site settings to receive desktop alerts.`
      );
      return;
    }

    const topAlert =
      notifications.find((n) => n.status === 'open' && n.priority === 'high') ||
      notifications.find((n) => n.status === 'open') ||
      notifications[0];

    try {
      new Notification(`TaazaOps · ${shopName}`, {
        body: topAlert
          ? `${topAlert.title}: ${topAlert.message}`
          : 'No open operational alerts right now.',
      });
      setPushStatusMsg('Desktop push notification dispatched for the top open alert.');
    } catch {
      setPushStatusMsg('Browser blocked notification dispatch inside this embedded iframe context.');
    }
  };

  const handleSendEmailDigest = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailStatusMsg(null);
    const activeAlerts = notifications.filter((n) => n.status !== 'resolved');
    if (activeAlerts.length === 0) {
      setEmailStatusMsg({ ok: false, text: 'No open or acknowledged alerts to send.' });
      return;
    }

    setEmailSending(true);
    try {
      const res = await fetch('/api/notifications/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientEmail: recipientEmail.trim(),
          shopName,
          alerts: activeAlerts.map((a) => ({
            priority: a.priority,
            status: a.status,
            title: a.title,
            message: a.message,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEmailStatusMsg({
          ok: false,
          text: data.error || 'Email alert service is not configured.',
        });
        return;
      }
      setEmailStatusMsg({
        ok: true,
        text: `Sent ${data.sentCount} alert(s) to ${recipientEmail.trim()}.`,
      });
    } catch (err) {
      setEmailStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach email notification service.',
      });
    } finally {
      setEmailSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Notification Centre
              </h2>
              <p className="text-[11px] text-slate-500">{shopName}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#064E3B] hover:bg-emerald-50 rounded-md transition-colors whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark read
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status Workflow Tabs + Severity Filter */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'open', label: `Open (${openCount})` },
                { id: 'acknowledged', label: `Acknowledged (${ackCount})` },
                { id: 'resolved', label: `Resolved (${resolvedCount})` },
                { id: 'all', label: `All (${notifications.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterStatus === tab.id
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[11px]">
            <span className="text-slate-500 mr-1">Severity:</span>
            {(['all', 'high', 'medium', 'low'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setFilterPriority(level)}
                className={`px-2 py-1 rounded capitalize transition-colors ${
                  filterPriority === level
                    ? 'bg-[#064E3B] text-white font-semibold'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>

        {/* Alerts List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                No alerts matching this status &amp; severity filter
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Operational alerts track expiry batches, low inventory, slow movers, and pending combos automatically.
              </p>
            </div>
          ) : (
            filtered.map((n) => (
              <div
                key={n.id}
                className={`p-4 transition-colors space-y-2 ${
                  n.status === 'resolved'
                    ? 'bg-slate-50/70 opacity-75'
                    : n.status === 'acknowledged'
                      ? 'bg-white'
                      : 'bg-emerald-50/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={`font-semibold uppercase tracking-wide ${priorityTextColor(n.priority)}`}>
                    {n.priority} Severity · {n.type.replace('_', ' ')}
                  </span>
                  <span className="font-mono-num text-slate-500">
                    {formatTime(n.createdAt)}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{n.message}</p>
                </div>

                {(n.acknowledgedAt || n.resolvedAt) && (
                  <p className="text-[11px] font-mono-num text-slate-500">
                    {n.acknowledgedAt ? `Ack: ${formatTime(n.acknowledgedAt)}` : ''}
                    {n.acknowledgedAt && n.resolvedAt ? ' · ' : ''}
                    {n.resolvedAt ? `Resolved: ${formatTime(n.resolvedAt)}` : ''}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onMarkRead(n.id);
                      onNavigate(sectionForType(n.type));
                      onClose();
                    }}
                    className="text-xs font-semibold text-[#064E3B] hover:underline"
                  >
                    Open Module
                  </button>

                  <div className="flex items-center gap-1.5">
                    {n.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => void onAcknowledge(n.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
                      >
                        <Check className="w-3 h-3" />
                        Acknowledge
                      </button>
                    )}
                    {n.status !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() => void onResolve(n.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#064E3B] rounded-md hover:bg-[#065F46] transition-colors"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Resolve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onReopen(n.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reopen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* External Channels: Browser Push & Email Digest */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Push &amp; Email Integrations</span>
            <button
              type="button"
              onClick={handleTriggerBrowserPush}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-[#064E3B] bg-white border border-slate-200 rounded-md hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
            >
              <BellRing className="w-3.5 h-3.5" />
              Test Browser Push
            </button>
          </div>
          {pushStatusMsg && <p className="text-[11px] text-slate-600">{pushStatusMsg}</p>}

          <form onSubmit={handleSendEmailDigest} className="space-y-2">
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="owner@store.com"
                className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-xs focus:outline-none focus:border-[#064E3B]"
              />
              <button
                type="submit"
                disabled={emailSending}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#064E3B] rounded-md hover:bg-[#065F46] disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                {emailSending ? 'Sending...' : 'Send Email Digest'}
              </button>
            </div>
            {emailConfigured === false && !emailStatusMsg && (
              <p className="text-[11px] text-amber-800">
                Setup required: EMAIL_WEBHOOK_URL is not configured on the server yet. Clicking Send will display the exact setup requirement instead of faking delivery.
              </p>
            )}
            {emailStatusMsg && (
              <p
                className={`text-[11px] font-medium ${
                  emailStatusMsg.ok ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {emailStatusMsg.text}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
