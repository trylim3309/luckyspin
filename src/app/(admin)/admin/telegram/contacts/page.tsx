"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Spreadsheet, Column } from "@/components/admin/Spreadsheet";
import { Users, UserCheck, RefreshCw, Pencil, X } from "lucide-react";

type Team = "KING88" | "SKY24" | "B88";

interface TelegramContact {
  id: string;
  name: string;
  username: string | null;
  phone: string | null;
  team: Team;
  createdAt: string;
  updatedAt: string;
}

const TEAM_META: Record<Team, { color: string; soft: string; text: string; gradient: string }> = {
  KING88: { color: "#9333EA", soft: "rgba(147,51,234,0.08)", text: "#7E22CE", gradient: "linear-gradient(135deg, #9333EA, #C084FC)" },
  SKY24: { color: "#3B82F6", soft: "rgba(59,130,246,0.08)", text: "#1D4ED8", gradient: "linear-gradient(135deg, #3B82F6, #60A5FA)" },
  B88: { color: "#F97316", soft: "rgba(249,115,22,0.08)", text: "#C2410C", gradient: "linear-gradient(135deg, #F97316, #FB923C)" },
};

const TEAM_KEYS: Team[] = ["KING88", "SKY24", "B88"];

const TEAM_TABS: { key: Team | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "KING88", label: "KING88" },
  { key: "SKY24", label: "SKY24" },
  { key: "B88", label: "B88" },
];

const EMPTY_FORM = { name: "", username: "", phone: "", team: "KING88" as Team };

export default function TelegramContactsPage() {
  const [contacts, setContacts] = useState<TelegramContact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  // Filters
  const [teamFilter, setTeamFilter] = useState<Team | "all">("all");

  // Edit / Create modal
  const [editTarget, setEditTarget] = useState<TelegramContact | null>(null); // null = create mode
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Fetch all contacts once; filtering is done client-side
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/telegram/contacts", { credentials: "include" });
      const data = await res.json();

      setContacts(data.contacts || []);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const realContacts = useMemo(
    () => contacts.filter(c => !c.id.startsWith("temp-")),
    [contacts]
  );

  // Contacts shown in the table: team filter + search, plus placeholder rows for quick entry
  const displayContacts = useMemo(() => {
    let visible = teamFilter === "all" ? realContacts : realContacts.filter(c => c.team === teamFilter);
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      visible = visible.filter(c =>
        [c.name, c.username, c.phone, c.team].some(v => v?.toLowerCase().includes(q))
      );
      return visible;
    }
    return visible;
  }, [contacts, realContacts, teamFilter, searchQuery]);

  // Update contact (inline cell edit)
  const handleUpdate = async (rowIndex: number, key: string, value: unknown) => {
    const contact = displayContacts[rowIndex];
    if (!contact) return;

    // Normal update for existing contacts
    const payload: Record<string, unknown> = { id: contact.id };
    if (key === "username" || key === "phone") {
      payload[key] = String(value ?? "").trim() || null;
    } else {
      payload[key] = value;
    }

    const res = await fetch("/api/admin/telegram/contacts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const data = await res.json();
      setContacts((prev) =>
        prev.map(c => (c.id === contact.id ? { ...c, ...data.contact } : c))
      );
    }
  };

  // Add contact (used by paste flows)
  const handleAdd = async (data: Partial<TelegramContact>) => {
    try {
      const res = await fetch("/api/admin/telegram/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data),
      });

      if (res.ok || res.status === 201) {
        const result = await res.json();
        setContacts((prev) => [result.contact, ...prev]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Delete contact
  const handleDelete = async (rowIndex: number) => {
    const contact = displayContacts[rowIndex];
    if (!contact) return;

    if (!confirm(`Delete contact "${contact.name}"?`)) return;

    const res = await fetch(`/api/admin/telegram/contacts?id=${contact.id}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (res.ok) {
      setContacts((prev) => prev.filter(c => c.id !== contact.id));
    }
  };

  // ===== Edit / Create modal =====

  const openEdit = (rowIndex: number) => {
    const contact = displayContacts[rowIndex];
    if (!contact) return;
    setEditTarget(contact);
    setEditForm({
      name: contact.name || "",
      username: contact.username || "",
      phone: contact.phone || "",
      team: contact.team,
    });
    setModalError(null);
  };

  const openCreate = () => {
    setEditTarget(null);
    setEditForm({ ...EMPTY_FORM, team: teamFilter === "all" ? "KING88" : teamFilter });
    setModalError(null);
    setIsCreateOpen(true);
  };

  const closeModal = () => {
    if (isSavingEdit) return;
    setEditTarget(null);
    setIsCreateOpen(false);
    setEditForm(EMPTY_FORM);
    setModalError(null);
  };

  const handleSaveEdit = async () => {
    const payload = {
      name: editForm.name.trim(),
      username: editForm.username.trim() || null,
      phone: editForm.phone.trim() || null,
      team: editForm.team,
    };
    if (!payload.name) {
      setModalError("Name is required");
      return;
    }

    setIsSavingEdit(true);
    setModalError(null);
    try {
      const isCreate = !editTarget;
      const res = await fetch("/api/admin/telegram/contacts", {
        method: isCreate ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(isCreate ? payload : { id: editTarget!.id, ...payload }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok || res.status === 201) {
        const saved: TelegramContact = data.contact;
        const targetId = editTarget?.id;
        setContacts((prev) => {
          let rows = prev;
          if (targetId) {
            rows = prev.map(c => (c.id === targetId ? { ...c, ...saved } : c));
          } else {
            rows = [saved, ...prev];
          }
          return rows;
        });
        setEditTarget(null);
        setIsCreateOpen(false);
        setEditForm(EMPTY_FORM);
      } else {
        setModalError(data.error || "Failed to save contact");
      }
    } catch {
      setModalError("Network error — please try again");
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Close modal on Escape
  const isModalOpen = editTarget !== null || isCreateOpen;
  useEffect(() => {
    if (!isModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isModalOpen]);

  // Spreadsheet columns
  const columns: Column<TelegramContact>[] = [
    {
      key: "name",
      label: "Name",
      width: 190,
      editable: true,
      render: (value) => {
        const name = String(value ?? "");
        return (
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white flex-shrink-0"
              style={{
                background: name
                  ? "linear-gradient(135deg, #6D41D7, #8B5CF6)"
                  : "#E2E8F0",
              }}
            >
              {name ? name.charAt(0).toUpperCase() : ""}
            </div>
            {name ? (
              <span className="text-[13px] font-medium text-[#495057] truncate">{name}</span>
            ) : (
              <span className="text-[13px] text-[#A0A0B2] italic">—</span>
            )}
          </div>
        );
      },
    },
    {
      key: "username",
      label: "Username",
      width: 150,
      editable: true,
      render: (value) => {
        const u = String(value ?? "");
        if (!u) return <span className="text-[13px] text-[#A0A0B2] italic">—</span>;
        return (
          <a
            href={`https://t.me/${u}`}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] text-[#6D41D7] hover:underline font-mono truncate"
          >
            @{u}
          </a>
        );
      },
    },
    {
      key: "phone",
      label: "Phone",
      width: 150,
      editable: true,
      render: (value) => {
        const p = String(value ?? "");
        if (!p) return <span className="text-[13px] text-[#A0A0B2] italic">—</span>;
        return <span className="text-[13px] text-[#495057] font-mono">{p}</span>;
      },
    },
    {
      key: "team",
      label: "Team",
      width: 130,
      editable: true,
      render: (value) => {
        const meta = TEAM_META[value as Team];
        if (!meta) return <span className="text-[13px] text-[#A0A0B2]">{String(value ?? "")}</span>;
        return (
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
            style={{ background: meta.soft, color: meta.text }}
          >
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: meta.color }} />
            {value as string}
          </span>
        );
      },
      renderEdit: (value, onChange) => (
        <select
          value={value as string}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {}}
          className="w-full bg-white border border-[#6D41D7] rounded px-1 py-0 text-[13px] text-[#495057] outline-none cursor-pointer"
          autoFocus
        >
          {TEAM_KEYS.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
      ),
    },
    {
      key: "createdAt",
      label: "Created",
      width: 110,
      render: (value) => (
        <span className="text-[12px] text-[#6B7280]">
          {value ? new Date(value as string).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "-"}
        </span>
      ),
    },
  ];

  const teamCounts: Record<Team, number> = {
    KING88: realContacts.filter(c => c.team === "KING88").length,
    SKY24: realContacts.filter(c => c.team === "SKY24").length,
    B88: realContacts.filter(c => c.team === "B88").length,
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(109,65,215,0.28)]">
            <UserCheck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[22px] font-bold text-[#212529]">Telegram Contacts</h1>
            <p className="text-[14px] text-[#6B7280] mt-0.5">
              Manage your Telegram contacts by team
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchData()}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-[#E2E8F0] rounded-lg text-[13px] font-medium text-[#495057] hover:bg-[#F8F9FA] transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#6D41D7] to-[#8B5CF6] text-white rounded-lg text-[13px] font-medium hover:opacity-90 transition-all shadow-[0_4px_12px_rgba(109,65,215,0.25)]"
          >
            <Users className="w-4 h-4" />
            Add Contact
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total */}
        <button
          onClick={() => setTeamFilter("all")}
          className={`text-left p-4 bg-white rounded-xl border shadow-sm transition-all hover:shadow-md ${
            teamFilter === "all" ? "border-[#6D41D7] ring-2 ring-[#6D41D7]/15" : "border-[#E2E8F0]"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center">
              <Users className="text-white" style={{ width: "18px", height: "18px" }} />
            </div>
            <span className="text-[22px] font-bold text-[#212529]">{realContacts.length}</span>
          </div>
          <p className="mt-2 text-[12px] font-medium text-[#6B7280]">Total Contacts</p>
        </button>

        {TEAM_KEYS.map((team) => {
          const meta = TEAM_META[team];
          return (
            <button
              key={team}
              onClick={() => setTeamFilter(team)}
              className={`text-left p-4 bg-white rounded-xl border shadow-sm transition-all hover:shadow-md ${
                teamFilter === team ? "border-[#6D41D7] ring-2 ring-[#6D41D7]/15" : "border-[#E2E8F0]"
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center"
                  style={{ background: meta.soft }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ background: meta.color }}
                  />
                </div>
                <span className="text-[22px] font-bold text-[#212529]">{teamCounts[team]}</span>
              </div>
              <p className="mt-2 text-[12px] font-medium text-[#6B7280]">{team}</p>
            </button>
          );
        })}
      </div>

      {/* Contacts Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm">
        {/* Card header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="text-[14px] font-semibold text-[#495057]">Contacts Directory</h2>
              <p className="text-[12px] text-[#6B7280]">
                Click any cell to edit, or hover a row for edit &amp; delete actions
              </p>
            </div>
          </div>

          {/* Team tabs */}
          <div className="flex items-center bg-[#F4F5F7] rounded-lg p-1">
            {TEAM_TABS.map((tab) => {
              const count = tab.key === "all" ? realContacts.length : teamCounts[tab.key];
              const active = teamFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setTeamFilter(tab.key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                    active
                      ? "bg-white text-[#6D41D7] shadow-sm"
                      : "text-[#6B7280] hover:text-[#495057]"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-semibold ${
                      active ? "bg-[#F0EAFE] text-[#6D41D7]" : "bg-[#E9EAF0] text-[#8A8FA3]"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Table body */}
        <div className="p-4">
          <Spreadsheet
            data={displayContacts}
            columns={columns}
            onUpdate={handleUpdate}
            onAdd={handleAdd}
            onDelete={handleDelete}
            onEditRow={openEdit}
            onAddEmpty={openCreate}
            search={searchQuery}
            onSearch={setSearchQuery}
            searchPlaceholder="Search name, username, phone..."
            isLoading={isLoading}
            emptyMessage="No contacts found. Click 'Add Contact' to add a new contact!"
          />
        </div>
      </div>

      {/* Edit / Create Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-[#0B0C14]/50 backdrop-blur-[2px]"
            onClick={closeModal}
          />
          <div className="relative bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl w-full max-w-md overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center">
                  <UserCheck className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-[#212529]">
                    {editTarget ? "Edit Contact" : "New Contact"}
                  </h2>
                  <p className="text-[12px] text-[#6B7280]">
                    {editTarget ? "Update the contact details" : "Create a new Telegram contact"}
                  </p>
                </div>
              </div>
              <button
                onClick={closeModal}
                disabled={isSavingEdit}
                className="p-1.5 rounded-lg text-[#8A90A3] hover:bg-[#F4F5F7] hover:text-[#495057] transition-colors"
              >
                <X style={{ width: 18, height: 18 }} />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              {modalError && (
                <div className="p-3 rounded-lg bg-[#FEE2E2] border border-[#FECACA] text-[13px] text-[#991B1B]">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block text-[12.5px] font-medium text-[#495057] mb-1.5">
                  Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  autoFocus
                  value={editForm.name}
                  onChange={(e) => { setEditForm(f => ({ ...f, name: e.target.value })); setModalError(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleSaveEdit(); } }}
                  placeholder="Contact name"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E2E8F0] text-[13.5px] text-[#212529] outline-none focus:border-[#6D41D7] focus:ring-2 focus:ring-[#6D41D7]/15 transition-all"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#495057] mb-1.5">Username</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[13.5px] text-[#8A90A3] font-mono">@</span>
                  <input
                    value={editForm.username}
                    onChange={(e) => setEditForm(f => ({ ...f, username: e.target.value }))}
                    placeholder="telegram_username"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#E2E8F0] text-[13.5px] text-[#212529] outline-none focus:border-[#6D41D7] focus:ring-2 focus:ring-[#6D41D7]/15 transition-all font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#495057] mb-1.5">Phone</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="+855 ..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E2E8F0] text-[13.5px] text-[#212529] outline-none focus:border-[#6D41D7] focus:ring-2 focus:ring-[#6D41D7]/15 transition-all font-mono"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#495057] mb-1.5">Team</label>
                <div className="flex gap-2">
                  {TEAM_KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setEditForm(f => ({ ...f, team: k }))}
                      className={`flex-1 px-3 py-2 rounded-lg border text-[12.5px] font-semibold transition-all ${
                        editForm.team === k
                          ? "text-white border-transparent shadow-sm"
                          : "bg-white border-[#E2E8F0] text-[#6B7280] hover:border-[#C4B5FD]"
                      }`}
                      style={editForm.team === k ? { background: TEAM_META[k].gradient } : undefined}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-[#F8F9FA] border-t border-[#E2E8F0] flex items-center justify-end gap-2">
              <button
                onClick={closeModal}
                disabled={isSavingEdit}
                className="px-4 py-2 rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                disabled={isSavingEdit || !editForm.name.trim()}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-gradient-to-r from-[#6D41D7] to-[#8B5CF6] text-white text-[13px] font-medium hover:opacity-90 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_4px_12px_rgba(109,65,215,0.25)]"
              >
                {isSavingEdit && (
                  <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                )}
                {isSavingEdit
                  ? "Saving..."
                  : editTarget
                    ? "Save Changes"
                    : "Create Contact"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
