"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { openTelegram } from "@/lib/telegram-link";
import { LeadAvatar } from "@/features/admin/telegram/LeadAvatar";

interface Lead {
  id: string;
  telegramUserId: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  phone: string | null;
  status: string;
  leadScore: number;
  lastActive: string | null;
  telegramContactStatus: string | null;
  companyGroupStatus: string | null;
  sourceGroups: string | null;
  tags: string | null;
  notes: string | null;
  createdAt: string;
  syncedAt: string | null;
}

const LEAD_STATUSES = [
  { key: "new", label: "New", color: "#3B82F6", text: "#1D4ED8" },
  { key: "contacted", label: "Contacted", color: "#F97316", text: "#C2410C" },
  { key: "interested", label: "Interested", color: "#F59E0B", text: "#B45309" },
  { key: "follow_up", label: "Follow Up", color: "#8B5CF6", text: "#6D28D9" },
  { key: "customer", label: "Customer", color: "#10B981", text: "#047857" },
  { key: "not_interested", label: "Not Interested", color: "#6B7280", text: "#4B5563" },
  { key: "blocked", label: "Blocked", color: "#EF4444", text: "#B91C1C" },
  { key: "archived", label: "Archived", color: "#9CA3AF", text: "#6B7280" },
] as const;

const pretty = (s: string | null | undefined) => (s ? s.replace(/_/g, " ") : "—");

export default function TelegramLeadDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [lead, setLead] = useState<Lead | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [status, setStatus] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/telegram/leads/${params.id}`, { credentials: "include" });
    if (res.status === 404) {
      setNotFound(true);
      return;
    }
    const data = await res.json();
    setLead(data.lead);
    setStatus(data.lead?.status ?? "");
    setNotes(data.lead?.notes ?? "");
  }, [params.id]);

  useEffect(() => {
    const t = setTimeout(() => load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const save = async (patch: { status?: string; notes?: string }) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/telegram/leads/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (res.ok && data.lead) {
        setLead(data.lead);
        setSavedFlash(true);
        setTimeout(() => setSavedFlash(false), 1600);
      } else {
        alert(data.error || "Save failed");
      }
    } finally {
      setSaving(false);
    }
  };

  if (notFound) {
    return (
      <div className="text-center py-20">
        <p className="text-[15px] text-[#5A6072]">Lead not found.</p>
        <button onClick={() => router.push("/admin/telegram/leads")} className="mt-3 text-[13px] text-[#1D4ED8] hover:underline">← Back to leads</button>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-10 w-10 border-[3px] border-[#2563EB]/25 border-t-[#2563EB]" />
      </div>
    );
  }

  const name = [lead.firstName, lead.lastName].filter(Boolean).join(" ") || "Unnamed lead";
  const meta = LEAD_STATUSES.find(s => s.key === lead.status);

  return (
    <div className="space-y-4 max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button onClick={() => router.push("/admin/telegram/leads")} className="flex items-center gap-1.5 text-[13px] text-[#1D4ED8] hover:underline font-medium">
          <ArrowLeft className="w-4 h-4" /> Back to leads
        </button>
        <button
          onClick={() => openTelegram({ username: lead?.username, userId: lead?.telegramUserId })}
          disabled={!lead}
          className="flex items-center gap-1.5 text-[13px] font-medium text-[#1D4ED8] hover:underline disabled:opacity-50"
        >
          Open in Telegram ↗
        </button>
      </div>

      {/* Profile card */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] overflow-hidden">
        <div className="px-5 py-4 text-white relative overflow-hidden" style={{ background: "linear-gradient(135deg, #1D4ED8, #6332DF)" }}>
          <div className="absolute -right-5 -top-9 w-32 h-32 rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} />
          <div className="relative flex items-center gap-3.5">
            <LeadAvatar telegramUserId={lead.telegramUserId} name={name} size={52} />
            <div className="min-w-0">
              <h1 className="text-[18px] font-bold leading-tight">{name}</h1>
              <p className="text-[12.5px] text-white/75 truncate">
                {lead.username ? `@${lead.username}` : `ID ${lead.telegramUserId}`}
                {lead.phone ? ` · ${lead.phone}` : ""}
              </p>
            </div>
          </div>
        </div>

        {/* Info grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4">
          {([
            ["Lead score", String(lead.leadScore ?? 0)],
            ["Status", pretty(lead.status)],
            ["Last active", pretty(lead.lastActive)],
            ["Contact status", pretty(lead.telegramContactStatus)],
            ["Company group", pretty(lead.companyGroupStatus)],
            ["First seen", lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : "—"],
            ["Last synced", lead.syncedAt ? new Date(lead.syncedAt).toLocaleString() : "—"],
            ["Telegram ID", String(lead.telegramUserId)],
          ] as const).map(([label, value]) => (
            <div key={label} className="bg-[#FAFBFD] rounded-xl px-3 py-2.5 border border-[#F0F1F6]">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#8A8FA3]">{label}</p>
              <p className="text-[13px] text-[#333A45] mt-0.5 capitalize break-words">{value}</p>
            </div>
          ))}
          <div className="bg-[#FAFBFD] rounded-xl px-3 py-2.5 border border-[#F0F1F6] sm:col-span-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Source groups</p>
            <p className="text-[12.5px] text-[#333A45] mt-0.5">{lead.sourceGroups || "—"}</p>
          </div>
          <div className="bg-[#FAFBFD] rounded-xl px-3 py-2.5 border border-[#F0F1F6] sm:col-span-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Tags</p>
            <p className="text-[12.5px] text-[#333A45] mt-0.5">{lead.tags || "—"}</p>
          </div>
        </div>
      </div>

      {/* Status editor */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[14px] font-semibold text-[#333A45]">Lead status</h2>
            {savedFlash && <span className="text-[11px] font-medium text-[#047857]">saved ✓</span>}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-9 rounded-lg border border-[#E5E7EF] px-2 text-[12.5px] bg-white"
            >
              {LEAD_STATUSES.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
            <button
              onClick={() => save({ status })}
              disabled={saving || status === lead.status}
              className="flex items-center gap-1.5 h-9 px-4 text-white rounded-lg text-[12.5px] font-semibold disabled:opacity-50"
              style={{ background: "linear-gradient(135deg, #2563EB, #1D4ED8)" }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${saving ? "animate-spin" : ""}`} />
              Save status
            </button>
          </div>
        </div>
        {meta && (
          <div className="mt-2">{/* current status pill */}
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
              style={{ background: meta.color + "14", color: meta.text }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: meta.color }} />
              saved as {meta.label}
            </span>
          </div>
        )}
      </div>

      {/* Notes */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
        <h2 className="text-[14px] font-semibold text-[#333A45] mb-2">Notes</h2>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="What did you talk about? Anything useful for converting this lead..."
          className="w-full rounded-lg border border-[#E5E7EF] p-3 text-[13px] bg-[#FAFBFD] outline-none focus:border-[#2563EB] focus:bg-white resize-y"
        />
        <div className="flex justify-end mt-2">
          <button
            onClick={() => save({ notes })}
            disabled={saving || notes === (lead.notes ?? "")}
            className="h-9 px-4 text-white rounded-lg text-[12.5px] font-semibold disabled:opacity-50"
            style={{ background: "linear-gradient(135deg, #2563EB, #1D4ED8)" }}
          >
            Save notes
          </button>
        </div>
      </div>
    </div>
  );
}
