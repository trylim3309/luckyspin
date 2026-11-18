"use client";

import { useState, useEffect } from "react";
import {
  Group,
  Search,
  Loader2,
  Plus,
  Users,
  Link,
  UserPlus,
  X,
  RefreshCw,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  groupsApi,
  TelegramGroup,
  telegramApi,
  TelegramAccount,
  leadsApi,
  Lead,
} from "@/lib/api";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// Group photo convention shared with Source Groups:
// uploads/groups/g_<telegram_group_id>.jpg served via /api/files/**.
const groupPhotoUrl = (telegramGroupId: number | null) =>
  telegramGroupId ? `${API_URL}/api/files/groups/g_${telegramGroupId}.jpg` : undefined;

/**
 * The API stores one row per (account, group), so a group several accounts
 * are in appears multiple times. Merge rows by the real Telegram group id
 * so each group renders once, with all viewing accounts listed.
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

export default function CompanyGroupsPage() {
  const [groups, setGroups] = useState<MergedGroup[]>([]);
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [addingMembers, setAddingMembers] = useState(false);
  const { toast } = useToast();

  // Track which initial calls have completed
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [leadsLoaded, setLeadsLoaded] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");

  // Dialog states
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showAddMembersDialog, setShowAddMembersDialog] = useState<string | null>(null);
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [showJoinDialog, setShowJoinDialog] = useState(false);
  const [joiningAccountId, setJoiningAccountId] = useState<string>("");

  // Add Members dialog states
  const [leadsSearchTerm, setLeadsSearchTerm] = useState("");
  const [leadsPage, setLeadsPage] = useState(1);
  const [leadsHasMore, setLeadsHasMore] = useState(true);
  const [loadingMoreLeads, setLoadingMoreLeads] = useState(false);
  const [existingMemberIds, setExistingMemberIds] = useState<Set<string>>(new Set());
  const [refreshingGroupId, setRefreshingGroupId] = useState<string | null>(null);
  const [addingMembersAccountId, setAddingMembersAccountId] = useState<string>("");

  // Form states
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDescription, setNewGroupDescription] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);
  const [inviteLink, setInviteLink] = useState("");
  const [joiningGroupName, setJoiningGroupName] = useState("");
  const [joiningGroupUsername, setJoiningGroupUsername] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    fetchGroups();
    fetchAccounts();
    fetchLeads();
  }, []);

  useEffect(() => {
    if (groupsLoaded && accountsLoaded && leadsLoaded) {
      setLoading(false);
    }
  }, [groupsLoaded, accountsLoaded, leadsLoaded]);

  const fetchGroups = async () => {
    try {
      // Fetch only company-owned groups
      const response = await groupsApi.listCompanyGroups(1, 100);
      setGroups(mergeDuplicateGroups(response.data.items || []));
    } catch (error) {
      console.error("Failed to fetch groups:", error);
    } finally {
      setGroupsLoaded(true);
    }
  };

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      const activeAccounts = (response.data.items || []).filter(
        (acc: TelegramAccount) => acc.status === "active"
      );
      setAccounts(activeAccounts);
      if (activeAccounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(activeAccounts[0].id);
      }
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    } finally {
      setAccountsLoaded(true);
    }
  };

  const fetchLeads = async (page = 1, search = "") => {
    try {
      const response = await leadsApi.list({
        page,
        page_size: 50,
        search: search || undefined,
        // While the Add Members dialog is open, hide leads that already
        // joined this group — only addable leads should be listed.
        exclude_group_id: showAddMembersDialog || undefined,
      });
      const items = response.data.items || [];
      if (page === 1) {
        setLeads(items);
      } else {
        setLeads(prev => [...prev, ...items]);
      }
      setLeadsHasMore(items.length === 50);
      setLeadsPage(page);
    } catch (error) {
      console.error("Failed to fetch leads:", error);
    } finally {
      setLeadsLoaded(true);
    }
  };

  const handleLoadMoreLeads = async () => {
    if (loadingMoreLeads || !leadsHasMore) return;
    setLoadingMoreLeads(true);
    await fetchLeads(leadsPage + 1, leadsSearchTerm);
    setLoadingMoreLeads(false);
  };

  const handleSearchLeads = async (search: string) => {
    setLeadsSearchTerm(search);
    setLeadsPage(1);
    await fetchLeads(1, search);
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim() || !selectedAccountId) return;

    setCreatingGroup(true);
    try {
      const response = await groupsApi.createGroup({
        account_id: selectedAccountId,
        name: newGroupName,
        description: newGroupDescription || undefined,
      });
      if (response.data.success) {
        toast({ title: "Success", description: "Group created successfully!" });
        setShowCreateDialog(false);
        setNewGroupName("");
        setNewGroupDescription("");
        fetchGroups();
      } else {
        toast({ title: "Error", description: response.data.message || "Failed to create group", variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to create group", variant: "destructive" });
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleAddMembers = async () => {
    if (!showAddMembersDialog || selectedLeads.length === 0) return;

    setAddingMembers(true);
    try {
      const response = await groupsApi.addMembers(showAddMembersDialog, selectedLeads, addingMembersAccountId || undefined);
      const added = response.data.added || 0;
      const failed = response.data.failed || 0;
      const alreadyMemberCount = response.data.already_member_count || 0;
      const errors = response.data.errors || [];

      if (added > 0 && failed === 0) {
        const msg = alreadyMemberCount > 0
          ? `Successfully added ${added} members (${alreadyMemberCount} already in group)`
          : `Successfully added ${added} members to group`;
        toast({ title: "Success", description: msg });
        setShowAddMembersDialog(null);
        setSelectedLeads([]);
        fetchGroups();
      } else if (added > 0 && failed > 0) {
        toast({
          title: "Partial success",
          description: `Added ${added} members, ${failed} failed${errors.length > 0 ? `: ${errors.slice(0, 2).join(', ')}` : ''}`,
          variant: "destructive"
        });
        setShowAddMembersDialog(null);
        setSelectedLeads([]);
        fetchGroups();
      } else {
        // Check if all failed due to being already a member or user not found
        const alreadyMemberErrors = errors.filter((e: string) =>
          e?.toLowerCase().includes('already') || e?.toLowerCase().includes('user not found')
        );
        if (alreadyMemberErrors.length > 0) {
          toast({
            title: "Members already in group",
            description: "Some selected leads are already members of this group",
            variant: "destructive"
          });
        } else {
          toast({
            title: "Failed to add members",
            description: errors.length > 0 ? errors.slice(0, 2).join(', ') : "The importing account needs admin privileges.",
            variant: "destructive"
          });
        }
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to add members", variant: "destructive" });
    } finally {
      setAddingMembers(false);
    }
  };

  // Show all leads - backend handles already-member errors from Telegram
  const availableLeads = leads;

  const handleGenerateLink = (group: TelegramGroup) => {
    if (group.username) {
      setInviteLink(`https://t.me/${group.username}`);
      setShowInviteDialog(true);
    } else {
      // Private groups have no shareable t.me/<username>; an invite hash can
      // only be exported from Telegram itself (Group Info → Share Link).
      toast({
        title: "No public link",
        description: 'This group is private. Copy the invite link in Telegram: Group Info \u2192 Share Link.',
      });
    }
  };

  const handleJoinGroup = (group: TelegramGroup) => {
    setJoiningGroupName(group.name);
    setJoiningGroupUsername(group.username || "");
    setJoiningAccountId(""); // Clear so user can select
    setShowJoinDialog(true);
  };

  const handleRefreshMemberCount = async (group: TelegramGroup) => {
    setRefreshingGroupId(group.id);
    try {
      const response = await groupsApi.refreshMemberCount(group.id);
      if (response.data.success) {
        setGroups(prev => prev.map(g =>
          g.id === group.id
            ? { ...g, member_count: response.data.member_count }
            : g
        ));
        toast({ title: "Updated", description: `Member count: ${response.data.member_count}` });
      } else {
        toast({ title: "Error", description: response.data.detail || response.data.message || "Failed to refresh", variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to refresh member count", variant: "destructive" });
    } finally {
      setRefreshingGroupId(null);
    }
  };

  const handleConfirmJoin = async () => {
    if (!joiningAccountId) return;

    setJoining(true);
    try {
      let response;
      if (joiningGroupUsername) {
        // Join by username (no invite link needed)
        response = await groupsApi.joinByUsername(joiningAccountId, joiningGroupUsername);
      } else {
        // Join by invite link (for private groups)
        response = await groupsApi.joinByLink(joiningAccountId, inviteLink);
      }
      if (response.data.success) {
        toast({ title: "Success", description: `Successfully joined ${joiningGroupName || joiningGroupUsername}!` });
        setShowJoinDialog(false);
        fetchGroups(); // Refresh to show updated member count
      } else {
        toast({ title: "Error", description: response.data.message || "Failed to join", variant: "destructive" });
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to join group", variant: "destructive" });
    } finally {
      setJoining(false);
    }
  };

  const filteredGroups = groups.filter((group) =>
    group.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (group.username && group.username.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const toggleLeadSelection = (leadId: string) => {
    setSelectedLeads((prev) =>
      prev.includes(leadId)
        ? prev.filter((id) => id !== leadId)
        : [...prev, leadId]
    );
  };

  const activeAccounts = accounts.filter((a) => a.status === "active" && a.can_manage_groups);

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
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-violet-700 shadow-card">
            <Group className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Company Groups</h1>
            <p className="text-text-secondary">
              {filteredGroups.length} group{filteredGroups.length !== 1 ? "s" : ""}
              {(() => {
                const totalMembers = filteredGroups.reduce((sum, g) => sum + (g.member_count || 0), 0);
                return totalMembers > 0 ? ` · ${totalMembers.toLocaleString()} total members` : "";
              })()}
            </p>
          </div>
        </div>
        <Button
          onClick={() => setShowCreateDialog(true)}
          className="shadow-card transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          <Plus className="h-4 w-4 mr-2" />
          Create Group
        </Button>
      </div>

      {/* Groups Table */}
      <Card className="overflow-hidden border-border/60 shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Group className="h-5 w-5 text-primary" />
            Company Groups ({filteredGroups.length})
          </CardTitle>
          <CardDescription className="mt-1.5">
            Groups designated as destinations for inviting leads
          </CardDescription>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="relative max-w-sm flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
              <Input
                placeholder="Search groups..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filteredGroups.length === 0 ? (
            <div className="m-2 rounded-xl border border-dashed border-border py-14 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-200">
                <Group className="h-6 w-6 text-text-secondary" />
              </div>
              <h3 className="mb-1 text-lg font-medium text-text-primary">No company groups</h3>
              <p className="mb-5 text-text-secondary">
                Create a new group, or mark your own groups in Source Groups
                via the ⋮ menu → "Mark as Company Group".
              </p>
              <Button onClick={() => setShowCreateDialog(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Create Group
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-surface-100/60">
                <TableRow className="hover:bg-transparent border-border/60">
                  <TableHead className="h-10 px-4 text-xs font-semibold uppercase tracking-wider text-text-secondary">Group</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Username</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Type</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Members</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Last Fetched</TableHead>
                  <TableHead className="h-10 w-[240px] pr-4"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredGroups.map((group) => (
                  <TableRow key={group.id} className="border-border/40">
                    <TableCell className="py-3.5 pl-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-border/60">
                          <AvatarImage
                            src={groupPhotoUrl(group.telegram_group_id)}
                            alt={group.name}
                          />
                          <AvatarFallback className="rounded-lg bg-violet-100 text-violet-700 text-xs font-semibold">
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
                      </div>
                    </TableCell>
                    <TableCell className="py-3.5 text-sm">
                      {group.username ? (
                        <a
                          href={`https://t.me/${group.username}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block max-w-[140px] truncate align-middle text-primary/90 hover:text-primary"
                        >
                          @{group.username}
                        </a>
                      ) : (
                        <span className="text-text-secondary/50">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3.5">
                      <span className="whitespace-nowrap rounded-full bg-surface-200 px-2.5 py-1 text-xs font-medium text-text-secondary">
                        {group.type === "supergroup" ? "Supergroup" : group.type === "channel" ? "Channel" : "Group"}
                      </span>
                    </TableCell>
                    <TableCell className="py-3.5">
                      <div className="flex items-center gap-1.5 whitespace-nowrap text-sm font-medium tabular-nums text-text-primary">
                        <Users className="h-3.5 w-3.5 text-text-secondary" />
                        {group.member_count != null ? group.member_count.toLocaleString() : "—"}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 rounded-full text-text-secondary hover:bg-surface-200 hover:text-text-primary"
                          onClick={() => handleRefreshMemberCount(group)}
                          disabled={refreshingGroupId === group.id}
                          title="Refresh member count"
                        >
                          <RefreshCw className={`h-3 w-3 ${refreshingGroupId === group.id ? "animate-spin" : ""}`} />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className="py-3.5">
                      <span className="whitespace-nowrap text-xs text-text-secondary">
                        {group.last_fetched_at
                          ? new Date(group.last_fetched_at).toLocaleDateString("en-GB", {
                              day: "numeric",
                              month: "short",
                              year: "2-digit",
                            })
                          : "Never"}
                      </span>
                    </TableCell>
                    <TableCell className="py-3.5 pr-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleGenerateLink(group)}
                          className="h-8 rounded-full bg-surface-200 px-3 text-xs font-medium text-text-primary hover:bg-surface-300"
                        >
                          <Link className="h-3.5 w-3.5 mr-1.5" />
                          Link
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleJoinGroup(group)}
                          className="h-8 rounded-full bg-surface-200 px-3 text-xs font-medium text-text-primary hover:bg-surface-300"
                        >
                          <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                          Join
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setShowAddMembersDialog(group.id);
                            setAddingMembersAccountId(group.telegram_account_id); // Default to group's original account
                            setExistingMemberIds(new Set());
                          }}
                          className="h-8 rounded-full bg-primary-50 px-3 text-xs font-medium text-primary hover:bg-primary-100"
                        >
                          <Users className="h-3.5 w-3.5 mr-1.5" />
                          Add
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create Group Dialog */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Group</DialogTitle>
            <DialogDescription>
              Create a new Telegram group for inviting leads
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Telegram Account</label>
              <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name} (@{account.username || account.phone_masked})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Group Name</label>
              <Input
                placeholder="My Company Group"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description (optional)</label>
              <Input
                placeholder="Group description..."
                value={newGroupDescription}
                onChange={(e) => setNewGroupDescription(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateGroup} disabled={creatingGroup || !newGroupName.trim()}>
              {creatingGroup ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating...
                </>
              ) : (
                "Create Group"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Members Dialog */}
      <Dialog open={!!showAddMembersDialog} onOpenChange={() => {
        setShowAddMembersDialog(null);
        setSelectedLeads([]);
        setLeadsSearchTerm("");
        setLeadsPage(1);
        setLeadsHasMore(true);
        setExistingMemberIds(new Set());
      }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add Members to Group</DialogTitle>
            <DialogDescription>
              Select leads to add to this group ({selectedLeads.length} selected)
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {/* Account selector for adding members */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Add using account</label>
              <Select value={addingMembersAccountId} onValueChange={setAddingMembersAccountId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name} (@{account.username || account.phone_masked})
                      {account.flood_wait_until && new Date(account.flood_wait_until) > new Date() && (
                        <span className="text-red-500 ml-2"> (Flood wait)</span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {addingMembersAccountId && (() => {
                const acc = activeAccounts.find(a => a.id === addingMembersAccountId);
                if (acc?.flood_wait_until && new Date(acc.flood_wait_until) > new Date()) {
                  const waitTime = Math.ceil((new Date(acc.flood_wait_until).getTime() - Date.now()) / 1000 / 60);
                  return (
                    <p className="text-xs text-red-500">
                      This account is rate-limited. Available in ~{waitTime} minutes.
                    </p>
                  );
                }
                return null;
              })()}
            </div>
            <Input
              placeholder="Search leads by name, username, or phone..."
              value={leadsSearchTerm}
              onChange={(e) => handleSearchLeads(e.target.value)}
            />
            <div className="max-h-64 overflow-y-auto border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]">
                      <input
                        type="checkbox"
                        checked={availableLeads.length > 0 && selectedLeads.length === availableLeads.length}
                        onChange={() => {
                          if (selectedLeads.length === availableLeads.length) {
                            setSelectedLeads([]);
                          } else {
                            setSelectedLeads(availableLeads.map(l => l.id));
                          }
                        }}
                        className="rounded"
                      />
                    </TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Username</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Imported By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {availableLeads.map((lead) => (
                    <TableRow
                      key={lead.id}
                      className={selectedLeads.includes(lead.id) ? "bg-primary/10" : ""}
                    >
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={selectedLeads.includes(lead.id)}
                          onChange={() => toggleLeadSelection(lead.id)}
                          className="rounded"
                        />
                      </TableCell>
                      <TableCell>
                        {lead.first_name} {lead.last_name}
                      </TableCell>
                      <TableCell>
                        {lead.username ? (
                          <span className="text-primary">@{lead.username}</span>
                        ) : (
                          <span className="text-text-secondary">-</span>
                        )}
                      </TableCell>
                      <TableCell>{lead.phone || "-"}</TableCell>
                      <TableCell>
                        {lead.telegram_account_id ? (
                          (() => {
                            const acc = accounts.find(a => a.id === lead.telegram_account_id);
                            return acc ? acc.name : "Unknown";
                          })()
                        ) : (
                          <span className="text-text-secondary">-</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {availableLeads.length === 0 && !loadingMoreLeads && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-4 text-text-secondary">
                        No leads available to add
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            {leadsHasMore && (
              <div className="flex justify-center">
                <Button
                  variant="outline"
                  onClick={handleLoadMoreLeads}
                  disabled={loadingMoreLeads}
                >
                  {loadingMoreLeads ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Loading...
                    </>
                  ) : (
                    "Load More"
                  )}
                </Button>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowAddMembersDialog(null);
              setSelectedLeads([]);
            }}>
              Cancel
            </Button>
            <Button onClick={handleAddMembers} disabled={addingMembers || selectedLeads.length === 0}>
              {addingMembers ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                `Add ${selectedLeads.length} Members`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite Link Dialog */}
      <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Group Invite Link</DialogTitle>
            <DialogDescription>
              Share this link to invite people to the group
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-3 bg-surface-100 rounded-lg break-all">
              <code className="text-sm">{inviteLink}</code>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(inviteLink);
                toast({ title: "Copied", description: "Link copied to clipboard!" });
              }}
            >
              Copy Link
            </Button>
            <Button onClick={() => setShowInviteDialog(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Join Group Dialog */}
      <Dialog open={showJoinDialog} onOpenChange={setShowJoinDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join Group</DialogTitle>
            <DialogDescription>
              Select an account to join this group. The account must be an admin of the group to add members.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-3 bg-surface-100 rounded-lg">
              <p className="text-sm"><strong>Group:</strong> {joiningGroupName}</p>
              {joiningGroupUsername && (
                <p className="text-sm text-text-secondary">@{joiningGroupUsername}</p>
              )}
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Telegram Account</label>
              <Select value={joiningAccountId} onValueChange={setJoiningAccountId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select account to join with" />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name} (@{account.username || account.phone_masked})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!joiningGroupUsername && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Invite Link</label>
                <Input
                  placeholder="Paste invite link here (e.g. https://t.me/joinchat/...)"
                  value={inviteLink}
                  onChange={(e) => setInviteLink(e.target.value)}
                />
                <p className="text-xs text-text-secondary">
                  Get the invite link from the group in Telegram (Group Info → Share Link)
                </p>
              </div>
            )}
            {joiningAccountId && (
              <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm">
                <p className="text-yellow-800">
                  <strong>Note:</strong> The account "{accounts.find(a => a.id === joiningAccountId)?.name}" will join this group.
                  After joining, make sure this account is an admin of the group in Telegram itself.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowJoinDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmJoin} disabled={joining || !joiningAccountId || (!joiningGroupUsername && !inviteLink)}>
              {joining ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Joining...
                </>
              ) : (
                "Join Group"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
