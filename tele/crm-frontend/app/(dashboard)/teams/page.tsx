"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Group,
  Plus,
  Loader2,
  MoreVertical,
  Pencil,
  Trash2,
  Users,
  UserPlus,
  X,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { teamsApi, authApi, Team, StaffMember } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

export default function TeamsPage() {
  const { toast } = useToast();
  const [teams, setTeams] = useState<Team[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // add / edit dialog
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Team | null>(null);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");

  // delete dialog
  const [deleting, setDeleting] = useState<Team | null>(null);

  // assign members dialog
  const [assigning, setAssigning] = useState<Team | null>(null);
  const [memberPickerSearch, setMemberPickerSearch] = useState("");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [teamsRes, staffRes] = await Promise.all([
        teamsApi.list(),
        authApi.listStaff(1, 100),
      ]);
      setTeams(teamsRes.data.items || []);
      setStaff(staffRes.data.items || []);
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to load teams", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const unassigned = staff.filter((s) => !s.team_id);

  const handleSave = async () => {
    if (!formName.trim()) {
      toast({ title: "Name required", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await teamsApi.update(editing.id, {
          name: formName.trim(),
          description: formDescription || undefined,
        });
        toast({ title: "Team updated", description: formName.trim() });
      } else {
        await teamsApi.create({
          name: formName.trim(),
          description: formDescription || undefined,
        });
        toast({ title: "Team created", description: formName.trim() });
      }
      setShowForm(false);
      setEditing(null);
      setFormName("");
      setFormDescription("");
      loadAll();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to save team", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      const res = await teamsApi.delete(deleting.id);
      toast({
        title: "Team deleted",
        description: `${deleting.name} removed${res.data.unassigned_members ? ` — ${res.data.unassigned_members} member(s) unassigned` : ""}`,
      });
      setDeleting(null);
      loadAll();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to delete team", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const assign = async (teamId: string, staffId: string, staffName: string) => {
    try {
      await teamsApi.assignStaff(teamId, staffId);
      toast({ title: "Assigned", description: `${staffName} → team updated` });
      loadAll();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to assign", variant: "destructive" });
    }
  };

  const unassign = async (team: Team, member: Team["members"][number]) => {
    try {
      await teamsApi.unassignStaff(team.id, member.id);
      toast({ title: "Removed", description: `${member.full_name} left ${team.name}` });
      loadAll();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to unassign", variant: "destructive" });
    }
  };

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Teams</h1>
          <p className="text-sm text-text-secondary">
            {teams.length} team{teams.length !== 1 ? "s" : ""} ·{" "}
            {staff.filter((s) => s.team_id).length} of {staff.length} staff assigned
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setFormName("");
            setFormDescription("");
            setShowForm(true);
          }}
        >
          <Plus className="h-4 w-4 mr-2" />
          Add Team
        </Button>
      </div>

      {/* Teams Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center h-48">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : teams.length === 0 ? (
            <div className="flex flex-col items-center py-16">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-100">
                <Group className="h-7 w-7 text-text-secondary" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-text-primary">No teams yet</h3>
              <p className="mt-1 text-sm text-text-secondary">Create your first team to group staff.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-50/80 text-left">
                    <th className="h-10 px-4 text-xs font-semibold uppercase tracking-wider text-text-secondary">Team</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Members</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Created</th>
                    <th className="h-10 w-12 pr-4" />
                  </tr>
                </thead>
                <tbody>
                  {teams.map((team) => (
                    <TableRow key={team.id}>
                      <TableCell className="py-2.5 pl-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                            <Group className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-text-primary">{team.name}</p>
                            {team.description && (
                              <p className="truncate text-xs text-text-secondary max-w-[280px]">{team.description}</p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5">
                        {team.members.length === 0 ? (
                          <span className="text-xs text-text-secondary/60">No members</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <div className="flex -space-x-2">
                              {team.members.slice(0, 4).map((m) => (
                                <Avatar key={m.id} className="h-7 w-7 ring-2 ring-white">
                                  <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-semibold">
                                    {m.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() || m.username[0].toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                              ))}
                            </div>
                            <span className="text-xs font-medium tabular-nums text-text-secondary">
                              {team.member_count}
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-2.5">
                        <span className="whitespace-nowrap text-xs text-text-secondary">{fmtDate(team.created_at)}</span>
                      </TableCell>
                      <TableCell className="py-2.5 pr-4">
                        <div className="flex justify-end">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => {
                                  setEditing(team);
                                  setFormName(team.name);
                                  setFormDescription(team.description || "");
                                  setShowForm(true);
                                }}
                              >
                                <Pencil className="h-4 w-4 mr-2" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  setAssigning(team);
                                  setMemberPickerSearch("");
                                }}
                              >
                                <UserPlus className="h-4 w-4 mr-2" />
                                Assign Staff
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-red-600 focus:text-red-600"
                                onClick={() => setDeleting(team)}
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
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Members detail under the table: one card per team with member rows */}
      {teams.some((t) => t.members.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {teams.filter((t) => t.members.length > 0).map((team) => (
            <Card key={team.id}>
              <CardContent className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="font-semibold text-text-primary">{team.name}</p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-text-secondary"
                    onClick={() => {
                      setAssigning(team);
                      setMemberPickerSearch("");
                    }}
                  >
                    <UserPlus className="h-3.5 w-3.5 mr-1" />
                    Assign
                  </Button>
                </div>
                <div className="space-y-1.5">
                  {team.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar className="h-7 w-7 shrink-0">
                          <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-semibold">
                            {m.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() || m.username[0].toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text-primary">{m.full_name}</p>
                          <p className="text-xs text-text-secondary">@{m.username}</p>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title="Remove from team"
                        onClick={() => unassign(team, m)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add/Edit Team Dialog */}
      <Dialog open={showForm} onOpenChange={(open) => { setShowForm(open); if (!open) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Team" : "Add Team"}</DialogTitle>
            <DialogDescription>{editing ? `Renaming ${editing.name}` : "Create a new team for your staff"}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Team Name</Label>
              <Input
                placeholder="e.g. King88"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Description (optional)</Label>
              <Input
                placeholder="What this team does..."
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? "Save Changes" : "Create Team"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Staff Dialog */}
      <Dialog open={!!assigning} onOpenChange={(open) => !open && setAssigning(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Staff to {assigning?.name}</DialogTitle>
            <DialogDescription>Assigning a member here moves them from their current team.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Users className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <Input
                placeholder="Search staff..."
                value={memberPickerSearch}
                onChange={(e) => setMemberPickerSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {(() => {
                const picks = staff
                  // members already in this team first, then others
                  .map((s) => ({ ...s, inTeam: s.team_id === assigning?.id }))
                  .filter(
                    (s) =>
                      s.full_name.toLowerCase().includes(memberPickerSearch.toLowerCase()) ||
                      s.username.toLowerCase().includes(memberPickerSearch.toLowerCase())
                  )
                  .sort((a, b) => (a.inTeam === b.inTeam ? 0 : a.inTeam ? -1 : 1));
                if (picks.length === 0) {
                  return (
                    <p className="py-6 text-center text-sm text-text-secondary">
                      No staff found. Add users on the Staff page first.
                    </p>
                  );
                }
                return picks.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="h-7 w-7 shrink-0">
                        <AvatarFallback className="bg-primary/10 text-primary text-[10px] font-semibold">
                          {s.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() || s.username[0].toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">
                          {s.full_name}
                          {!s.is_active && <span className="ml-1.5 text-xs text-red-500">(disabled)</span>}
                        </p>
                        <p className="text-xs text-text-secondary">
                          {s.inTeam ? "In this team" : s.team_name ? `Currently in ${s.team_name}` : "Unassigned"}
                        </p>
                      </div>
                    </div>
                    {s.inTeam ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => assigning && (
                          teamsApi.unassignStaff(assigning.id, s.id)
                            .then(() => { toast({ title: "Removed", description: `${s.full_name} left ${assigning.name}` }); loadAll(); })
                            .catch((e: any) => toast({ title: "Error", description: e.response?.data?.detail || "Failed to unassign", variant: "destructive" }))
                        )}
                      >
                        Remove
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        disabled={!s.is_active}
                        onClick={() => assigning && assign(assigning.id, s.id, s.full_name)}
                      >
                        Add
                      </Button>
                    )}
                  </div>
                ));
              })()}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssigning(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Team</DialogTitle>
            <DialogDescription>
              Deleting <strong>{deleting?.name}</strong> cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {deleting?.member_count
              ? `${deleting.member_count} member(s) will become unassigned — they won't be deleted.`
              : "This team has no members."}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}