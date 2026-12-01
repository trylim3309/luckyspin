"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Spreadsheet, Column } from "@/features/admin/Spreadsheet";
import { Plus, Users, TrendingUp, Upload, Calendar, CheckCircle, Download, UserCheck } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageProvider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import * as XLSX from "xlsx";

type CallStatus = "NOT_CONTACTED" | "CALLED" | "CHATTED" | "NO_ANSWER" | "NOT_INTERESTED";
type Action = "" | "CHATTED_SUCCESS" | "CHATTED_FAILED" | "SPAM" | "BLOCKED";
type OldResult = "REGULAR_PLAYER" | "RETURNED_PLAYER" | "NOT_PLAYED_YET";
type CustomerType = "SMALL" | "BIG" | "NEVER_PLAYED";
type Priority = "FREQUENT" | "LAPSED";
type Team = "KING88" | "SKY24" | "B88";
type DateFilter = "today" | "thisWeek" | "thisMonth" | "lastMonth" | "all" | "custom";

interface OldCustomer {
  id: string;
  accountId: string;
  name: string;
  phone: string | null;
  callStatus: CallStatus;
  telegramId: string | null;
  telegramContact?: { id: string; name: string; username: string | null; phone: string | null } | null;
  action: Action;
  lastPlayDate: string | null;
  result: OldResult;
  followUpDate: string | null;
  type: CustomerType;
  priority: Priority;
  remarks: string | null;
  team: Team;
  createdAt: string;
}

interface TelegramContact {
  id: string;
  name: string;
  username: string | null;
  phone: string | null;
  team: Team;
}

const CALL_LABELS: Record<CallStatus, string> = {
  NOT_CONTACTED: "Not Contacted",
  CALLED: "Called",
  CHATTED: "Chatted",
  NO_ANSWER: "No Answer",
  NOT_INTERESTED: "Not Interested",
};

const CALL_COLORS: Record<CallStatus, string> = {
  NOT_CONTACTED: "#6B7280",
  CALLED: "#3B82F6",
  CHATTED: "#10B981",
  NO_ANSWER: "#F59E0B",
  NOT_INTERESTED: "#EF4444",
};

const ACTION_LABELS: Record<string, string> = {
  __none__: "—",
  CHATTED_SUCCESS: "ឆាតរួច",
  CHATTED_FAILED: "អត់ឆាត",
  SPAM: "ស្ពាម",
  BLOCKED: "ប្លុក",
};

const ACTION_COLORS: Record<string, string> = {
  __none__: "#6B7280",
  CHATTED_SUCCESS: "#10B981",
  CHATTED_FAILED: "#EF4444",
  SPAM: "#F59E0B",
  BLOCKED: "#6B7280",
};

const RESULT_LABELS: Record<OldResult, string> = {
  REGULAR_PLAYER: "លេងធម្មតា",
  RETURNED_PLAYER: "លេងវិញ",
  NOT_PLAYED_YET: "អត់ទាន់លេង",
};

const RESULT_COLORS: Record<OldResult, string> = {
  REGULAR_PLAYER: "#3B82F6",
  RETURNED_PLAYER: "#8B5CF6",
  NOT_PLAYED_YET: "#6B7280",
};

// Result Summary period tabs (user 2026-12-01): plays grouped by the period
// their lastPlayDate falls in, counted by stored (transformed) result.
const SUMMARY_TABS: { key: "today" | "yesterday" | "thisWeek" | "thisMonth"; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "thisWeek", label: "This Week" },
  { key: "thisMonth", label: "This Month" },
];

// Today-tab result semantics (user 2026-12-01): the follow-up sheet starts
// each day at អត់ទាន់លេង, and a row only shows its stored result once a play
// is recorded TODAY (lastPlayDate — stamped by every result edit and by the
// bulk upload). Derived from data instead of blind-forced so a just-saved
// pick can never snap back (the bug that got the original forcing removed).
// Dates are compared in Cambodia time (UTC+7): midnight-UTC file dates and
// "now" stamps land on the same Cambodia day they were entered on.
const khDayStr = (d: Date) => new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

function todayDisplayResult(c: OldCustomer): OldCustomer {
  if (c.lastPlayDate && khDayStr(new Date(c.lastPlayDate)) === khDayStr(new Date())) {
    return c;
  }
  return { ...c, result: "NOT_PLAYED_YET" };
}

const TYPE_LABELS: Record<CustomerType, string> = {
  SMALL: "តូច",
  BIG: "ធំ",
  NEVER_PLAYED: "អត់ធ្លាប់លេង",
};

const TYPE_COLORS: Record<CustomerType, string> = {
  SMALL: "#6B7280",
  BIG: "#F59E0B",
  NEVER_PLAYED: "#EF4444",
};

// 2-value system: FREQUENT លេងជាប្រចាំ, LAPSED ខានលេងយូ. Priority is
// recomputed server-side when Result/Last Play are edited; direct priority
// edits stay manual. OCCASIONAL was retired (see prisma/schema.prisma).
const PRIORITY_LABELS: Record<Priority, string> = {
  FREQUENT: "លេងជាប្រចាំ",
  LAPSED: "ខានលេងយូ",
};

const PRIORITY_COLORS: Record<Priority, string> = {
  FREQUENT: "#10B981",
  LAPSED: "#EF4444",
};

const DATE_TABS: { key: DateFilter; label: string }[] = [
  { key: "today", label: "Today" },
];

export default function OldCustomersPage() {
  const { t } = useLanguage();

  // Data — realCustomers holds untransformed data for edits/API calls
  // customers holds transformed display data (today-tab result override), display-only
  const [realCustomers, setRealCustomers] = useState<OldCustomer[]>([]);
  const [customers, setCustomers] = useState<OldCustomer[]>([]);
  const [paginatedDisplayCustomers, setPaginatedDisplayCustomers] = useState<OldCustomer[]>([]);
  const customersRef = useRef<OldCustomer[]>(realCustomers);
  const paginatedDisplayRef = useRef<OldCustomer[]>(paginatedDisplayCustomers);
  // Holds all filtered data for pagination slicing (avoids re-fetching on page change)
  const allFilteredRef = useRef<OldCustomer[]>([]);
  useEffect(() => { customersRef.current = realCustomers; }, [realCustomers]);
  useEffect(() => { paginatedDisplayRef.current = paginatedDisplayCustomers; }, [paginatedDisplayCustomers]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);

  // Filters
  const [dateFilter, setDateFilter] = useState<DateFilter>("today");
  const [lastRefreshed, setLastRefreshed] = useState<string>("");
  const [transformDate, setTransformDate] = useState<string>("");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [callStatusFilter, setCallStatusFilter] = useState<string>("all");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [resultFilter, setResultFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [remarksFilter, setRemarksFilter] = useState<string>("all");
  const [telegramFilter, setTelegramFilter] = useState<string>("all");
  const [isAdmin, setIsAdmin] = useState(false);

  // Current agent
  const [currentAgent, setCurrentAgent] = useState<{ id: string; name: string; fullName?: string | null; team: Team; teams?: Team[]; role?: string } | null>(null);

  // Stats
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [actionCounts, setActionCounts] = useState<Record<Action, number>>({} as Record<Action, number>);
  const [resultCounts, setResultCounts] = useState<Record<OldResult, number>>({} as Record<OldResult, number>);
  const [summaryTab, setSummaryTab] = useState<"today" | "yesterday" | "thisWeek" | "thisMonth">("today");
  const [summaryTotalPlayed, setSummaryTotalPlayed] = useState(0);
  const [typeCounts, setTypeCounts] = useState<Record<CustomerType, number>>({} as Record<CustomerType, number>);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 100;

  // Agents list for filter (admins only)
  const [agents, setAgents] = useState<{ id: string; name: string; fullName?: string | null }[]>([]);

  // Telegram contacts for dropdown
  const [telegramContacts, setTelegramContacts] = useState<TelegramContact[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isAutoAdding, setIsAutoAdding] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importTeam, setImportTeam] = useState<string>("");
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number } | null>(null);
  const [showImportResult, setShowImportResult] = useState(false);
  const [showLastPlayModal, setShowLastPlayModal] = useState(false);
  const [isLastPlayUploading, setIsLastPlayUploading] = useState(false);
  const lastPlayFileInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);

  // Account ID filter state
  const [accountIdFilter, setAccountIdFilter] = useState<string[]>([]);
  const [showAccountIdFilterModal, setShowAccountIdFilterModal] = useState(false);

  // Rows just changed via inline edit: stay in place with their new values
  // until the next full reload, so the user can see and re-change them
  const [justChangedIds, setJustChangedIds] = useState<Set<string>>(new Set());
  const [isAccountIdUploading, setIsAccountIdUploading] = useState(false);
  const accountIdFileInputRef = useRef<HTMLInputElement>(null);

  // Fetch telegram contacts (filtered by team if selected)
  useEffect(() => {
    const url = teamFilter !== "all" ? `/api/admin/telegram/contacts?team=${teamFilter}` : "/api/admin/telegram/contacts";
    fetch(url, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        setTelegramContacts(data.contacts || []);
      })
      .catch(console.error);
  }, [teamFilter]);

  // Fetch current user info and set team filter based on role
  useEffect(() => {
    fetch("/api/admin/me", { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        if (data.admin) {
          const agentTeams = data.admin.teams || ["KING88"];
          const agentTeam = agentTeams[0] as Team;
          setCurrentAgent({ id: data.admin.id, name: data.admin.name, fullName: data.admin.fullName, team: agentTeam, teams: agentTeams, role: data.admin.role });
          const agentRole = data.admin.role;
          // ADMIN, SUPER_ADMIN, MANAGER, TEAM_LEADER can see all teams
          const canViewAllTeams = ["ADMIN", "SUPER_ADMIN", "MANAGER", "TEAM_LEADER"].includes(agentRole);
          setIsAdmin(canViewAllTeams);
          // Regular agents can only see their team's data
          if (!canViewAllTeams) {
            setTeamFilter(agentTeam);
          }
        }
      })
      .catch(console.error);
  }, []);

  // Create empty placeholder row
  const createEmptyRow = useCallback((): OldCustomer => ({
    id: `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    accountId: "",
    name: "",
    phone: null,
    callStatus: "NOT_CONTACTED",
    telegramId: null,
    action: "",
    lastPlayDate: null,
    result: "NOT_PLAYED_YET",
    followUpDate: null,
    type: "SMALL",
    priority: "LAPSED",
    remarks: null,
    team: (currentAgent?.team as Team) || "KING88",
    createdAt: new Date().toISOString(),
  }), [currentAgent]);

  // Result Summary tab counts (Today / Yesterday / This Week / This Month):
  // team-scoped server query, independent of the sheet filters.
  const loadResultSummary = useCallback(async (tab: string) => {
    try {
      const res = await fetch(`/api/admin/old-customers?summary=result&summaryPeriod=${tab}`, { credentials: "include" })
        .then((r) => r.json());
      if (res.summary) {
        setResultCounts(res.summary as Record<OldResult, number>);
        setSummaryTotalPlayed(res.totalPlayed || 0);
      }
    } catch (error) {
      console.error("Result summary load failed:", error);
    }
  }, []);

  // Fetch data
  const fetchData = useCallback(async (opts?: { silent?: boolean; statsOnly?: boolean }) => {
    // Silent refresh (e.g. after an inline edit) updates rows + tallies without
    // flashing the loading state — the table already reflects the change.
    if (!opts?.silent) setIsLoading(true);
    try {
      // Build params for table data (with filters)
      const params = new URLSearchParams();
      params.set("dateFilter", dateFilter);
      if (telegramFilter !== "all") params.set("telegramId", telegramFilter);
      if (search) params.set("search", search);
      if (callStatusFilter !== "all") params.set("callStatus", callStatusFilter);
      if (actionFilter === "__none__" && dateFilter === "today") {
        // For "__none__" filter on today tab, return customers where followUpDate != today
        // These are the ones that show as action="" in the table
        params.set("followUpNotToday", "true");
      } else if (actionFilter === "__none__") {
        // For "__none__" on other tabs, filter by empty action
        params.set("action", "");
      } else if (actionFilter && actionFilter !== "all") {
        params.set("action", actionFilter);
      }
      if (resultFilter !== "all") params.set("result", resultFilter);
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (priorityFilter !== "all") params.set("priority", priorityFilter);
      if (remarksFilter !== "all") params.set("remarks", remarksFilter);
      if (isAdmin && teamFilter !== "all") params.set("team", teamFilter);
      // Server-side pagination + server-side stats: requesting 10k rows to
      // compute tallies in the browser transferred ~2 MB per load. The API now
      // returns one page (pageSize) plus the aggregated counts.
      if (opts?.statsOnly) {
        params.set("statsOnly", "1");
      } else {
        params.set("limit", String(pageSize));
      }
      params.set("page", String(currentPageRef.current));
      if (accountIdFilter.length > 0) {
        params.set("accountIds", JSON.stringify(accountIdFilter));
      }

      // Fetch filtered data for table
      console.log("[fetchData] Calling API with params:", params.toString());
      const custRes = await fetch(`/api/admin/old-customers?${params}`, { credentials: "include" }).then((r) => r.json());
      console.log("[fetchData] Got:", custRes.customers?.length, "total:", custRes.total, "loadedAt:", custRes.loadedAt);

      // statsOnly: refresh just the tallies (+ total). Rows are pinned in
      // place, so an edit never ejects the row from the current filter view.
      if (opts?.statsOnly) {
        const statsOnlyStats = custRes.stats || { action: {}, result: {}, type: {} };
        setActionCounts(statsOnlyStats.action as Record<Action, number>);
        setTypeCounts(statsOnlyStats.type as Record<CustomerType, number>);
        setTotalCustomers(custRes.total || 0);
        setIsLoading(false);
        // Result Summary is period-scoped, refresh it on its own terms
        loadResultSummary(summaryTabRef.current);
        return;
      }

      // realCustomers = untransformed data from API (used for edits)
      const fetchedCustomers: OldCustomer[] = custRes.customers || [];

      // Account-ID filtering happens server-side now
      const filteredCustomers = fetchedCustomers;

      // Compute transformed display data from filtered (untransformed) customers
      const isSpecificActionFilter = actionFilter && actionFilter !== "all" && actionFilter !== "__none__";
      const todayStr = new Date().toISOString().split("T")[0];

      let displayCustomers = filteredCustomers;
      if (dateFilter === "today" && !isSpecificActionFilter) {
        // Today-tab display: the result column reads អត់ទាន់លេង for every
        // customer whose play isn't recorded today (todayDisplayResult),
        // and customers NOT scheduled today show an empty action column.
        // Both derive from data at render time, so an agent's just-saved
        // edit (result stamp lastPlayDate=now) displays immediately and
        // never snaps back. A specific result filter still gets the
        // transform: the server matches the today DISPLAY value, so the
        // returned rows are already display-consistent.
        displayCustomers = filteredCustomers.map((c: OldCustomer) => {
          const d = todayDisplayResult(c);
          const followUp = c.followUpDate ? new Date(c.followUpDate).toISOString().split("T")[0] : null;
          if (followUp === todayStr) {
            return d;
          }
          return { ...d, action: "" as Action };
        });
      }

      // "Today loaded" tells which SCHEDULE the follow-up sheet data belongs
      // to (the configured time, default 03:00) — not the current clock. The
      // scheduled silent reload below keeps the sheet fresh at that time.
      if (dateFilter === "today") {
        setLastRefreshed(transformDate || "03:00");
      }

      // Stats come from the server (aggregated over the whole filtered set with
      // the same today-tab display semantics), not from client-side tallying.
      const stats = custRes.stats || { action: {}, result: {}, type: {} };
      setActionCounts(stats.action as Record<Action, number>);
      setTypeCounts(stats.type as Record<CustomerType, number>);
      // Result Summary tab is period-scoped: fetch its own counts
      loadResultSummary(summaryTabRef.current);

      // Server returns exactly the current page
      allFilteredRef.current = filteredCustomers;

      // Store untransformed filtered data for edits (paginated, with temp rows)
      const paginatedReal = [...tempRowsRef.current, ...filteredCustomers];
      setRealCustomers(paginatedReal);

      // Store display-transformed data for rendering (current page)
      setCustomers(displayCustomers);

      // Set paginated display data for spreadsheet (temp rows first)
      const paginatedDisplay = [...tempRowsRef.current, ...displayCustomers];
      setPaginatedDisplayCustomers(paginatedDisplay);

      // Set total from server (account-ID filter included server-side)
      setTotalCustomers(custRes.total || 0);

      // Full reload: previously edited rows are now re-listed by the server —
      // clear the "just changed" pins
      setJustChangedIds((prev) => (prev.size > 0 ? new Set() : prev));
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, [dateFilter, telegramFilter, search, callStatusFilter, actionFilter, resultFilter, typeFilter, priorityFilter, remarksFilter, teamFilter, currentAgent?.id, createEmptyRow, isAdmin, transformDate, accountIdFilter, loadResultSummary]);

  // Ref to always have the latest Result Summary tab inside fetchData
  const summaryTabRef = useRef(summaryTab);
  useEffect(() => { summaryTabRef.current = summaryTab; }, [summaryTab]);

  // Tab switch: reload just the summary (the sheet fetch already covers the
  // initial mount / agent change via fetchData)
  const summaryTabFirstRun = useRef(true);
  useEffect(() => {
    if (summaryTabFirstRun.current) {
      summaryTabFirstRun.current = false;
      return;
    }
    if (!isAdmin) return;
    loadResultSummary(summaryTab);
  }, [summaryTab, isAdmin, loadResultSummary]);

  // Ref to always have latest currentPage inside fetchData callback
  const currentPageRef = useRef(currentPage);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);

  // Update displayed rows when page changes — server now paginates, so a page
  // change is one small fetch (previously it sliced the client-held 10k rows).
  useEffect(() => {
    if (isLoading) return;
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage]);

  // Scheduled follow-up reload: at the configured time (default 03:00 Cambodia
  // time) the today-tab data silently refreshes once per day. Checks once a
  // minute; no reload happens outside the today tab. fetchDataRef is kept
  // up-to-date because fetchData is a changing callback (filters in deps).
  const fetchDataRef = useRef(fetchData);
  useEffect(() => { fetchDataRef.current = fetchData; }, [fetchData]);

  useEffect(() => {
    if (dateFilter !== "today") return;
    const schedule = transformDate || "03:00";
    const tick = () => {
      const dayKey = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Phnom_Penh" });
      const nowTime = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Phnom_Penh", hour: "2-digit", minute: "2-digit" });
      if (lastScheduledReloadRef.current !== dayKey && nowTime >= schedule) {
        lastScheduledReloadRef.current = dayKey;
        fetchDataRef.current({ silent: true });
      }
    };
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, [dateFilter, transformDate]);

  // Reset to page 1 and fetch when filters change (search handled separately,
  // debounced + silent, so typing doesn't flash the whole sheet)
  useEffect(() => {
    setCurrentPage(1);
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter, teamFilter, callStatusFilter, actionFilter, resultFilter, typeFilter, priorityFilter, remarksFilter, telegramFilter]);

  // Debounced search: one silent fetch 400ms after typing stops — the
  // spreadsheet stays mounted, scroll and input focus are preserved. Skips
  // the mount run and refetches when cleared back to blank.
  const prevSearchRef = useRef(search);
  useEffect(() => {
    if (prevSearchRef.current === search) return;
    prevSearchRef.current = search;
    const id = setTimeout(() => {
      setCurrentPage(1);
      fetchDataRef.current({ silent: true });
    }, 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Clear accountId filter when date changes away from today
  useEffect(() => {
    if (dateFilter !== "today") {
      setAccountIdFilter([]);
    }
  }, [dateFilter]);

  // Reset page and fetch when accountId filter changes
  useEffect(() => {
    if (accountIdFilter.length > 0) {
      setCurrentPage(1);
      fetchData();
    }
  }, [accountIdFilter]);

  // Guard to prevent duplicate saves for same row
  const savingRef = useRef<Set<number>>(new Set());

  // Track temp rows that need to be created on server first
  const pendingCreates = useRef<Set<string>>(new Set());

  // Track temp rows that should survive across fetchData calls
  const tempRowsRef = useRef<OldCustomer[]>([]);

  // Marks the last day the scheduled auto-reload fired (silent refresh of the
  // today-tab follow-up sheet at the configured "Scheduled time" once per day)
  const lastScheduledReloadRef = useRef<string>("");

  // Update customer
  const handleUpdate = async (rowIndex: number, key: string, value: any) => {
    const customer = customersRef.current[rowIndex];
    if (!customer) return;

    if (savingRef.current.has(rowIndex)) return;
    savingRef.current.add(rowIndex);

    const isTempRow = customer.id.startsWith("temp-");

    // Optimistic update — update both realCustomers (source of truth) and display customers
    const optimisticCustomer = { ...customer, [key]: value };
    setRealCustomers((prev) => {
      const newRows = [...prev];
      newRows[rowIndex] = optimisticCustomer;
      return newRows;
    });

    // For temp rows, first edit triggers a POST to create the row on server
    const method = isTempRow && !pendingCreates.current.has(customer.id) ? "POST" : "PUT";

    if (isTempRow && !pendingCreates.current.has(customer.id)) {
      pendingCreates.current.add(customer.id);
    }

    // Build data for POST/PUT
    let postData: Record<string, any>;
    if (method === "POST") {
      // For POST, send full row data (excluding invalid empty strings for enums)
      const rowData: Record<string, any> = { ...customer };
      // Remove empty/invalid fields that will cause enum errors
      if (!rowData.action) delete rowData.action;
      // Update with the new value
      postData = { ...rowData, [key]: value };
    } else {
      postData = { id: customer.id, [key]: value };
    }

    // Handle accountId uppercasing
    if (postData.accountId) {
      postData.accountId = String(postData.accountId).toUpperCase();
    }
    if (key === "accountId" && value) {
      postData.accountId = String(value).toUpperCase();
    }
    if (key === "action") {
      postData.followUpDate = new Date().toISOString();
    }
    if (key === "result" && (value === "REGULAR_PLAYER" || value === "RETURNED_PLAYER")) {
      postData.lastPlayDate = new Date().toISOString();
    }
    // Priority is computed server-side (one rule in one place);
    // the client no longer duplicates it.

    try {
      const response = await fetch("/api/admin/old-customers", {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(postData),
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(`${method} failed (${response.status}):`, text);
        // Revert optimistic update
        setRealCustomers((prev) => {
          const newRows = [...prev];
          newRows[rowIndex] = customer;
          return newRows;
        });
        if (isTempRow) {
          pendingCreates.current.delete(customer.id);
        }
        return;
      }

      const result = await response.json();
      if (result.customer) {
        // Update realCustomers (untransformed data for edits).
        // Stats now live server-side: update the visible row locally, then
        // refresh (one small page fetch) so tallies stay accurate.
        setRealCustomers((prev) => {
          const newReal = [...prev];
          newReal[rowIndex] = result.customer;
          if (isTempRow) {
            pendingCreates.current.delete(customer.id);
            tempRowsRef.current = tempRowsRef.current.filter(r => r.id !== customer.id);
          }
          const todayStr = new Date().toISOString().split("T")[0];
          const newDisplay = newReal.map((c: OldCustomer) => {
            const followUp = c.followUpDate ? new Date(c.followUpDate).toISOString().split("T")[0] : null;
            // Same semantics as the fetch-time today transform
            let d = dateFilter === "today" ? todayDisplayResult(c) : c;
            if (dateFilter === "today" && followUp !== todayStr) {
              d = { ...d, action: "" as Action };
            }
            return d;
          });
          setCustomers(newDisplay);
          // Also update paginatedDisplayCustomers to reflect the change immediately
          setPaginatedDisplayCustomers((prev) => {
            const newPaginated = [...prev];
            newPaginated[rowIndex] = newDisplay[rowIndex] || prev[rowIndex];
            return newPaginated;
          });
          return newReal;
        });
        if (!isTempRow) {
          // Tallies only — the edited row stays pinned in place (with its new
          // values) instead of being re-filtered away by the server
          fetchData({ silent: true, statsOnly: true });
        }
        // Mark the row as "just changed" so it is easy to see and re-change
        if (result.customer?.id) {
          const changedId = result.customer.id;
          setJustChangedIds((prev) => {
            const next = new Set(prev);
            next.add(changedId);
            return next;
          });
        }
      }
    } catch (err) {
      console.error(`${method} exception:`, err);
      // Revert optimistic update
      setRealCustomers((prev) => {
        const newRows = [...prev];
        newRows[rowIndex] = customer;
        return newRows;
      });
      if (isTempRow) {
        pendingCreates.current.delete(customer.id);
      }
    } finally {
      savingRef.current.delete(rowIndex);
    }
  };

  // Add customer
  const handleAdd = async (data: Partial<OldCustomer>) => {
    setIsAdding(true);
    try {
      // Set followUpDate to today by default so new customers appear in "today" tab
      const dataWithFollowUp = {
        ...data,
        followUpDate: data.followUpDate || new Date().toISOString(),
      };
      const res = await fetch("/api/admin/old-customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(dataWithFollowUp),
      });

      if (res.ok || res.status === 201) {
        const result = await res.json();
        if (result.customer) {
          // Add the new customer to realCustomers optimistically
          const newTempRow: OldCustomer = {
            ...result.customer,
            id: `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          };
          setRealCustomers((prev) => [newTempRow, ...prev]);
        }
      }
    } finally {
      setIsAdding(false);
    }
  };

  // Add empty row for quick entry (creates temp row that user can fill and save)
  const handleAddEmpty = () => {
    // Generate a placeholder accountId - user should edit this
    const tempAccountId = "AA01";
    const tempRow: OldCustomer = {
      id: `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      accountId: tempAccountId,
      name: "",
      phone: null,
      callStatus: "NOT_CONTACTED",
      telegramId: null,
      action: "",
      lastPlayDate: null,
      result: "NOT_PLAYED_YET",
      followUpDate: null,
      type: "SMALL",
      priority: "LAPSED",
      remarks: null,
      team: (currentAgent?.team || "KING88") as Team,
      createdAt: new Date().toISOString(),
    };
    tempRowsRef.current = [...tempRowsRef.current, tempRow];
    // Add to realCustomers so edits work right away
    setRealCustomers((prev) => [tempRow, ...prev]);
  };

  // Auto Add from New Customers
  const handleAutoAdd = async () => {
    if (!confirm("ដាក់បញ្ចូលភ្ញៀវដែលមាន Account ID សម្រាប់ Follow up")) return;
    setIsAutoAdding(true);
    try {
      const res = await fetch("/api/admin/old-customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "autoAdd" }),
      });
      const data = await res.json();
      if (res.ok) {
        const names = data.customers?.map((c: any) => `${c.name} (${c.accountId})`).join("\n") || "";
        alert(`Added ${data.added} customers:\n\n${names}\n\n(${data.total - data.added} already exist)`);
        fetchData();
      } else {
        alert(data.error || "Failed to auto add");
      }
    } catch (error) {
      console.error("Auto add error:", error);
      alert("Failed to auto add customers");
    } finally {
      setIsAutoAdding(false);
    }
  };

  // Delete customer
  const handleDelete = async (rowIndex: number) => {
    const customer = customers[rowIndex];
    if (!customer) return;

    if (!confirm(`Delete customer "${customer.name || customer.accountId}"?`)) return;

    // For temp rows, remove from both tempRowsRef and realCustomers (both have temp rows prepended)
    if (customer.id.startsWith("temp-")) {
      tempRowsRef.current = tempRowsRef.current.filter(r => r.id !== customer.id);
      setRealCustomers((prev) => prev.filter((_, i) => i !== rowIndex));
      return;
    }

    const res = await fetch(`/api/admin/old-customers?id=${customer.id}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (res.ok) {
      fetchData();
    }
  };

  // Handle Excel file upload
  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>, importDate?: string, sheetName?: string) => {
    const file = e.target.files?.[0];
    if (!file) {
      alert("No file selected");
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (importTeam) {
        formData.append("team", importTeam);
      }
      if (importDate) {
        formData.append("createdAt", importDate);
      }
      if (sheetName) {
        formData.append("sheet", sheetName);
      }

      const res = await fetch("/api/admin/old-customers/import", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setImportResult({ imported: data.imported, skipped: data.skipped });
        setShowImportResult(true);
        setShowImportModal(false);
        setImportTeam("");
        fetchData();
      } else {
        const data = await res.json();
        alert(data.error || "Failed to import customers");
      }
    } catch (error) {
      console.error("Import error:", error);
      alert("Failed to import customers");
    } finally {
      setIsUploading(false);
      if (importFileInputRef.current) importFileInputRef.current.value = "";
    }
  };

  // Bulk-update Last Play dates from an uploaded file (matched by Account ID)
  const handleLastPlayUpload = async (e: React.ChangeEvent<HTMLInputElement>, sheetName?: string) => {
    const file = e.target.files?.[0];
    if (!file) {
      alert("No file selected");
      return;
    }

    setIsLastPlayUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      // Dialog-set play date wins over any date column in the file
      const dlg = document.getElementById("lastPlayDateInput") as HTMLInputElement | null;
      if (dlg?.value) formData.append("date", dlg.value);
      if (sheetName) formData.append("sheet", sheetName);

      const res = await fetch("/api/admin/old-customers/import-lastplay", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = await res.json();

      if (res.ok) {
        const missingNote = data.notFoundCount > 0
          ? `\n\nNot found (${data.notFoundCount}):\n${(data.notFound || []).join(", ")}${data.notFoundCount > (data.notFound || []).length ? " …" : ""}`
          : "";
        const invalidNote = (data.invalidRows || []).length > 0
          ? `\nRows with no readable date: ${data.invalidRows.join(", ")}`
          : "";
        const olderNote = data.skippedOlderCount > 0
          ? `\nSkipped (file date older than recorded): ${data.skippedOlderCount}${(data.skippedOlder || []).length ? `\n${(data.skippedOlder || []).join(", ")}` : ""}`
          : "";
        const resultNote = data.updated > 0
          ? `\nលេងធម្មតា: ${data.regular || 0} · លេងវិញ: ${data.returned || 0}`
          : "";
        const todayNote = data.dateSource === "dialog"
          ? `\n\n(Play date from the dialog was used for every listed account)`
          : data.dateSource === "today"
            ? "\n\n(No date column and no dialog date — today's date was used)"
            : "";
        const unchangedNote = data.unchangedRecomputed > 0
          ? ` (result fixed for ${data.unchangedRecomputed})`
          : "";
        alert(`Last Play updated: ${data.updated}\nAlready correct: ${data.unchanged}${unchangedNote}${resultNote}${todayNote}${olderNote}${missingNote}${invalidNote}`);
        setShowLastPlayModal(false);
        fetchData();
      } else {
        alert(data.error || "Failed to update last play dates");
      }
    } catch (error) {
      console.error("Last Play upload error:", error);
      alert("Failed to update last play dates");
    } finally {
      setIsLastPlayUploading(false);
      if (lastPlayFileInputRef.current) lastPlayFileInputRef.current.value = "";
    }
  };

  // Handle Account ID filter file upload
  const handleAccountIdFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, sheetName?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAccountIdUploading(true);
    try {
      const bytes = await file.arrayBuffer();
      const fileName = file.name.toLowerCase();
      let lines: string[];

      if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
        const workbook = XLSX.read(new Uint8Array(bytes), { type: "array" });
        const sheetNames = workbook.SheetNames;
        console.log("Available sheets:", sheetNames);
        const selectedSheet = sheetName && sheetNames.includes(sheetName) ? sheetName : sheetNames[0];
        console.log("Selected sheet:", selectedSheet);
        const worksheet = workbook.Sheets[selectedSheet];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as string[][];
        console.log("Raw data rows:", jsonData.length);
        lines = jsonData.map((row) => row.join(",")).filter((line) => line.trim());
      } else {
        const content = new TextDecoder("utf-8").decode(bytes);
        lines = content.split("\n").filter((line) => line.trim());
      }

      console.log("Total lines after processing:", lines.length);
      if (lines.length < 2) {
        alert("File is empty or has no data rows");
        return;
      }

      // Parse header to find accountId column
      const headerLine = lines[0];
      console.log("Header line:", headerLine);
      const headers = headerLine.split(",").map((h: string) => h.trim().toLowerCase());
      const accountIdIdx = headers.findIndex(h => h.includes("account") || h.includes("id"));
      console.log("Account ID column index:", accountIdIdx);
      if (accountIdIdx === -1) {
        alert("Could not find accountId column in file");
        return;
      }

      // Extract accountIds
      const accountIds: string[] = [];
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(",");
        const accountId = values[accountIdIdx]?.trim().toUpperCase();
        if (accountId) {
          accountIds.push(accountId);
        }
      }

      console.log("Found account IDs:", accountIds.length);
      if (accountIds.length === 0) {
        alert("No account IDs found in file");
        return;
      }

      setAccountIdFilter(accountIds);
      setShowAccountIdFilterModal(false);
    } catch (error) {
      console.error("Account ID filter upload error:", error);
      alert("Failed to process file: " + (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setIsAccountIdUploading(false);
      if (accountIdFileInputRef.current) accountIdFileInputRef.current.value = "";
    }
  };

  // Export to CSV
  const handleExport = () => {
    const realCustomers = customers.filter(c => !c.id.startsWith("temp-"));
    if (realCustomers.length === 0) {
      alert("No data to export");
      return;
    }

    const headers = ["Account ID", "Name", "Phone", "Call/Chat", "Action", "Result", "Telegram", "Type", "Priority", "Last Play", "Follow Up", "Remarks", "Team", "Created"];
    const rows = realCustomers.map(c => [
      c.accountId || "",
      c.name,
      c.phone || "",
      CALL_LABELS[c.callStatus] || c.callStatus,
      ACTION_LABELS[c.action] || c.action || "—",
      RESULT_LABELS[c.result] || c.result,
      (() => {
        const contact = telegramContacts.find(t => t.id === c.telegramId);
        return contact?.name || contact?.username || c.telegramId || "";
      })(),
      TYPE_LABELS[c.type] || c.type,
      PRIORITY_LABELS[c.priority] || c.priority || "—",
      c.lastPlayDate ? new Date(c.lastPlayDate).toLocaleDateString() : "",
      c.followUpDate ? new Date(c.followUpDate).toLocaleDateString() : "",
      c.remarks || "",
      c.team,
      c.createdAt ? new Date(c.createdAt).toLocaleDateString() : "",
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `old_customers_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
  };

  // Spreadsheet columns
  const columns: Column<OldCustomer>[] = [
    {
      key: "accountId",
      label: "Account ID",
      width: 120,
      editable: true,
      render: (value) => <span className="uppercase font-medium">{(value as string) || "—"}</span>,
      renderEdit: (value, onChange, onSave) => (
        <input
          type="text"
          defaultValue={value as string}
          onBlur={(e) => onChange(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onChange((e.target as HTMLInputElement).value.toUpperCase());
            }
            if (e.key === "Tab") {
              e.preventDefault();
              onChange((e.target as HTMLInputElement).value.toUpperCase());
            }
          }}
          className="w-full bg-white px-2 py-1.5 border-2 border-purple-400 rounded-lg outline-none text-sm shadow-sm uppercase"
          autoFocus
        />
      ),
    },
    {
      key: "name",
      label: "Name",
      width: 150,
      editable: true,
    },
    {
      key: "phone",
      label: "Phone",
      width: 120,
      editable: true,
    },
    {
      key: "callStatus",
      label: "Call/Chat",
      width: 100,
      editable: true,
      render: (value) => (
        <Badge
          variant="outline"
          className="text-xs"
          style={{
            backgroundColor: CALL_COLORS[value as CallStatus] + "20",
            color: CALL_COLORS[value as CallStatus],
            borderColor: CALL_COLORS[value as CallStatus] + "50",
          }}
        >
          {CALL_LABELS[value as CallStatus]}
        </Badge>
      ),
      renderEdit: (value, onChange, onSave) => (
        <select
          value={value as string}
          onChange={(e) => { onChange(e.target.value); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          <option value="CHATTED">Chatted</option>
          <option value="CALLED">Called</option>
        </select>
      ),
    },
    {
      key: "telegramId",
      label: "Telegram",
      width: 130,
      editable: true,
      render: (value, row: any) => {
        if (!value) return <span className="text-gray-400">-</span>;

        const contact = row?.telegramContact;
        const displayText = contact
          ? (contact.username ? `@${contact.username}` : contact.name)
          : value;

        return <span className="text-sm">{displayText}</span>;
      },
      renderEdit: (value, onChange, onSave) => (
        <select
          value={(value as string) || ""}
          onChange={(e) => { onChange(e.target.value || null); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          <option value="">-- Select --</option>
          {telegramContacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}{c.username ? ` (@${c.username})` : ""}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "action",
      label: "Action",
      width: 120,
      editable: true,
      render: (value) => (
        <Badge
          variant="outline"
          className="text-xs"
          style={{
            backgroundColor: ACTION_COLORS[value as Action] + "20",
            color: ACTION_COLORS[value as Action],
            borderColor: ACTION_COLORS[value as Action] + "50",
          }}
        >
          {ACTION_LABELS[value as Action]}
        </Badge>
      ),
      renderEdit: (value, onChange, onSave) => (
        <select
          value={value as string}
          onChange={(e) => { onChange(e.target.value); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          {(Object.keys(ACTION_LABELS) as Action[]).map((k) => (
            <option key={k} value={k}>{ACTION_LABELS[k]}</option>
          ))}
        </select>
      ),
    },
    {
      key: "result",
      label: "Result",
      width: 130,
      editable: true,
      render: (value) => (
        <Badge
          variant="outline"
          className="text-xs"
          style={{
            backgroundColor: RESULT_COLORS[value as OldResult] + "20",
            color: RESULT_COLORS[value as OldResult],
            borderColor: RESULT_COLORS[value as OldResult] + "50",
          }}
        >
          {RESULT_LABELS[value as OldResult]}
        </Badge>
      ),
      renderEdit: (value, onChange, onSave) => (
        <select
          value={value as string}
          onChange={(e) => { onChange(e.target.value); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          {(Object.keys(RESULT_LABELS) as OldResult[]).map((k) => (
            <option key={k} value={k}>{RESULT_LABELS[k]}</option>
          ))}
        </select>
      ),
    },
    {
      key: "followUpDate",
      label: "Follow Up",
      width: 110,
      editable: true,
      render: (value) => (
        <span className="text-sm text-gray-600">
          {(value as string) ? new Date(value as string).toLocaleDateString() : "-"}
        </span>
      ),
      renderEdit: (value, onChange, onSave) => (
        <input
          type="date"
          defaultValue={value ? (value as string).split("T")[0] : ""}
          onChange={(e) => { onChange(e.target.value ? new Date(e.target.value).toISOString() : null); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        />
      ),
    },
    {
      key: "type",
      label: "Type",
      width: 120,
      editable: true,
      render: (value) => (
        <Badge
          variant="outline"
          className="text-xs"
          style={{
            backgroundColor: TYPE_COLORS[value as CustomerType] + "20",
            color: TYPE_COLORS[value as CustomerType],
            borderColor: TYPE_COLORS[value as CustomerType] + "50",
          }}
        >
          {TYPE_LABELS[value as CustomerType]}
        </Badge>
      ),
      renderEdit: (value, onChange, onSave) => (
        <select
          value={value as string}
          onChange={(e) => { onChange(e.target.value); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          {(Object.keys(TYPE_LABELS) as CustomerType[]).map((k) => (
            <option key={k} value={k}>{TYPE_LABELS[k]}</option>
          ))}
        </select>
      ),
    },
    {
      key: "priority",
      label: "Priority",
      width: 120,
      editable: true,
      render: (value) => (
        <Badge
          variant="outline"
          className="text-xs"
          style={{
            backgroundColor: PRIORITY_COLORS[value as Priority] + "20",
            color: PRIORITY_COLORS[value as Priority],
            borderColor: PRIORITY_COLORS[value as Priority] + "50",
          }}
        >
          {PRIORITY_LABELS[value as Priority]}
        </Badge>
      ),
      renderEdit: (value, onChange, onSave) => (
        <select
          value={value as string}
          onChange={(e) => { onChange(e.target.value); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          {(Object.keys(PRIORITY_LABELS) as Priority[]).map((k) => (
            <option key={k} value={k}>{PRIORITY_LABELS[k]}</option>
          ))}
        </select>
      ),
    },
    {
      key: "remarks",
      label: "Remarks",
      width: 160,
      editable: true,
      render: (value) => (
        <span className="text-sm text-gray-700">
          {(value as string) || "-"}
        </span>
      ),
      renderEdit: (value, onChange, onSave) => (
        <select
          value={(value as string) || ""}
          onChange={(e) => { onChange(e.target.value || null); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          <option value="">-- None --</option>
          <option value="Block">Block</option>
          <option value="ខូច">ខូច</option>
          <option value=" អាខោនដដែល"> អាខោនដដែល</option>
        </select>
      ),
    },
    {
      key: "lastPlayDate",
      label: "Last Play",
      width: 110,
      editable: true,
      render: (value) => (
        <span className="text-sm text-gray-600">
          {(value as string) ? new Date(value as string).toLocaleDateString() : "-"}
        </span>
      ),
      renderEdit: (value, onChange, onSave) => (
        <input
          type="date"
          defaultValue={value ? (value as string).split("T")[0] : ""}
          onChange={(e) => { onChange(e.target.value ? new Date(e.target.value).toISOString() : null); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        />
      ),
    },
    {
      key: "stoppedDay",
      label: "Stopped Day",
      width: 100,
      editable: false,
      render: (value, row: any) => {
        // Show stopped day only when result is NOT_PLAYED_YET and we have both dates
        if (row.result === "NOT_PLAYED_YET" && row.followUpDate && row.lastPlayDate) {
          const followUp = new Date(row.followUpDate);
          const lastPlay = new Date(row.lastPlayDate);
          const diffTime = followUp.getTime() - lastPlay.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          const color = diffDays > 30 ? "#EF4444" : diffDays > 7 ? "#F59E0B" : "#10B981";
          return (
            <span className="text-sm font-medium" style={{ color }}>
              {diffDays} day{diffDays !== 1 ? "s" : ""}
            </span>
          );
        }
        return <span className="text-sm text-gray-400">-</span>;
      },
    },
    {
      key: "team",
      label: "Team",
      width: 100,
      editable: true,
      render: (value) => <span className="text-sm font-medium">{value as string}</span>,
      renderEdit: (value, onChange, onSave) => (
        <select
          value={value as string}
          onChange={(e) => { onChange(e.target.value); }}
          onBlur={() => {}}
          className="w-full bg-white border-2 border-purple-400 rounded-lg px-2 py-1.5 text-sm shadow-sm outline-none"
          autoFocus
        >
          <option value="KING88">KING88</option>
          <option value="SKY24">SKY24</option>
          <option value="B88">B88</option>
        </select>
      ),
    },
    {
      key: "createdAt",
      label: "Created",
      width: 100,
      render: (value) => <span className="text-sm text-gray-500">{(value as string) ? new Date(value as string).toLocaleDateString() : "-"}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#EFF6FF] border border-[#DBEAFE] flex items-center justify-center shadow-[0_4px_14px_rgba(37,99,235,0.10)]">
            <UserCheck style={{ width: 20, height: 20, color: "#2563EB" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Old Customers</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Total: {totalCustomers} customers</p>
          </div>
        </div>
        {/* Right column: buttons first, schedule info underneath */}
        <div className="flex flex-col items-end gap-2">
          {/* Team Filter & Import */}
          {isAdmin && (
            <div className="flex items-center gap-3">
              <Select value={teamFilter} onValueChange={(v) => setTeamFilter(v || "all")}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="All Teams">
                    {teamFilter && teamFilter !== "all" ? teamFilter : "All Teams"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Teams</SelectItem>
                  {currentAgent?.teams?.map((team) => (
                    <SelectItem key={team} value={team}>{team}</SelectItem>
                  )) || (
                    <>
                      <SelectItem value="KING88">KING88</SelectItem>
                      <SelectItem value="SKY24">SKY24</SelectItem>
                      <SelectItem value="B88">B88</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelUpload}
                className="hidden"
              />
              <Button
                onClick={() => setShowImportModal(true)}
                className="rounded-xl text-white font-semibold shadow-[0_6px_18px_rgba(99,77,241,0.25)] hover:shadow-[0_8px_22px_rgba(99,77,241,0.35)] hover:opacity-95 transition-all bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600"
              >
                <Upload className="w-4 h-4 mr-2" />
                Import Old
              </Button>
              <Button
                onClick={() => setShowLastPlayModal(true)}
                disabled={isLastPlayUploading}
                className="rounded-xl text-white font-semibold hover:opacity-95 transition-all"
                // Inline style (not Tailwind gradient classes): this button must
                // never lose its color to a CSS purge, a stale cached chunk, or
                // Safari-family rejections of Tailwind v4's `in oklab` gradient
                // syntax — plain sRGB hex can't fail any of those ways.
                style={{
                  backgroundImage: "linear-gradient(90deg, #2563EB, #4F46E5)",
                  boxShadow: "0 6px 18px rgba(99,102,241,0.25)",
                }}
              >
                <Calendar className="w-4 h-4 mr-2" />
                {isLastPlayUploading ? "Updating..." : "Last Play"}
              </Button>
              <Button
                onClick={handleAutoAdd}
                disabled={isAutoAdding}
                className="rounded-xl text-white font-semibold shadow-[0_6px_18px_rgba(16,185,129,0.25)] hover:shadow-[0_8px_22px_rgba(16,185,129,0.35)] hover:opacity-95 transition-all bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600"
              >
                <Plus className="w-4 h-4 mr-2" />
                {isAutoAdding ? "Adding..." : "Auto Add"}
              </Button>
            </div>
          )}

          {/* Schedule info row — under the buttons */}
          <div className="flex items-center gap-2">
            {lastRefreshed && (
              <span className="text-[11px] font-medium text-[#8A8FA3] bg-[#F5F6FA] border border-[#EAEBF1] rounded-full px-2.5 py-1">
                Today loaded: {lastRefreshed}
              </span>
            )}
            {isAdmin && (["ADMIN", "SUPER_ADMIN"].includes(currentAgent?.role || "")) && (
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-medium text-[#8A8FA3]">Scheduled time</label>
                <input
                  type="time"
                  value={transformDate || "03:00"}
                  onChange={(e) => setTransformDate(e.target.value)}
                  className="h-8 border border-[#E5E7EF] rounded-lg px-2 text-[12px] bg-[#FAFBFD]"
                />
                {transformDate && (
                  <button
                    onClick={() => setTransformDate("")}
                    className="text-[11px] font-semibold text-[#2563EB] hover:text-[#6535C8]"
                  >
                    Reset to 03:00
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Import Modal */}
      <Dialog open={showImportModal} onOpenChange={setShowImportModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Import Old Customers</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Created Date</label>
              <input
                type="date"
                id="importDate"
                className="w-full border rounded-lg p-2.5 text-sm"
                defaultValue={new Date().toISOString().split("T")[0]}
              />
              <p className="text-xs text-gray-500 mt-1">All imported customers will have this created date</p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Team</label>
              <Select value={importTeam} onValueChange={(v) => setImportTeam(v || "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select team...">
                    {importTeam || "Select team..."}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="KING88">KING88</SelectItem>
                  <SelectItem value="SKY24">SKY24</SelectItem>
                  <SelectItem value="B88">B88</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Select File</label>
              <input
                type="file"
                ref={importFileInputRef}
                accept=".csv,.xlsx,.xls"
                className="w-full border rounded-lg p-2.5 text-sm file:mr-4 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Sheet Name (for Excel)</label>
              <input
                type="text"
                id="importSheet"
                className="w-full border rounded-lg p-2.5 text-sm"
                placeholder="Leave empty for first sheet"
                defaultValue=""
              />
              <p className="text-xs text-gray-500 mt-1">For Excel files with multiple sheets</p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => {
                setShowImportModal(false);
                if (isUploading) {
                  setIsUploading(false);
                }
              }}
            >
              {isUploading ? "Close" : "Cancel"}
            </Button>
            <Button
              onClick={() => {
                const input = importFileInputRef.current;
                const dateInput = document.getElementById("importDate") as HTMLInputElement;
                const sheetInput = document.getElementById("importSheet") as HTMLInputElement;
                if (input?.files?.[0]) {
                  handleExcelUpload({ target: input } as any, dateInput?.value, sheetInput?.value);
                } else {
                  alert("Please select a file");
                }
              }}
              disabled={isUploading}
              className="bg-purple-500 hover:bg-purple-600"
            >
              {isUploading ? "Importing..." : "Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Last Play Update Modal */}
      <Dialog open={showLastPlayModal} onOpenChange={setShowLastPlayModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Update Last Play Dates</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Upload a file with an <b>Account ID</b> column — other columns are ignored.
              If the file also has a <b>Last Play</b>/<b>Date</b> column, that date is used; with no date
              column, every listed account counts as played <b>today</b>. Priority and result recalculate
              automatically, and rows older than what's recorded are skipped for safety.
            </p>
            <div>
              <label className="block text-sm font-medium mb-2">Select File</label>
              <input
                type="file"
                ref={lastPlayFileInputRef}
                accept=".csv,.xlsx,.xls"
                className="w-full border rounded-lg p-2.5 text-sm file:mr-4 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Play date (optional)</label>
              <input
                type="date"
                id="lastPlayDateInput"
                className="w-full border rounded-lg p-2.5 text-sm"
                defaultValue=""
              />
              <p className="text-xs text-gray-500 mt-1">
                If set, this date applies to every listed account (file date columns are ignored).
                Leave empty to use the file's date column — or today when the file has none.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Sheet Name (for Excel)</label>
              <input
                type="text"
                id="lastPlaySheetName"
                className="w-full border rounded-lg p-2.5 text-sm"
                placeholder="Leave empty for first sheet"
                defaultValue=""
              />
            </div>
            <p className="text-xs text-gray-500">
              Dates may be written as 2026-11-27 or 27/11/2026. Excel date cells work too.
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setShowLastPlayModal(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                const input = lastPlayFileInputRef.current;
                const sheetInput = document.getElementById("lastPlaySheetName") as HTMLInputElement;
                if (input?.files?.[0]) {
                  handleLastPlayUpload({ target: input } as never, sheetInput?.value);
                } else {
                  alert("Please select a file");
                }
              }}
              disabled={isLastPlayUploading}
              className="bg-blue-500 hover:bg-blue-600"
            >
              {isLastPlayUploading ? "Updating..." : "Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Result Notification */}
      {showImportResult && importResult && (
        <>
          <div className="fixed inset-0 bg-black/40 z-40" onClick={() => { setShowImportResult(false); setImportResult(null); }} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 bg-white rounded-xl shadow-2xl p-8 w-80 text-center border border-gray-200">
            <CheckCircle className="w-16 h-16 mx-auto mb-4 text-green-500" />
            <div className="space-y-2">
              <div className="text-lg font-bold text-green-600">
                <span className="text-2xl">{importResult.imported}</span> បានដាក់បញ្ចូល
              </div>
              {importResult.skipped > 0 && (
                <div className="text-lg font-bold text-red-500">
                  {importResult.skipped} ដដែលៗ មិនដាក់បញ្ចូល
                </div>
              )}
            </div>
            <Button
              onClick={() => {
                setShowImportResult(false);
                setImportResult(null);
              }}
              className="mt-6 w-full bg-purple-500 hover:bg-purple-600"
            >
              OK
            </Button>
          </div>
        </>
      )}

      {/* Account ID Filter Modal */}
      <Dialog open={showAccountIdFilterModal} onOpenChange={setShowAccountIdFilterModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Filter by Account ID</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Upload an Excel or CSV file containing account IDs to filter customers.
              The file should have a column with "account" or "id" in the header.
            </p>
            <div>
              <label className="block text-sm font-medium mb-2">Select File</label>
              <input
                type="file"
                ref={accountIdFileInputRef}
                accept=".csv,.xlsx,.xls"
                className="w-full border rounded-lg p-2.5 text-sm file:mr-4 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Sheet Name (for Excel)</label>
              <input
                type="text"
                id="accountIdSheetName"
                className="w-full border rounded-lg p-2.5 text-sm"
                placeholder="Leave empty for first sheet"
                defaultValue=""
              />
            </div>
            <p className="text-xs text-gray-500">
              Currently filtering: {accountIdFilter.length} account IDs
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setShowAccountIdFilterModal(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                const input = accountIdFileInputRef.current;
                const sheetInput = document.getElementById("accountIdSheetName") as HTMLInputElement;
                if (input?.files?.[0]) {
                  handleAccountIdFileUpload({ target: input } as any, sheetInput?.value);
                } else {
                  alert("Please select a file");
                }
              }}
              disabled={isAccountIdUploading}
              className="bg-purple-500 hover:bg-purple-600"
            >
              {isAccountIdUploading ? "Processing..." : "Apply Filter"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Action, Result & Type Stats Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Action Stats */}
        <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
          <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#8A8FA3] mb-3">Action Summary</h3>
          <div className="space-y-2">
            {(Object.keys(ACTION_LABELS) as Action[]).map((key) => (
              <button
                key={key}
                onClick={() => setActionFilter(key === actionFilter ? "all" : key)}
                className={`w-full flex items-center justify-between px-2 py-1 rounded transition-colors ${
                  actionFilter === key ? "bg-[#EFF6FF]" : "hover:bg-[#F5F6FA]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: ACTION_COLORS[key] }} />
                  <span className="text-sm text-gray-700">{ACTION_LABELS[key]}</span>
                </div>
                <span className="text-sm font-semibold" style={{ color: ACTION_COLORS[key] }}>
                  {actionCounts[key] || 0}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Result Stats */}
        <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
          <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#8A8FA3] mb-3">Result Summary</h3>
          {/* Period tabs: one row, each tab equal width at any card size */}
          <div className="grid grid-cols-4 gap-1 mb-3">
            {SUMMARY_TABS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setSummaryTab(key)}
                className={`px-1 py-1 rounded-lg text-[11px] font-semibold text-center truncate transition-colors ${
                  summaryTab === key
                    ? "bg-[#EFF6FF] text-[#2563EB]"
                    : "text-[#8A8FA3] hover:bg-[#F5F6FA]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {(Object.keys(RESULT_LABELS) as OldResult[]).map((key) => (
              <button
                key={key}
                onClick={() => setResultFilter(key === resultFilter ? "all" : key)}
                className={`w-full flex items-center justify-between px-2 py-1 rounded transition-colors ${
                  resultFilter === key ? "bg-[#EFF6FF]" : "hover:bg-[#F5F6FA]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: RESULT_COLORS[key] }} />
                  <span className="text-sm text-gray-700">{RESULT_LABELS[key]}</span>
                </div>
                <span className="text-sm font-semibold" style={{ color: RESULT_COLORS[key] }}>
                  {resultCounts[key] || 0}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-3 pt-2 border-t border-[#EAEBF1] flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Played</span>
            <span className="text-sm font-bold text-gray-700">{summaryTotalPlayed}</span>
          </div>
        </div>

        {/* Type Stats */}
        <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
          <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#8A8FA3] mb-3">Type Summary</h3>
          <div className="space-y-2">
            {(Object.keys(TYPE_LABELS) as CustomerType[]).map((key) => (
              <button
                key={key}
                onClick={() => setTypeFilter(key === typeFilter ? "all" : key)}
                className={`w-full flex items-center justify-between px-2 py-1 rounded transition-colors ${
                  typeFilter === key ? "bg-[#EFF6FF]" : "hover:bg-[#F5F6FA]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: TYPE_COLORS[key] }} />
                  <span className="text-sm text-gray-700">{TYPE_LABELS[key]}</span>
                </div>
                <span className="text-sm font-semibold" style={{ color: TYPE_COLORS[key] }}>
                  {typeCounts[key] || 0}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filters — one row: "Today" chip + all dropdowns */}
      <div className="flex flex-wrap items-center gap-2 bg-white rounded-2xl p-2.5 border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)]">
        {/* Fixed "Today" chip (this sheet is a daily view) */}
        <div className="flex items-center gap-1 bg-[#F5F6FA] p-1 rounded-xl w-fit">
          {DATE_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setDateFilter(tab.key)}
              className={`px-4 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all flex items-center justify-center gap-1 ${
                dateFilter === tab.key
                  ? "bg-white text-[#6535C8] shadow-[0_1px_3px_rgba(15,20,40,0.12)]"
                  : "text-[#5A6072] hover:text-[#1A1D27]"
              }`}
            >
              {tab.key === "custom" ? (
                <Calendar className="w-3.5 h-3.5" />
              ) : (
                tab.label
              )}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:flex lg:flex-1 lg:flex-wrap gap-2">

        {/* Telegram Filter */}
        <Select value={telegramFilter} onValueChange={(v) => setTelegramFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[120px]">
            <SelectValue placeholder="All Telegram">
              {telegramFilter && telegramFilter !== "all"
                ? telegramFilter === "__blank__"
                  ? "No Telegram"
                  : telegramContacts.find(c => c.id === telegramFilter)?.name || "Telegram"
                : "All Telegram"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Telegram</SelectItem>
            <SelectItem value="__blank__">No Telegram</SelectItem>
            {telegramContacts.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}{c.username ? ` (@${c.username})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Call/Chat Filter */}
        <Select value={callStatusFilter} onValueChange={(v) => setCallStatusFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[110px]">
            <SelectValue placeholder="Call/Chat">
              {callStatusFilter && callStatusFilter !== "all" ? CALL_LABELS[callStatusFilter as CallStatus] : "Call/Chat"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Call/Chat</SelectItem>
            <SelectItem value="CHATTED">Chatted</SelectItem>
            <SelectItem value="CALLED">Called</SelectItem>
          </SelectContent>
        </Select>

        {/* Action Filter */}
        <Select value={actionFilter} onValueChange={(v) => setActionFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[110px]">
            <SelectValue placeholder="Action">
              {actionFilter && actionFilter !== "all" ? ACTION_LABELS[actionFilter as Action] : "Action"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Action</SelectItem>
            {(Object.keys(ACTION_LABELS) as Action[]).map((k) => (
              <SelectItem key={k} value={k}>{ACTION_LABELS[k]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Result Filter */}
        <Select value={resultFilter} onValueChange={(v) => setResultFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[110px]">
            <SelectValue placeholder="Result">
              {resultFilter && resultFilter !== "all" ? RESULT_LABELS[resultFilter as OldResult] : "Result"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Result</SelectItem>
            {(Object.keys(RESULT_LABELS) as OldResult[]).map((k) => (
              <SelectItem key={k} value={k}>{RESULT_LABELS[k]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Type Filter */}
        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[110px]">
            <SelectValue placeholder="Type">
              {typeFilter && typeFilter !== "all" ? TYPE_LABELS[typeFilter as CustomerType] : "Type"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Type</SelectItem>
            {(Object.keys(TYPE_LABELS) as CustomerType[]).map((k) => (
              <SelectItem key={k} value={k}>{TYPE_LABELS[k]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Priority Filter */}
        <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[110px]">
            <SelectValue placeholder="Priority">
              {priorityFilter && priorityFilter !== "all" ? PRIORITY_LABELS[priorityFilter as Priority] : "Priority"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Priority</SelectItem>
            {(Object.keys(PRIORITY_LABELS) as Priority[]).map((k) => (
              <SelectItem key={k} value={k}>{PRIORITY_LABELS[k]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Remarks Filter */}
        <Select value={remarksFilter} onValueChange={(v) => setRemarksFilter(v || "all")}>
          <SelectTrigger className="w-full lg:flex-1 lg:min-w-[110px]">
            <SelectValue placeholder="Remarks">
              {remarksFilter && remarksFilter !== "all" ? remarksFilter : "Remarks"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Remarks</SelectItem>
            <SelectItem value="__blank__">Blank</SelectItem>
            <SelectItem value="Block">Block</SelectItem>
            <SelectItem value="ខូច">ខូច</SelectItem>
            <SelectItem value=" អាខោនដដែល"> អាខោនដដែល</SelectItem>
          </SelectContent>
        </Select>

        </div>
      </div>

      {/* Spreadsheet */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
        <Spreadsheet
          data={paginatedDisplayCustomers}
          columns={columns}
          onUpdate={handleUpdate}
          onAdd={handleAdd}
          onAddEmpty={handleAddEmpty}
          onDelete={handleDelete}
          onExport={handleExport}
          highlightRowIds={justChangedIds}
          search={search}
          onSearch={setSearch}
          searchPlaceholder="Search..."
          toolbarActions={
            <span className="flex items-center gap-1.5">
              <Button
                variant={accountIdFilter.length > 0 ? "default" : "outline"}
                size="sm"
                onClick={() => setShowAccountIdFilterModal(true)}
                className={accountIdFilter.length > 0 ? "bg-[#2563EB] hover:bg-[#6535C8] rounded-lg" : "rounded-lg"}
              >
                By AccountID {accountIdFilter.length > 0 && `(${accountIdFilter.length})`}
              </Button>
              {accountIdFilter.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAccountIdFilter([])}
                  className="text-red-500 hover:text-red-600 hover:bg-[#FFF0F0] rounded-lg"
                >
                  Clear
                </Button>
              )}
            </span>
          }
          isLoading={isLoading}
          emptyMessage="No customers found!"
        />
      </div>

      {/* Pagination */}
      {totalCustomers > pageSize && (
        <div className="flex items-center justify-between bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-3">
          <div className="text-sm text-[#5A6072]">
            Showing {((currentPage - 1) * pageSize) + 1} to {Math.min(currentPage * pageSize, totalCustomers)} of {totalCustomers} customers
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className="px-3 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-sm"
            >
              First
            </button>
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-sm"
            >
              Previous
            </button>
            <span className="px-3 py-1 text-sm">
              Page {currentPage} of {Math.ceil(totalCustomers / pageSize)}
            </span>
            <button
              onClick={() => setCurrentPage((p) => p + 1)}
              disabled={currentPage >= Math.ceil(totalCustomers / pageSize)}
              className="px-3 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-sm"
            >
              Next
            </button>
            <button
              onClick={() => setCurrentPage(Math.ceil(totalCustomers / pageSize))}
              disabled={currentPage >= Math.ceil(totalCustomers / pageSize)}
              className="px-3 py-1 rounded bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-sm"
            >
              Last
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
