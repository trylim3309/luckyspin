"use client";

import { useState, useEffect } from "react";
import {
  MessageSquare,
  Search,
  RefreshCw,
  Download,
  Users,
  Loader2,
  MoreVertical,
  Trash2,
  Edit,
  UserPlus,
  CircleCheck,
  Lock,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { groupsApi, TelegramGroup, telegramApi, TelegramAccount } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// Group photo path convention from the backend load job:
// uploads/groups/g_<telegram_group_id>.jpg served via /api/files/**.
// A 404 (group has no photo) makes Radix Avatar fall back to initials.
const groupPhotoUrl = (telegramGroupId: number | null) =>
  telegramGroupId ? `${API_URL}/api/files/groups/g_${telegramGroupId}.jpg` : undefined;

/**
 * The API stores one row per (account, group); a group joined by several
 * accounts appears multiple times. Merge by the real Telegram group id so
 * each group renders once with all viewing accounts listed. Importing can
 * still use any account via the import dialog's account selector.
 */
type MergedGroup = TelegramGroup & {
  account_names: string[];
  account_ids: string[];
};

function mergeDuplicateGroups(items: TelegramGroup[]): MergedGroup[] {
  const byTgId = new Map<number, MergedGroup>();
  let synthetic = -1; // for rows without a telegram id
  for (const g of items) {
    const key = g.telegram_group_id ?? synthetic--;
    const name = g.account_name || "Unknown";
    const existing = byTgId.get(key);
    if (existing) {
      if (!existing.account_names.includes(name)) {
        existing.account_names.push(name);
        existing.account_ids.push(g.telegram_account_id);
      }
      if (g.member_count && (!existing.member_count || g.member_count > existing.member_count)) {
        existing.member_count = g.member_count;
      }
      if (g.imported_count > existing.imported_count) {
        existing.imported_count = g.imported_count;
      }
      // Locked only when EVERY account that owns this group fails to import
      // from it — the import dialog can always pick another account.
      // (First-row-wins here would lie: showing Active while the row the
      // import actually uses is locked.)
      existing.members_hidden = !!existing.members_hidden && !!g.members_hidden;
      continue;
    }
    byTgId.set(key, {
      ...g,
      account_names: [name],
      account_ids: [g.telegram_account_id],
    });
  }
  return Array.from(byTgId.values());
}

export default function SourceGroupsPage() {
  const { toast } = useToast();
  const [groups, setGroups] = useState<MergedGroup[]>([]);
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingGroup, setLoadingGroups] = useState(false);
  const [importingGroupId, setImportingGroupId] = useState<string | null>(null);
  const [refreshingCounts, setRefreshingCounts] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [purposeFilter, setPurposeFilter] = useState<string>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [groupTab, setGroupTab] = useState<"open" | "locked">("open");
  const [tablePage, setTablePage] = useState(1);
  const TABLE_PAGE_SIZE = 20;
  const [showEditDialog, setShowEditDialog] = useState<string | null>(null);
  const [editPurpose, setEditPurpose] = useState<string>("source");
  const [showLoadDialog, setShowLoadDialog] = useState(false);
  // Preview counts fetched from Telegram when the Load dialog opens:
  // { accountId: { total_groups, new_groups, loading, error? } }
  const [previewCounts, setPreviewCounts] = useState<{
    id: string;
    total_groups: number;
    new_groups: number;
    loading: boolean;
    error?: string;
  }[]>([]);

  const fetchPreviewCounts = async () => {
    // Keep previously known numbers visible while re-checking in background
    // (stale-while-revalidate) so reopening the dialog is not jarring.
    const fresh = activeAccounts.filter((a) => !previewCounts.some((p) => p.id === a.id));
    if (fresh.length > 0) {
      setPreviewCounts((prev) => [
        ...prev,
        ...fresh.map((a) => ({
          id: a.id,
          total_groups: 0,
          new_groups: 0,
          loading: true,
        })),
      ]);
    }
    await Promise.all(
      activeAccounts.map(async (a) => {
        try {
          const response = await groupsApi.previewAccountGroups(a.id);
          const d = response.data || {};
          setPreviewCounts((prev) =>
            prev.map((p) =>
              p.id === a.id
                ? {
                    ...p,
                    loading: false,
                    total_groups: d.total_groups ?? 0,
                    new_groups: d.new_groups ?? 0,
                    error: d.success === false ? d.message : undefined,
                  }
                : p
            )
          );
        } catch (error: any) {
          setPreviewCounts((prev) =>
            prev.map((p) =>
              p.id === a.id
                ? {
                    ...p,
                    loading: false,
                    error: error.response?.data?.detail || "Preview failed",
                  }
                : p
            )
          );
        }
      })
    );
  };

  // Import dialog state
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [selectedGroupForImport, setSelectedGroupForImport] = useState<MergedGroup | null>(null);
  const [importAccountId, setImportAccountId] = useState<string>("");

  // View group dialog state
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [selectedGroupForView, setSelectedGroupForView] = useState<MergedGroup | null>(null);
  const [refreshingGroup, setRefreshingGroup] = useState(false);

  // Join group dialog state
  const [showJoinDialog, setShowJoinDialog] = useState(false);
  const [selectedGroupForJoin, setSelectedGroupForJoin] = useState<TelegramGroup | null>(null);
  const [joinAccountId, setJoinAccountId] = useState<string>("");
  const [joiningGroup, setJoiningGroup] = useState(false);

  useEffect(() => {
    fetchGroups();
    fetchAccounts();
  }, [purposeFilter, accountFilter]);

  const fetchGroups = async () => {
    try {
      // Fetch all pages so search/filter/export always work on the full set
      const all: TelegramGroup[] = [];
      const pageSize = 100;
      for (let page = 1; page <= 10; page++) {
        const response = await groupsApi.list(page, pageSize, purposeFilter === "all" ? undefined : purposeFilter);
        const items: TelegramGroup[] = response.data.items || [];
        all.push(...items);
        if (all.length >= (response.data.total || 0)) break;
      }
      setGroups(mergeDuplicateGroups(all));
    } catch (error) {
      console.error("Failed to fetch groups:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      const items = response.data.items || [];
      setAccounts(items);
      const active = items.filter((a: TelegramAccount) => a.status === "active");
      if (active.length > 0 && !selectedAccountId) {
        setSelectedAccountId(active[0].id);
      }
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    }
  };

  const handleLoadGroups = async (accountId: string) => {
    setLoadingGroups(true);
    try {
      const response = await groupsApi.loadFromAccount(accountId);
      toast({ title: response.data.success ? "Success" : "Info", description: response.data.message });
      fetchGroups();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to load groups", variant: "destructive" });
    } finally {
      setLoadingGroups(false);
    }
  };

  // Re-checks every group via the active accounts: refills the Members
  // column AND re-runs the Active/Locked probe, so both columns get
  // corrected in one pass. (force=true — a count-only pass would skip
  // groups that already show a number and never refresh their status.)
  const handleRefreshCounts = async () => {
    setRefreshingCounts(true);
    try {
      const response = await groupsApi.refreshMemberCounts(true);
      const d = response.data;
      toast({
        title: d.success ? "Groups refreshed" : "Refresh stopped",
        description: d.message,
        variant: d.success ? "default" : "destructive",
      });
      fetchGroups();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.detail || "Failed to refresh member counts",
        variant: "destructive",
      });
    } finally {
      setRefreshingCounts(false);
    }
  };

  const handleImportMembers = async (groupId: string, accountId?: string) => {
    setImportingGroupId(groupId);
    try {
      const response = await groupsApi.importMembers(groupId, accountId);
      if (response.data.members_hidden) {
        toast({
          title: "🔒 Group locked — import impossible",
          description:
            "This group's admin hides its member list from Telegram. Use another source group.",
          variant: "destructive"
        });
      } else if (response.data.success) {
        toast({ title: "Success", description: response.data.message });
      } else {
        toast({
          title: "Import failed",
          description: response.data.message,
          variant: "destructive"
        });
      }
      fetchGroups();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to import members", variant: "destructive" });
    } finally {
      setImportingGroupId(null);
    }
  };

  const openImportDialog = (group: MergedGroup) => {
    setSelectedGroupForImport(group);
    setImportAccountId(group.telegram_account_id); // Pre-select the account that loaded this group
    setShowImportDialog(true);
  };

  const confirmImport = async () => {
    if (!selectedGroupForImport) return;
    const selectedAccount = accounts.find(a => a.id === importAccountId);
    toast({
      title: "Importing...",
      description: `Using account: ${selectedAccount?.name || importAccountId}`
    });
    setShowImportDialog(false);
    await handleImportMembers(selectedGroupForImport.id, importAccountId || undefined);
    setSelectedGroupForImport(null);
  };

  const openJoinDialog = (group: TelegramGroup) => {
    setSelectedGroupForJoin(group);
    setJoinAccountId(selectedAccountId); // Pre-select the currently selected account
    setShowJoinDialog(true);
  };

  const confirmJoinGroup = async () => {
    if (!selectedGroupForJoin || !joinAccountId) return;

    setJoiningGroup(true);
    try {
      let response;
      if (selectedGroupForJoin.username) {
        // Join by username (public group)
        response = await groupsApi.joinByUsername(joinAccountId, selectedGroupForJoin.username);
      } else {
        // For private groups, show error - need invite link
        toast({
          title: "Cannot join",
          description: "Private groups require an invite link to join.",
          variant: "destructive"
        });
        setShowJoinDialog(false);
        return;
      }

      if (response.data.success) {
        toast({ title: "Success", description: `Account joined ${selectedGroupForJoin.name}!` });
      } else {
        toast({ title: "Error", description: response.data.message || "Failed to join group", variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to join group", variant: "destructive" });
    } finally {
      setJoiningGroup(false);
      setShowJoinDialog(false);
    }
  };

  const openViewDialog = (group: MergedGroup) => {
    setSelectedGroupForView(group);
    setShowViewDialog(true);
  };

  const handleRefreshGroupInfo = async () => {
    if (!selectedGroupForView) return;
    setRefreshingGroup(true);
    try {
      const response = await groupsApi.refreshGroupInfo(selectedGroupForView.id);
      if (response.data.success) {
        toast({ title: "Success", description: response.data.message });
        // Update the view dialog with new data
        setSelectedGroupForView({
          ...selectedGroupForView,
          username: response.data.username,
          member_count: response.data.member_count
        });
        fetchGroups();
      } else {
        toast({ title: "Error", description: response.data.message, variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to refresh", variant: "destructive" });
    } finally {
      setRefreshingGroup(false);
    }
  };

  const handleUpdatePurpose = async (groupId: string) => {
    try {
      await groupsApi.update(groupId, { purpose: editPurpose });
      toast({ title: "Success", description: "Group updated" });
      setShowEditDialog(null);
      fetchGroups();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to update group", variant: "destructive" });
    }
  };

  const handleDelete = async (groupId: string) => {
    if (!confirm("Are you sure you want to delete this group?")) return;
    try {
      await groupsApi.delete(groupId);
      toast({ title: "Deleted", description: "Group deleted successfully" });
      fetchGroups();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to delete group", variant: "destructive" });
    }
  };

  const handleMarkAsCompanyGroup = async (groupId: string) => {
    try {
      await groupsApi.update(groupId, { company_owned: true });
      toast({ title: "Success", description: "Group marked as company group!" });
      fetchGroups();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to mark as company group", variant: "destructive" });
    }
  };

  const getPurposeBadge = (purpose: string) => {
    const p: Record<string, { label: string; dot: string; bg: string; text: string }> = {
      source: {
        label: "Source",
        dot: "bg-blue-500",
        bg: "bg-blue-50",
        text: "text-blue-700",
      },
      destination: {
        label: "Destination",
        dot: "bg-violet-500",
        bg: "bg-violet-50",
        text: "text-violet-700",
      },
      both: {
        label: "Both",
        dot: "bg-amber-500",
        bg: "bg-amber-50",
        text: "text-amber-700",
      },
    };
    const pill = p[purpose] || {
      label: purpose,
      dot: "bg-gray-300",
      bg: "bg-gray-50",
      text: "text-gray-500",
    };
    return (
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${pill.bg} ${pill.text}`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${pill.dot}`} />
        {pill.label}
      </span>
    );
  };

  // Share of a group's members already imported, 0..1
  const importedRatio = (g: MergedGroup) => {
    if (!g.member_count || g.member_count <= 0) return 0;
    return Math.min(1, g.imported_count / g.member_count);
  };

  const getTypeBadge = (type: string) => {
    const label =
      type === "supergroup" ? "Supergroup" : type === "channel" ? "Channel" : "Group";
    return (
      <span className="whitespace-nowrap rounded-full bg-surface-200 px-2.5 py-1 text-xs font-medium text-text-secondary">
        {label}
      </span>
    );
  };

  const filteredGroups = groups.filter((group) => {
    const matchesSearch = group.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (group.username && group.username.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesAccount = accountFilter === "all" || group.account_ids.includes(accountFilter);
    const matchesTab = groupTab === "locked" ? !!group.members_hidden : !group.members_hidden;
    return matchesSearch && matchesAccount && matchesTab;
  });
  const openCount = groups.filter((g) => !g.members_hidden).length;
  const lockedCount = groups.filter((g) => g.members_hidden).length;
  const totalVisibleMembers = groups
    .filter((g) => !g.members_hidden)
    .reduce((sum, g) => sum + (g.member_count || 0), 0);
  const totalTablePages = Math.max(1, Math.ceil(filteredGroups.length / TABLE_PAGE_SIZE));
  const safeTablePage = Math.min(tablePage, totalTablePages);
  const pagedGroups = filteredGroups.slice(
    (safeTablePage - 1) * TABLE_PAGE_SIZE,
    safeTablePage * TABLE_PAGE_SIZE
  );

  const activeAccounts = accounts.filter((a) => a.status === "active");
  const groupsPerAccount = new Map<string, number>();
  for (const g of groups) {
    for (const accId of g.account_ids) {
      groupsPerAccount.set(accId, (groupsPerAccount.get(accId) || 0) + 1);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 shadow-card">
            <MessageSquare className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Source Groups</h1>
            <p className="text-text-secondary">
              Telegram groups used for importing members
              {groups.length > 0 && ` · ${groups.length} loaded`}
            </p>
          </div>
        </div>
        <Button
          onClick={handleRefreshCounts}
          disabled={refreshingCounts || loadingGroup || activeAccounts.length === 0}
          variant="outline"
          title="Re-read member counts and re-check Active/Locked status for every group via the active accounts (takes a couple of minutes)"
          className="shadow-card transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          {refreshingCounts ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Users className="h-4 w-4 mr-2" />
          )}
          Refresh Groups
        </Button>
        <Button
          onClick={() => {
            setShowLoadDialog(true);
            fetchPreviewCounts();
          }}
          disabled={loadingGroup || activeAccounts.length === 0}
          className="shadow-card transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          {loadingGroup ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-2" />
          )}
          Load Groups
        </Button>
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="border-border/60 shadow-card">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50">
              <MessageSquare className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold tabular-nums text-text-primary">{groups.length}</p>
              <p className="truncate text-xs text-text-secondary">Groups loaded</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/60 shadow-card">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-50">
              <CircleCheck className="h-5 w-5 text-green-600" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold tabular-nums text-text-primary">{openCount}</p>
              <p className="truncate text-xs text-text-secondary">Importable</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/60 shadow-card">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50">
              <Lock className="h-5 w-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold tabular-nums text-text-primary">{lockedCount}</p>
              <p className="truncate text-xs text-text-secondary">Locked</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/60 shadow-card">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-50">
              <Users className="h-5 w-5 text-violet-600" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold tabular-nums text-text-primary">
                {totalVisibleMembers.toLocaleString()}
              </p>
              <p className="truncate text-xs text-text-secondary">Members available</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Groups Table */}
      <Tabs value={groupTab} onValueChange={(v) => { setGroupTab(v as "open" | "locked"); setTablePage(1); }}>
      <Card className="overflow-hidden border-border/60 shadow-card">
        <CardHeader>
          <TabsList className="h-11 self-start rounded-full bg-surface-200 p-1">
            <TabsTrigger
              value="open"
              className="rounded-full px-4 data-[state=active]:bg-surface-50 data-[state=active]:shadow-subtle"
            >
              <CircleCheck className="mr-1.5 h-4 w-4 text-green-600" />
              Active ({openCount})
            </TabsTrigger>
            <TabsTrigger
              value="locked"
              className="rounded-full px-4 data-[state=active]:bg-surface-50 data-[state=active]:shadow-subtle"
            >
              <Lock className="mr-1.5 h-4 w-4 text-amber-600" />
              Locked ({lockedCount})
            </TabsTrigger>
          </TabsList>
          <CardTitle className="mt-3 flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" />
            Groups ({filteredGroups.length})
          </CardTitle>
          <CardDescription className="mt-1.5">
            {filteredGroups.length} group{filteredGroups.length !== 1 ? "s" : ""} available
          </CardDescription>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="relative max-w-sm flex-[2] min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
              <Input
                placeholder="Search groups..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setTablePage(1); }}
                className="pl-10"
              />
            </div>
            <Select value={purposeFilter} onValueChange={(v) => { setPurposeFilter(v); setTablePage(1); }}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Filter by purpose" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="source">Source</SelectItem>
                <SelectItem value="destination">Destination</SelectItem>
              </SelectContent>
            </Select>
            <Select value={accountFilter} onValueChange={(v) => { setAccountFilter(v); setTablePage(1); }}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by account" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Accounts</SelectItem>
                {activeAccounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {filteredGroups.length === 0 ? (
            <div className="m-2 rounded-xl border border-dashed border-border py-14 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-200">
                <MessageSquare className="h-6 w-6 text-text-secondary" />
              </div>
              <h3 className="mb-1 text-lg font-medium text-text-primary">No groups found</h3>
              <p className="text-text-secondary">
                {groupTab === "locked"
                  ? "No locked groups — every group you have is importable 🎉"
                  : 'Use "Load Groups" to fetch groups from your Telegram accounts.'}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-surface-100/60">
                <TableRow className="hover:bg-transparent border-border/60">
                  <TableHead className="h-10 px-4 text-xs font-semibold uppercase tracking-wider text-text-secondary">Group</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Username</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Type</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Purpose</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Members</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Imported</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Last Fetched</TableHead>
                  <TableHead className="h-10 w-[70px] pr-4"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedGroups.map((group) => (
                  <TableRow key={group.id} className="border-border/40 transition-colors">
                    <TableCell className="py-3.5 pl-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-border/60">
                          <AvatarImage
                            src={groupPhotoUrl(group.telegram_group_id)}
                            alt={group.name}
                          />
                          <AvatarFallback className="rounded-lg bg-primary/10 text-primary text-xs font-semibold">
                            {group.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="max-w-[240px] truncate font-medium text-text-primary" title={group.name}>
                            {group.name}
                          </p>
                          <p className="max-w-[240px] truncate text-xs text-text-secondary/80">
                            via {group.account_names.join(", ")}
                          </p>
                        </div>
                        {group.members_hidden && (
                          <Badge
                            className="shrink-0 gap-1 border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700"
                            title="Admin hides the member list — import impossible"
                          >
                            <Lock className="h-3 w-3" />
                            Locked
                          </Badge>
                        )}
                        {!group.members_hidden && (!group.imported_count || group.imported_count === 0) && (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-blue-200 bg-blue-50 text-xs text-blue-700"
                          >
                            New
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-3.5 text-sm">
                      {group.username ? (
                        <span className="text-primary/90 hover:text-primary">
                          <a
                            href={`https://t.me/${group.username}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block max-w-[140px] truncate align-middle"
                          >
                            @{group.username}
                          </a>
                        </span>
                      ) : (
                        <span className="text-text-secondary/50">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3.5">{getTypeBadge(group.type)}</TableCell>
                    <TableCell className="py-3.5">{getPurposeBadge(group.purpose)}</TableCell>
                    <TableCell className="py-3.5">
                      {group.member_count != null ? (
                        <div className="space-y-1.5">
                          <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-medium tabular-nums text-text-primary">
                            <Users className="h-3.5 w-3.5 text-text-secondary" />
                            {group.member_count.toLocaleString()}
                          </span>
                          <div className="h-1 w-24 overflow-hidden rounded-full bg-surface-200">
                            <div
                              className="h-1 rounded-full bg-primary transition-all"
                              style={{ width: `${Math.round(importedRatio(group) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-text-secondary/50">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3.5">
                      {group.imported_count > 0 ? (
                        <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-blue-700">
                          {group.imported_count.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-xs text-text-secondary/50">Not imported</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3.5">
                      {group.last_fetched_at ? (
                        <span className="whitespace-nowrap text-xs text-text-secondary">
                          {new Date(group.last_fetched_at).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "2-digit",
                          })}
                        </span>
                      ) : (
                        <span className="text-xs text-text-secondary/50">Never</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3.5 pr-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 rounded-full bg-primary-50 px-3 text-xs font-medium text-primary hover:bg-primary-100"
                          disabled={!!group.members_hidden || importingGroupId === group.id}
                          onClick={() => openImportDialog(group)}
                        >
                          {importingGroupId === group.id ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Import
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="rounded-full text-text-secondary hover:bg-surface-200 hover:text-text-primary"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => {
                              setShowEditDialog(group.id);
                              setEditPurpose(group.purpose);
                            }}
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Edit Purpose
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openViewDialog(group)}>
                            <MessageSquare className="h-4 w-4 mr-2" />
                            View Group
                          </DropdownMenuItem>
                          {!group.company_owned && (
                            <DropdownMenuItem
                              onClick={() => handleMarkAsCompanyGroup(group.id)}
                            >
                              <Users className="h-4 w-4 mr-2" />
                              Mark as Company Group
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={() => openJoinDialog(group)}
                          >
                            <UserPlus className="h-4 w-4 mr-2" />
                            Join Group
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => openImportDialog(group)}
                            disabled={importingGroupId === group.id || !!group.members_hidden}
                            className={group.members_hidden ? "text-text-secondary" : ""}
                          >
                            <UserPlus className="h-4 w-4 mr-2" />
                            {group.members_hidden
                              ? "🔒 Locked — import impossible"
                              : importingGroupId === group.id
                                ? "Importing..."
                                : "Import Members"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDelete(group.id)}
                            className="text-red-600"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {filteredGroups.length > TABLE_PAGE_SIZE && (
            <div className="mt-4 flex items-center justify-between border-t pt-4 text-sm">
              <span className="text-text-secondary tabular-nums">
                {(safeTablePage - 1) * TABLE_PAGE_SIZE + 1}–
                {Math.min(safeTablePage * TABLE_PAGE_SIZE, filteredGroups.length)} of{" "}
                {filteredGroups.length}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                  disabled={safeTablePage <= 1}
                >
                  Previous
                </Button>
                <span className="whitespace-nowrap tabular-nums px-1">
                  Page {safeTablePage} of {totalTablePages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setTablePage((p) => Math.min(totalTablePages, p + 1))}
                  disabled={safeTablePage >= totalTablePages}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      </Tabs>
      {/* Edit Purpose Dialog */}
      <Dialog open={!!showEditDialog} onOpenChange={() => setShowEditDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Group Purpose</DialogTitle>
            <DialogDescription>
              Set how this group will be used in your CRM
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Select value={editPurpose} onValueChange={setEditPurpose}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="source">Source - For importing members</SelectItem>
                <SelectItem value="destination">Destination - For inviting leads</SelectItem>
                <SelectItem value="both">Both - Import and invite</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(null)}>
              Cancel
            </Button>
            <Button onClick={() => showEditDialog && handleUpdatePurpose(showEditDialog)}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Load Groups Dialog */}
      <Dialog open={showLoadDialog} onOpenChange={setShowLoadDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Load Groups</DialogTitle>
            <DialogDescription>
              Pick a Telegram account. The number shows how many new groups are
              waiting to be loaded from it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {activeAccounts.map((account) => {
              const preview = previewCounts.find((p) => p.id === account.id);
              const loadedCount = groupsPerAccount.get(account.id) || 0;
              return (
                <button
                  key={account.id}
                  type="button"
                  onClick={() => setSelectedAccountId(account.id)}
                  className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                    selectedAccountId === account.id
                      ? "border-primary bg-primary/5"
                      : "hover:bg-muted/50"
                  }`}
                >
                  <Avatar className="h-9 w-9 shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                      {account.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-text-primary">{account.name}</p>
                    <p className="truncate text-xs text-text-secondary">
                      {preview?.loading
                        ? "Checking Telegram... (this can take up to 1 min the first time)"
                        : preview?.error
                          ? `⚠ ${preview.error}`
                          : `${loadedCount} group${loadedCount !== 1 ? "s" : ""} already in list`}
                    </p>
                  </div>
                  {preview?.loading ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-text-secondary" />
                  ) : preview && !preview.error ? (
                    preview.new_groups > 0 ? (
                      <Badge className="shrink-0 tabular-nums">
                        {preview.new_groups} to load
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0 text-text-secondary">
                        Nothing new
                      </Badge>
                    )
                  ) : (
                    <Badge variant="outline" className="shrink-0 text-text-secondary">
                      —
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLoadDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                setShowLoadDialog(false);
                if (selectedAccountId) await handleLoadGroups(selectedAccountId);
              }}
              disabled={loadingGroup || !selectedAccountId}
            >
              {loadingGroup ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              Load Groups
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Members Confirmation Dialog */}
      <Dialog open={showImportDialog} onOpenChange={(open) => {
        setShowImportDialog(open);
        if (!open) setSelectedGroupForImport(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import Members</DialogTitle>
            <DialogDescription>
              Choose which Telegram account to use for importing members from this group.
            </DialogDescription>
          </DialogHeader>
          {selectedGroupForImport && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-3">
                <p className="font-medium">{selectedGroupForImport.name}</p>
                <p className="text-sm text-text-secondary">
                  via {(selectedGroupForImport.account_names || [selectedGroupForImport.account_name || "Unknown"]).join(", ")}
                </p>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Import with account:</label>
                <Select value={importAccountId} onValueChange={setImportAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select account for import" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeAccounts.length === 0 ? (
                      <SelectItem value="" disabled>No active accounts</SelectItem>
                    ) : (
                      activeAccounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          <div className="flex items-center gap-2">
                            <span>{account.name}</span>
                            <span className="text-text-secondary text-xs">
                              ({account.username || account.phone_masked})
                            </span>
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs text-text-secondary">
                  The account must be a member of the group to import members.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowImportDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={confirmImport}
              disabled={!importAccountId || importingGroupId !== null}
            >
              {importingGroupId ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4 mr-2" />
              )}
              Import Members
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Join Group Dialog */}
      <Dialog open={showJoinDialog} onOpenChange={(open) => {
        setShowJoinDialog(open);
        if (!open) setSelectedGroupForJoin(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join Group</DialogTitle>
            <DialogDescription>
              Select an account to join this group. The account will be added as a member.
            </DialogDescription>
          </DialogHeader>
          {selectedGroupForJoin && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-3">
                <p className="font-medium">{selectedGroupForJoin.name}</p>
                <p className="text-sm text-text-secondary">
                  {selectedGroupForJoin.username
                    ? `Public group @${selectedGroupForJoin.username}`
                    : "Private group (no username)"}
                </p>
              </div>
              {selectedGroupForJoin.username && selectedGroupForJoin.username.trim() ? (
                <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3">
                  <p className="text-sm text-green-700 dark:text-green-400">
                    <strong>Public group:</strong> The account will be joined using the username.
                  </p>
                </div>
              ) : (
                <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
                  <p className="text-sm text-yellow-700 dark:text-yellow-400">
                    <strong>Private group:</strong> Joining requires the account to be invited with a valid invite link.
                  </p>
                </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium">Join with account:</label>
                <Select value={joinAccountId} onValueChange={setJoinAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select account to join with" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeAccounts.length === 0 ? (
                      <SelectItem value="" disabled>No active accounts</SelectItem>
                    ) : (
                      activeAccounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          <div className="flex items-center gap-2">
                            <span>{account.name}</span>
                            <span className="text-text-secondary text-xs">
                              ({account.username || account.phone_masked})
                            </span>
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowJoinDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={confirmJoinGroup}
              disabled={!joinAccountId || joiningGroup || !selectedGroupForJoin?.username}
            >
              {joiningGroup ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4 mr-2" />
              )}
              Join Group
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Group Dialog */}
      <Dialog open={showViewDialog} onOpenChange={(open) => {
        setShowViewDialog(open);
        if (!open) setSelectedGroupForView(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Group Details</DialogTitle>
          </DialogHeader>
          {selectedGroupForView && (
            <div className="space-y-4">
              <div className="flex items-start gap-4">
                <Avatar className="h-16 w-16">
                  <AvatarImage
                    src={groupPhotoUrl(selectedGroupForView.telegram_group_id)}
                    alt={selectedGroupForView.name}
                  />
                  <AvatarFallback className="bg-primary/10 text-primary text-xl">
                    {selectedGroupForView.name.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <h3 className="font-bold text-lg">{selectedGroupForView.name}</h3>
                  {selectedGroupForView.username ? (
                    <a
                      href={`https://t.me/${selectedGroupForView.username}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      @{selectedGroupForView.username}
                    </a>
                  ) : (
                    <p className="text-text-secondary text-sm">Private group</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Type</p>
                  <p className="font-medium">{getTypeBadge(selectedGroupForView.type)}</p>
                </div>
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Purpose</p>
                  <p className="font-medium">{getPurposeBadge(selectedGroupForView.purpose)}</p>
                </div>
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Members</p>
                  <p className="font-medium">{selectedGroupForView.member_count?.toLocaleString() || "Unknown"}</p>
                </div>
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Imported</p>
                  <p className="font-medium">{selectedGroupForView.imported_count.toLocaleString()}</p>
                </div>
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Loaded via</p>
                  <p className="font-medium">{(selectedGroupForView.account_names || [selectedGroupForView.account_name || "Unknown"]).join(", ")}</p>
                </div>
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Last Fetched</p>
                  <p className="font-medium">
                    {selectedGroupForView.last_fetched_at
                      ? new Date(selectedGroupForView.last_fetched_at).toLocaleString()
                      : "Never"}
                  </p>
                </div>
              </div>

              {selectedGroupForView.description && (
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-text-secondary text-xs mb-1">Description</p>
                  <p className="text-sm">{selectedGroupForView.description}</p>
                </div>
              )}

              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <span>Telegram ID:</span>
                <code className="bg-muted px-1 py-0.5 rounded">{selectedGroupForView.telegram_group_id}</code>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowViewDialog(false)}>
              Close
            </Button>
            <Button
              variant="outline"
              onClick={handleRefreshGroupInfo}
              disabled={refreshingGroup}
            >
              {refreshingGroup ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Refresh Info
            </Button>
            {selectedGroupForView?.username && (
              <Button onClick={() => window.open(`https://t.me/${selectedGroupForView.username}`, "_blank")}>
                <MessageSquare className="h-4 w-4 mr-2" />
                Open in Telegram
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
