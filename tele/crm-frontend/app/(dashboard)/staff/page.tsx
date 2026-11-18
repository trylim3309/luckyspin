"use client";

import { useState, useEffect, useMemo } from "react";
import {
  UserCog,
  Search,
  Plus,
  Loader2,
  MoreVertical,
  Pencil,
  Trash2,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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
import { authApi, StaffMember } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

type Staff = StaffMember & {
  email: string;
  username: string;
  full_name: string;
  role: "admin" | "manager" | "staff";
  is_active: boolean;
  last_login_at: string | null;
};

const ROLE_PILL: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  admin: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500", label: "Admin" },
  manager: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500", label: "Manager" },
  staff: { bg: "bg-gray-100", text: "text-gray-600", dot: "bg-gray-400", label: "Staff" },
};

function RolePill({ role }: { role: string }) {
  const p = ROLE_PILL[role] || ROLE_PILL.staff;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${p.bg} ${p.text}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${p.dot}`} />
      {p.label}
    </span>
  );
}

function ActivePill({ active }: { active: boolean }) {
  return active ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
      Active
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-500">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gray-300" />
      Disabled
    </span>
  );
}

export default function StaffPage() {
  const { toast } = useToast();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Staff | null>(null);
  const [search, setSearch] = useState("");

  // add dialog
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ full_name: "", username: "", email: "", password: "", role: "staff" });

  // edit dialog
  const [editing, setEditing] = useState<Staff | null>(null);
  const [editForm, setEditForm] = useState<{ full_name: string; username: string; email: string; role: string; is_active: boolean; password: string }>({ full_name: "", username: "", email: "", role: "staff", is_active: true, password: "" });

  // delete dialog
  const [deleting, setDeleting] = useState<Staff | null>(null);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return staff.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    );
  }, [staff, search]);

  useEffect(() => {
    fetchStaff();
    fetchMe();
  }, []);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const response = await authApi.listStaff(1, 100);
      setStaff(response.data.items || []);
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to load staff", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const fetchMe = async () => {
    try {
      const response = await authApi.me();
      setMe(response.data);
    } catch {
      /* handled by auth interceptor */
    }
  };

  const handleCreate = async () => {
    if (!form.full_name.trim() || !form.username.trim() || !form.email.trim() || form.password.length < 8) {
      toast({ title: "Missing info", description: "All fields are required; password min 8 characters", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await authApi.createStaff({
        full_name: form.full_name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      toast({ title: "Staff created", description: `${form.full_name} can now sign in as @${form.username}` });
      setShowAdd(false);
      setForm({ full_name: "", username: "", email: "", password: "", role: "staff" });
      fetchStaff();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to create staff", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (s: Staff) => {
    setEditing(s);
    setEditForm({
      full_name: s.full_name,
      username: s.username,
      email: s.email,
      role: s.role,
      is_active: s.is_active,
      password: "",
    });
  };

  const handleUpdate = async () => {
    if (!editing) return;
    if (!editForm.full_name.trim() || !editForm.username.trim() || !editForm.email.trim()) {
      toast({ title: "Missing info", description: "Name, username and email are required", variant: "destructive" });
      return;
    }
    if (editForm.password && editForm.password.length < 8) {
      toast({ title: "Weak password", description: "New password must be at least 8 characters", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const data: any = {
        full_name: editForm.full_name.trim(),
        username: editForm.username.trim().toLowerCase(),
        email: editForm.email.trim(),
        role: editForm.role,
        is_active: editForm.is_active,
      };
      if (editForm.password) data.password = editForm.password;
      await authApi.updateStaff(editing.id, data);
      toast({ title: "Updated", description: `${editForm.full_name} saved` });
      setEditing(null);
      fetchStaff();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to update staff", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await authApi.deleteStaff(deleting.id);
      toast({ title: "Deleted", description: `${deleting.full_name} removed` });
      setDeleting(null);
      fetchStaff();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to delete staff", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const initials = (s: Staff) =>
    s.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() ||
    s.username.charAt(0).toUpperCase();

  const fmtDate = (d: string | null) =>
    d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" }) : "Never";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Staff</h1>
          <p className="text-sm text-text-secondary">
            {staff.length} user{staff.length !== 1 ? "s" : ""} · manage roles and access
          </p>
        </div>
        <Button onClick={() => setShowAdd(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Add Staff
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {/* Search */}
          <div className="border-b border-border p-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
              <Input
                placeholder="Search by name, username, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center h-48">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center py-16">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-100">
                <UserCog className="h-7 w-7 text-text-secondary" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-text-primary">No staff found</h3>
              <p className="mt-1 text-sm text-text-secondary">Add your first team member.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-50/80 text-left">
                    <th className="h-10 px-4 text-xs font-semibold uppercase tracking-wider text-text-secondary">User</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Username</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Role</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Team</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Status</th>
                    <th className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Last Login</th>
                    <th className="h-10 w-12 pr-4" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="py-2.5 pl-4">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9 shrink-0">
                            <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                              {initials(s)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-text-primary">
                              {s.full_name}
                              {me?.id === s.id && (
                                <span className="ml-2 text-xs text-text-secondary">(you)</span>
                              )}
                            </p>
                            <p className="truncate text-xs text-text-secondary">{s.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5">
                        <span className="text-text-primary">@{s.username}</span>
                      </TableCell>
                      <TableCell className="py-2.5">
                        <RolePill role={s.role} />
                      </TableCell>
                      <TableCell className="py-2.5">
                        <span className="font-mono text-xs text-text-secondary">{s.team_name || "—"}</span>
                      </TableCell>
                      <TableCell className="py-2.5">
                        <ActivePill active={s.is_active} />
                      </TableCell>
                      <TableCell className="py-2.5">
                        <span className="whitespace-nowrap text-xs text-text-secondary">{fmtDate(s.last_login_at)}</span>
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
                              <DropdownMenuItem onClick={() => openEdit(s)}>
                                <Pencil className="h-4 w-4 mr-2" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openEdit(s)}>
                                <KeyRound className="h-4 w-4 mr-2" />
                                Reset Password
                              </DropdownMenuItem>
                              {me?.id !== s.id && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-red-600 focus:text-red-600"
                                    onClick={() => setDeleting(s)}
                                  >
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    Delete
                                  </DropdownMenuItem>
                                </>
                              )}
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

      {/* Permission note */}
      <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-50 p-4 text-sm text-text-secondary">
        <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
        <span>
          <strong className="text-text-primary">Roles:</strong>{" "}
          <span className="text-violet-700 font-medium">Admin</span> — full access, manages staff and accounts ·{" "}
          <span className="text-blue-700 font-medium">Manager</span> — manages leads, contacts, groups ·{" "}
          <span className="text-gray-600 font-medium">Staff</span> — works their assigned leads.
          Disabled users cannot log in. Only <em>admins</em> can open this page.
        </span>
      </div>

      {/* Add Staff Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Staff</DialogTitle>
            <DialogDescription>Create a new user account for the team</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input
                placeholder="e.g. Sophea Chan"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Username (login)</Label>
                <Input
                  placeholder="sophea"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="staff">Staff</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input
                type="email"
                placeholder="sophea@company.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <Input
                type="text"
                placeholder="min 8 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="font-mono"
              />
              <p className="text-xs text-text-secondary">Share this password with the user — they should change it after first login.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Staff
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Staff Dialog */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Staff</DialogTitle>
            <DialogDescription>
              {editing?.full_name} (@{editing?.username})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Username</Label>
                <Input
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })}
                  className="font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <Select value={editForm.role} onValueChange={(v) => setEditForm({ ...editForm, role: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="staff">Staff</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Access</Label>
              <Select
                value={editForm.is_active ? "active" : "disabled"}
                onValueChange={(v) => setEditForm({ ...editForm, is_active: v === "active" })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active — can log in</SelectItem>
                  <SelectItem value="disabled">Disabled — blocked from login</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Reset Password</Label>
              <Input
                type="text"
                placeholder="leave blank to keep current password"
                value={editForm.password}
                onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                className="font-mono"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={handleUpdate} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Staff</DialogTitle>
            <DialogDescription>
              This removes <strong>{deleting?.full_name}</strong> (@{deleting?.username}) permanently.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {deleting?.role === "admin" && deleting?.telegram_accounts?.length
              ? `This admin owns ${deleting.telegram_accounts.length} Telegram account(s) — those will be deleted too.`
              : "Their assigned leads and history are kept, but they lose access immediately."}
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