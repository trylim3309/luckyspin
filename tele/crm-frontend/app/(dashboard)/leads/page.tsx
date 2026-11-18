"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Cookies from "js-cookie";
import {
  Users,
  Search,
  Download,
  Loader2,
  MoreVertical,
  Tag as TagIcon,
  MessageSquare,
  UserPlus,
  Phone,
  Calendar,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  UserX,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  leadsApi,
  groupsApi,
  telegramApi,
  Lead,
  LeadStatus,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

/* ------------------------------------------------------------------ */
/* Status visuals — tinted pill with a colored dot (no heavy badges)  */
/* ------------------------------------------------------------------ */

type Pill = { label: string; dot: string; bg: string; text: string };

const STATUS_OPTIONS: { value: LeadStatus; label: string; pill: Pill }[] = [
  { value: "new", label: "New", pill: { label: "New", dot: "bg-blue-500", bg: "bg-blue-50", text: "text-blue-700" } },
  { value: "contacted", label: "Contacted", pill: { label: "Contacted", dot: "bg-orange-500", bg: "bg-orange-50", text: "text-orange-700" } },
  { value: "interested", label: "Interested", pill: { label: "Interested", dot: "bg-amber-400", bg: "bg-amber-50", text: "text-amber-700" } },
  { value: "follow_up", label: "Follow Up", pill: { label: "Follow Up", dot: "bg-violet-500", bg: "bg-violet-50", text: "text-violet-700" } },
  { value: "customer", label: "Customer", pill: { label: "Customer", dot: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-700" } },
  { value: "not_interested", label: "Not Interested", pill: { label: "Not Interested", dot: "bg-gray-400", bg: "bg-gray-100", text: "text-gray-600" } },
  { value: "blocked", label: "Blocked", pill: { label: "Blocked", dot: "bg-red-500", bg: "bg-red-50", text: "text-red-700" } },
  { value: "archived", label: "Archived", pill: { label: "Archived", dot: "bg-gray-300", bg: "bg-gray-50", text: "text-gray-400" } },
];

const statusByValue = Object.fromEntries(STATUS_OPTIONS.map((s) => [s.value, s.pill]));

const TELEGRAM_PILLS: Record<string, Pill> = {
  added: { label: "Active", dot: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-700" },
  already_contact: { label: "Already Contact", dot: "bg-teal-500", bg: "bg-teal-50", text: "text-teal-700" },
  not_added: { label: "Not Added", dot: "bg-gray-300", bg: "bg-gray-50", text: "text-gray-500" },
  privacy_restricted: { label: "Restricted", dot: "bg-amber-500", bg: "bg-amber-50", text: "text-amber-700" },
  invalid_user: { label: "Deleted", dot: "bg-red-500", bg: "bg-red-50", text: "text-red-700" },
  error: { label: "Error", dot: "bg-red-500", bg: "bg-red-50", text: "text-red-700" },
};

function StatusPill({ pill }: { pill: Pill }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${pill.bg} ${pill.text}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${pill.dot}`} />
      {pill.label}
    </span>
  );
}

/* ------------------------------------------------------------------ */

const PAGE_SIZE = 100;
const cellCls = "py-3.5";

// Telegram presence buckets captured at import time
const LAST_ACTIVE_META: Record<string, { label: string; dot: string; text: string; bg: string }> = {
  online: { label: "Online now", dot: "bg-green-500", text: "text-green-700", bg: "bg-green-50" },
  recently: { label: "Recently", dot: "bg-blue-500", text: "text-blue-700", bg: "bg-blue-50" },
  last_week: { label: "Last week", dot: "bg-sky-400", text: "text-sky-700", bg: "bg-sky-50" },
  last_month: { label: "Last month", dot: "bg-slate-400", text: "text-slate-700", bg: "bg-slate-50" },
  long_ago: { label: "Long ago", dot: "bg-gray-300", text: "text-gray-500", bg: "bg-gray-50" },
  hidden: { label: "Hidden", dot: "bg-gray-300", text: "text-gray-500", bg: "bg-gray-50" },
};

export default function LeadsPage() {
  const { toast } = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [hasUsernameFilter, setHasUsernameFilter] = useState<string>("all");
  const [hasPhoneFilter, setHasPhoneFilter] = useState<string>("all");
  const [telegramFilter, setTelegramFilter] = useState<string>("all");
  const [lastActiveFilter, setLastActiveFilter] = useState<string>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [sourceGroupFilter, setSourceGroupFilter] = useState<string>("all");
  const [sourceGroups, setSourceGroups] = useState<{ id: string; name: string }[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLeads, setTotalLeads] = useState(0);
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);
  const [bulkAdding, setBulkAdding] = useState(false);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");

  // Add contacts dialog state
  const [showAddContactsDialog, setShowAddContactsDialog] = useState(false);
  const [addContactsResult, setAddContactsResult] = useState<{
    added: number;
    already_contact: number;
    failed: number;
    errors: string[];
  } | null>(null);

  const router = useRouter();

  useEffect(() => {
    fetchLeads();
    fetchAccounts();
    fetchSourceGroups();
  }, [page, statusFilter, hasUsernameFilter, hasPhoneFilter, telegramFilter, sourceGroupFilter, lastActiveFilter, accountFilter]);

  const fetchSourceGroups = async () => {
    try {
      const response = await groupsApi.list(1, 200, "source");
      // Only groups that actually have imported members belong in this
      // filter — a group with zero imports can never yield a lead. Rows
      // are per-account, so keep the max imported_count per Telegram id.
      const byTgId = new Map<number, { id: string; name: string; imported_count: number }>();
      for (const g of response.data.items || []) {
        const existing = byTgId.get(g.telegram_group_id);
        if (!existing || (g.imported_count || 0) > existing.imported_count) {
          byTgId.set(g.telegram_group_id, {
            id: g.id,
            name: g.name,
            imported_count: g.imported_count || 0,
          });
        }
      }
      setSourceGroups(
        Array.from(byTgId.values())
          .filter((g) => g.imported_count > 0)
          .map(({ id, name }) => ({ id, name }))
      );
    } catch (error) {
      console.error("Failed to fetch source groups:", error);
    }
  };

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      const activeAccounts = (response.data.items || []).filter(
        (acc: any) => acc.status === "active"
      );
      setAccounts(activeAccounts);
      if (activeAccounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(activeAccounts[0].id);
      }
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    }
  };

  const fetchLeads = async () => {
    setLoading(true);
    try {
      const params: any = { page, page_size: PAGE_SIZE };
      if (searchTerm) params.search = searchTerm;
      if (statusFilter !== "all") params.status = statusFilter;
      if (hasUsernameFilter !== "all") params.has_username = hasUsernameFilter === "yes";
      if (hasPhoneFilter !== "all") params.has_phone = hasPhoneFilter === "yes";
      if (telegramFilter !== "all") params.telegram_filter = telegramFilter;
      if (sourceGroupFilter !== "all") params.source_group_id = sourceGroupFilter;
      if (lastActiveFilter !== "all") params.last_active = lastActiveFilter;
      if (accountFilter !== "all") params.account_id = accountFilter;

      const response = await leadsApi.list(params);
      setLeads(response.data.items || []);
      setTotalPages(response.data.pages);
      setTotalLeads(response.data.total);
    } catch (error) {
      console.error("Failed to fetch leads:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = () => {
    setPage(1);
    fetchLeads();
  };

  const handleStatusChange = async (leadId: string, newStatus: LeadStatus) => {
    try {
      await leadsApi.updateStatus(leadId, newStatus);
      fetchLeads();
    } catch (error) {
      console.error("Failed to update status:", error);
    }
  };

  const handleBulkAddContacts = async () => {
    if (selectedLeads.length === 0) {
      toast({ title: "No selection", description: "Please select at least one lead", variant: "destructive" });
      return;
    }
    setShowAddContactsDialog(true);
    setAddContactsResult(null);
  };

  const confirmBulkAddContacts = async () => {
    if (selectedLeads.length === 0) return;

    const selectedAccount = accounts.find(a => a.id === selectedAccountId);
    const accountName = selectedAccount?.name || "Unknown";

    setBulkAdding(true);
    try {
      const response = await leadsApi.bulkAddContacts(selectedLeads, selectedAccountId);
      setAddContactsResult({
        added: response.data.added || 0,
        already_contact: response.data.already_contact || 0,
        failed: response.data.failed || 0,
        errors: response.data.errors || []
      });
      if (response.data.failed > 0) {
        toast({
          title: "Partially completed",
          description: `Added: ${response.data.added}, Already Contact: ${response.data.already_contact}, Failed: ${response.data.failed}`,
          variant: "destructive"
        });
      } else {
        toast({
          title: "Success",
          description: `Added ${response.data.added} contacts successfully`
        });
      }
      setSelectedLeads([]);
      fetchLeads();
    } catch (error: any) {
      const detail = error.response?.data?.detail || error.response?.data?.message || error.message || "Unknown error";
      toast({ title: "Error", description: detail, variant: "destructive" });
    } finally {
      setBulkAdding(false);
    }
  };

  const handleCleanupInvalid = async () => {
    const confirmed = confirm("This will delete all leads with 'Restricted', 'Deleted', or 'Error' status. These leads cannot be added as contacts anyway. Continue?");
    if (!confirmed) return;

    try {
      const response = await leadsApi.cleanupInvalidLeads("delete");
      toast({ title: "Cleanup complete", description: `Cleaned up ${response.data.cleaned_count} invalid leads` });
      fetchLeads();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Cleanup failed", variant: "destructive" });
    }
  };

  const handleExport = async () => {
    try {
      const params: any = {};
      if (searchTerm) params.search = searchTerm;
      if (statusFilter !== "all") params.status = statusFilter;
      if (hasUsernameFilter !== "all") params.has_username = hasUsernameFilter === "yes";
      if (hasPhoneFilter !== "all") params.has_phone = hasPhoneFilter === "yes";
      if (telegramFilter !== "all") params.telegram_filter = telegramFilter;
      if (sourceGroupFilter !== "all") params.source_group_id = sourceGroupFilter;
      if (lastActiveFilter !== "all") params.last_active = lastActiveFilter;
      if (accountFilter !== "all") params.account_id = accountFilter;

      const response = await leadsApi.exportLeads(params);
      // data: ArrayBuffer with UTF-8 BOM + CRLF from the API — declare charset
      // so Excel never guesses wrong about Khmer text
      const blob = new Blob([response.data], { type: "text/csv;charset=utf-8;" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.setAttribute("download", `leads_export_${timestamp}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error: any) {
      toast({ title: "Export failed", description: error.response?.data?.detail || error.message, variant: "destructive" });
    }
  };

  const toggleLeadSelection = (leadId: string) => {
    setSelectedLeads((prev) =>
      prev.includes(leadId)
        ? prev.filter((id) => id !== leadId)
        : [...prev, leadId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedLeads.length === leads.length) {
      setSelectedLeads([]);
    } else {
      setSelectedLeads(leads.map((l) => l.id));
    }
  };

  const getInitials = (lead: Lead) => {
    const first = lead.first_name?.charAt(0) || "";
    const last = lead.last_name?.charAt(0) || "";
    return (first + last).toUpperCase() || lead.username?.charAt(0).toUpperCase() || "?";
  };

  // Lead photo path convention from the backend import job:
  // uploads/leads/u_<telegram_user_id>.jpg served via /api/files/**.
  // A 404 (no photo) makes Radix Avatar fall back to initials.
  const leadPhotoUrl = (telegramUserId: number) => {
    const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    return `${base}/api/files/leads/u_${telegramUserId}.jpg`;
  };

  const formatDate = (date: string | null) => {
    if (!date) return "—";
    return new Date(date).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "2-digit",
    });
  };

  /* Pagination pages with ellipsis: 1 … 4 5 6 … 20 */
  const pageButtons = useMemo(() => {
    const total = totalPages;
    const cur = page;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages = new Set<number>([1, total, cur - 1, cur, cur + 1]);
    if (cur <= 3) [2, 3, 4].forEach((p) => pages.add(p));
    if (cur >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));
    const sorted = Array.from(pages)
      .filter((p) => p >= 1 && p <= total)
      .sort((a, b) => a - b);
    const out: (number | "…")[] = [];
    sorted.forEach((p, i) => {
      if (i > 0 && p - sorted[i - 1] > 1) out.push("…");
      out.push(p);
    });
    return out;
  }, [page, totalPages]);

  const rangeStart = (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalLeads);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Leads</h1>
          <p className="text-sm text-text-secondary">
            {totalLeads.toLocaleString()} total leads
            {selectedLeads.length > 0 && (
              <span className="ml-2 font-medium text-primary">
                · {selectedLeads.length} selected
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedLeads.length > 0 && accounts.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-50 px-3 py-1.5">
              <span className="text-xs text-text-secondary">Add contacts via:</span>
              <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                <SelectTrigger className="h-8 w-[170px] border-0 bg-transparent px-2 shadow-none focus:ring-0">
                  <SelectValue placeholder="Select Account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((acc: any) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      <div className="flex flex-col">
                        <span className="font-medium">{acc.name}</span>
                        <span className="text-xs text-text-secondary">
                          {acc.username ? `@${acc.username}` : acc.phone_masked}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {selectedLeads.length > 0 && (
            <Button
              onClick={handleBulkAddContacts}
              disabled={bulkAdding || selectedLeads.length === 0}
            >
              {bulkAdding ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4 mr-2" />
                  Add to Contacts ({selectedLeads.length})
                </>
              )}
            </Button>
          )}
          <Button variant="outline" onClick={handleExport}>
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
          <Button variant="outline" onClick={handleCleanupInvalid}>
            <UserX className="h-4 w-4 mr-2" />
            Cleanup Invalid
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-[2] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
              <Input
                placeholder="Search by name, username, phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="pl-10"
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={hasUsernameFilter} onValueChange={(v) => { setHasUsernameFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Has Username" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="yes">Has Username</SelectItem>
                <SelectItem value="no">No Username</SelectItem>
              </SelectContent>
            </Select>
            <Select value={hasPhoneFilter} onValueChange={(v) => { setHasPhoneFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Has Phone" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="yes">Has Phone</SelectItem>
                <SelectItem value="no">No Phone</SelectItem>
              </SelectContent>
            </Select>
            <Select value={telegramFilter} onValueChange={(v) => { setTelegramFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Contact Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Contacts</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="not_added">Not Added</SelectItem>
                <SelectItem value="restricted">Restricted</SelectItem>
                <SelectItem value="invalid">Deleted</SelectItem>
                <SelectItem value="error">Error</SelectItem>
              </SelectContent>
            </Select>
            <Select value={accountFilter} onValueChange={(v) => { setAccountFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Telegram Account" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Accounts</SelectItem>
                {accounts.map((acc: any) => (
                  <SelectItem key={acc.id} value={acc.id}>{acc.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sourceGroupFilter} onValueChange={(v) => { setSourceGroupFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Source Group" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Source Groups</SelectItem>
                {sourceGroups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={lastActiveFilter} onValueChange={(v) => { setLastActiveFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[170px]">
                <SelectValue placeholder="Last Active" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any Activity</SelectItem>
                <SelectItem value="active">Active users</SelectItem>
                <SelectItem value="online">Online now</SelectItem>
                <SelectItem value="recently">Recently</SelectItem>
                <SelectItem value="last_week">Last week</SelectItem>
                <SelectItem value="last_month">Last month</SelectItem>
                <SelectItem value="long_ago">Long ago</SelectItem>
                <SelectItem value="hidden">Hidden</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={handleSearch}>Search</Button>
          </div>
        </CardContent>
      </Card>

      {/* Leads Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : leads.length === 0 ? (
            <div className="flex flex-col items-center py-20">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-100">
                <Users className="h-7 w-7 text-text-secondary" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-text-primary">No leads found</h3>
              <p className="mt-1 max-w-xs text-center text-sm text-text-secondary">
                Import members from source groups to start building your lead list.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-50/80 text-left">
                    <th className="h-10 w-10 pl-4 pr-0 align-middle">
                      <input
                        type="checkbox"
                        checked={leads.length > 0 && selectedLeads.length === leads.length}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 cursor-pointer rounded accent-primary"
                      />
                    </th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Lead</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Username</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Phone</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Contact</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Source</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Status</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Score</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Last Active</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Last Contact</th>
                    <th className="h-10 w-12 pr-4" />
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const selected = selectedLeads.includes(lead.id);
                    const username = lead.username?.replace(/^@/, "");
                    return (
                      <TableRow
                        key={lead.id}
                        className={selected ? "bg-primary/[0.04]" : ""}
                      >
                        <TableCell className={`${cellCls} pl-4 pr-0`}>
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleLeadSelection(lead.id)}
                            className="h-4 w-4 cursor-pointer rounded accent-primary"
                          />
                        </TableCell>
                        {/* Lead: avatar + name + username inline */}
                        <TableCell className={cellCls}>
                          <div className="flex items-center gap-3">
                            <Avatar className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-border/60">
                              <AvatarImage
                                src={leadPhotoUrl(lead.telegram_user_id)}
                                alt={`${lead.first_name || "Lead"} avatar`}
                              />
                              <AvatarFallback className="rounded-lg bg-primary/10 text-primary text-xs font-semibold">
                                {getInitials(lead)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p
                                className="cursor-pointer truncate font-medium text-text-primary hover:text-primary hover:underline"
                                title={String(lead.telegram_user_id)}
                                onClick={() => router.push(`/leads/${lead.id}`)}
                              >
                                {lead.first_name || "Unknown"} {lead.last_name || ""}
                              </p>
                              <p className="truncate text-xs text-text-secondary">
                                ID {lead.telegram_user_id}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className={cellCls}>
                          {username ? (
                            <a
                              href={`https://t.me/${username}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block max-w-[140px] truncate align-middle text-primary hover:underline"
                            >
                              @{username}
                            </a>
                          ) : (
                            <span className="text-text-secondary/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className={cellCls}>
                          {lead.phone ? (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                              <Phone className="h-3.5 w-3.5 text-text-secondary" />
                              {lead.phone}
                            </span>
                          ) : (
                            <span className="text-text-secondary/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className={cellCls}>
                          {lead.telegram_contact_status ? (
                            <StatusPill pill={TELEGRAM_PILLS[lead.telegram_contact_status] || { label: lead.telegram_contact_status, dot: "bg-gray-300", bg: "bg-gray-50", text: "text-gray-500" }} />
                          ) : (
                            <span className="text-text-secondary/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className={cellCls}>
                          {lead.source_groups?.length ? (
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="max-w-[160px] truncate text-xs font-normal text-text-secondary"
                                title={lead.source_groups.join(", ")}
                              >
                                {lead.source_groups[0]}
                              </Badge>
                              {lead.source_groups.length > 1 && (
                                <span className="text-xs text-text-secondary">
                                  +{lead.source_groups.length - 1}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-text-secondary/60">—</span>
                          )}
                        </TableCell>
                        <TableCell className={cellCls}>
                          <StatusPill pill={statusByValue[lead.status || "new"] || statusByValue["new"]} />
                        </TableCell>
                        <TableCell className={cellCls}>
                          {(() => {
                            const score = lead.lead_score || 0;
                            if (score >= 70)
                              return (
                                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Hot · {score}
                                </span>
                              );
                            if (score >= 40)
                              return (
                                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Warm · {score}
                                </span>
                              );
                            if (score > 0)
                              return (
                                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                                  <span className="h-1.5 w-1.5 rounded-full bg-gray-300" /> {score}
                                </span>
                              );
                            return <span className="text-text-secondary/60">—</span>;
                          })()}
                        </TableCell>
                        <TableCell className={cellCls}>
                          {(() => {
                            const k = lead.last_active || "";
                            const meta = LAST_ACTIVE_META[k];
                            if (!meta) return <span className="text-text-secondary/60">—</span>;
                            return (
                              <span
                                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${meta.bg} ${meta.text}`}
                                title="Telegram presence when this lead was imported"
                              >
                                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
                                {meta.label}
                              </span>
                            );
                          })()}
                        </TableCell>
                        <TableCell className={cellCls}>
                          <span className={`whitespace-nowrap text-xs ${lead.last_contacted_at ? "text-text-primary" : "text-text-secondary/60"}`}>
                            {lead.last_contacted_at ? formatDate(lead.last_contacted_at) : "Never"}
                          </span>
                        </TableCell>
                        <TableCell className={`${cellCls} pr-4`}>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full text-text-secondary hover:bg-surface-200 hover:text-text-primary"
                              title="Open Telegram"
                              onClick={() =>
                                username
                                  ? window.open(`https://t.me/${username}`, "_blank")
                                  : router.push(`/leads/${lead.id}`)
                              }
                            >
                              <ArrowUpRight className="h-4 w-4" />
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 rounded-full text-text-secondary hover:bg-surface-200 hover:text-text-primary"
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => router.push(`/leads/${lead.id}`)}>
                                  <MessageSquare className="h-4 w-4 mr-2" />
                                  View Profile
                                </DropdownMenuItem>
                                {username && (
                                  <DropdownMenuItem onClick={() => window.open(`https://t.me/${username}`, "_blank")}>
                                    <ArrowUpRight className="h-4 w-4 mr-2" />
                                    Open Telegram
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => router.push(`/leads/${lead.id}?tab=notes`)}>
                                  <TagIcon className="h-4 w-4 mr-2" />
                                  Add Note
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => router.push(`/leads/${lead.id}?tab=activity`)}>
                                  <Calendar className="h-4 w-4 mr-2" />
                                  View Activity
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-secondary">
            Showing <span className="font-medium text-text-primary">{rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()}</span> of{" "}
            <span className="font-medium text-text-primary">{totalLeads.toLocaleString()}</span>
          </p>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {pageButtons.map((p, i) =>
              p === "…" ? (
                <span key={`e-${i}`} className="px-1 text-sm text-text-secondary">…</span>
              ) : (
                <Button
                  key={p}
                  variant={p === page ? "default" : "outline"}
                  className="h-8 min-w-8 px-2 text-sm"
                  onClick={() => setPage(p)}
                >
                  {p}
                </Button>
              )
            )}
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Add Contacts Confirmation Dialog */}
      <Dialog open={showAddContactsDialog} onOpenChange={(open) => {
        setShowAddContactsDialog(open);
        if (!open) {
          setAddContactsResult(null);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add to Contacts</DialogTitle>
            <DialogDescription>
              Add selected leads as Telegram contacts
            </DialogDescription>
          </DialogHeader>

          {!addContactsResult ? (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Selected leads:</span>
                  <span className="font-bold text-lg">{selectedLeads.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Using account:</span>
                  <span className="font-medium">
                    {accounts.find(a => a.id === selectedAccountId)?.name || "Unknown"}
                  </span>
                </div>
              </div>

              <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
                <p className="text-sm text-yellow-700 dark:text-yellow-400">
                  <strong>Note:</strong> The account will send a contact request to each lead.
                  Leads with privacy restrictions may not be addable.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Added:</span>
                  <span className="font-bold text-green-600">{addContactsResult.added}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Already Contacts:</span>
                  <span className="font-bold text-blue-600">{addContactsResult.already_contact}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Failed:</span>
                  <span className="font-bold text-red-600">{addContactsResult.failed}</span>
                </div>
              </div>
              {addContactsResult.errors.length > 0 && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 max-h-32 overflow-y-auto">
                  <p className="text-xs text-red-600 dark:text-red-400 font-medium mb-2">Errors:</p>
                  <ul className="text-xs text-red-600 dark:text-red-400 space-y-1">
                    {addContactsResult.errors.slice(0, 5).map((err, i) => (
                      <li key={i}>• {err}</li>
                    ))}
                    {addContactsResult.errors.length > 5 && (
                      <li>...and {addContactsResult.errors.length - 5} more</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {!addContactsResult ? (
              <>
                <Button variant="outline" onClick={() => setShowAddContactsDialog(false)}>
                  Cancel
                </Button>
                <Button onClick={confirmBulkAddContacts} disabled={bulkAdding}>
                  {bulkAdding ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Adding...
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4 mr-2" />
                      Add {selectedLeads.length} Contacts
                    </>
                  )}
                </Button>
              </>
            ) : (
              <Button onClick={() => {
                setShowAddContactsDialog(false);
                setAddContactsResult(null);
              }}>
                Done
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}