"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/admin/DataTable";
import { Users, Trash2, Plus, Edit } from "lucide-react";

type Role = "SUPER_ADMIN" | "ADMIN" | "AGENT" | "TEAM_LEADER" | "MANAGER" | "VIEWER";

const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  AGENT: "Agent",
  TEAM_LEADER: "Team Leader",
  MANAGER: "Manager",
  VIEWER: "Viewer",
};

const ROLE_COLORS: Record<Role, string> = {
  SUPER_ADMIN: "#9333EA",
  ADMIN: "#6D41D7",
  AGENT: "#3B82F6",
  TEAM_LEADER: "#10B981",
  MANAGER: "#F59E0B",
  VIEWER: "#6B7280",
};

// Default permissions per role - can be overridden per user
const ROLE_DEFAULT_PERMISSIONS: Record<Role, string[]> = {
  SUPER_ADMIN: ["prizes", "conditions", "result_control", "users", "spin_history", "promotions", "team", "settings", "customers"],
  ADMIN: ["prizes", "conditions", "result_control", "users", "spin_history", "promotions", "team", "settings", "customers"],
  AGENT: ["customers", "spin_history"],
  TEAM_LEADER: ["customers", "spin_history", "team"],
  MANAGER: ["prizes", "conditions", "spin_history", "promotions", "team", "customers"],
  VIEWER: ["spin_history"],
};

interface AdminUser {
  id: string;
  name: string;
  fullName: string | null;
  role: Role;
  permissions: string[];
  teams: string[];
  isActive: boolean;
  createdAt: string;
}

const PERMISSIONS = [
  { key: "prizes", label: "Prizes Management" },
  { key: "conditions", label: "Spin Conditions" },
  { key: "result_control", label: "Result Control" },
  { key: "users", label: "Accounts" },
  { key: "spin_history", label: "Spin History" },
  { key: "promotions", label: "Promotions" },
  { key: "team", label: "Team Management" },
  { key: "settings", label: "Settings" },
  { key: "customers", label: "Customers" },
];

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>(ROLE_DEFAULT_PERMISSIONS);
  const [formData, setFormData] = useState<{
    name: string;
    fullName: string;
    password: string;
    role: Role;
    teams: string[];
    permissions?: string[];
    isActive: boolean;
  }>({
    name: "",
    fullName: "",
    password: "",
    role: "AGENT",
    teams: ["KING88"],
    isActive: true,
  });

  useEffect(() => {
    fetchUsers();
    fetchRolePermissions();
  }, [search]);

  const fetchUsers = async () => {
    try {
      const response = await fetch(`/api/admin/admin-users?search=${encodeURIComponent(search)}`, {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        setUsers(data.users);
        setTotal(data.total);
      }
    } catch (error) {
      console.error("Failed to fetch users:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchRolePermissions = async () => {
    try {
      const res = await fetch("/api/admin/roles", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setRolePermissions(data.roles);
      }
    } catch (error) {
      console.error("Failed to fetch role permissions:", error);
    }
  };

  const handleOpenCreate = () => {
    setEditingUser(null);
    setFormData({
      name: "",
      fullName: "",
      password: "",
      role: "AGENT",
      teams: ["KING88"],
      permissions: rolePermissions["AGENT"] || [],
      isActive: true,
    });
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (user: AdminUser) => {
    setEditingUser(user);
    setFormData({
      name: user.name,
      fullName: user.fullName || "",
      password: "",
      role: user.role,
      teams: user.teams && user.teams.length > 0 ? user.teams : ["KING88"],
      permissions: user.permissions && user.permissions.length > 0 ? user.permissions : (rolePermissions[user.role] || []),
      isActive: user.isActive ?? true,
    });
    setIsDialogOpen(true);
  };

  const handleRoleChange = (newRole: Role) => {
    // When role changes, optionally update permissions to new role defaults
    // Keep existing custom permissions if user has customized them
    const currentPerms = formData.permissions || [];
    const defaultPerms = rolePermissions[newRole] || [];
    setFormData({
      ...formData,
      role: newRole,
      permissions: currentPerms.length === 0 || (currentPerms.length === defaultPerms.length && currentPerms.every((p, i) => p === defaultPerms[i]))
        ? defaultPerms
        : currentPerms
    });
  };

  const handleOpenDelete = (user: AdminUser) => {
    setDeletingUser(user);
    setIsDeleteDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      alert("Username is required");
      return;
    }

    if (!editingUser && !formData.password) {
      alert("Password is required");
      return;
    }

    try {
      const method = editingUser ? "PUT" : "POST";
      const body: Record<string, unknown> = {
        name: formData.name.trim(),
        fullName: formData.fullName.trim() || null,
        role: formData.role,
        teams: formData.teams,
      };
      if (editingUser) body.id = editingUser.id;
      if (formData.password) body.password = formData.password;
      if (formData.permissions && formData.permissions.length > 0) {
        body.permissions = formData.permissions;
      }
      body.isActive = formData.isActive;

      const response = await fetch("/api/admin/admin-users", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json();
        alert(data.error || "Failed to save user");
        return;
      }

      setIsDialogOpen(false);
      setFormData({ name: "", fullName: "", password: "", role: "AGENT", teams: ["KING88"], isActive: true });
      fetchUsers();
    } catch (error) {
      console.error("Failed to save user:", error);
    }
  };

  const handleDelete = async () => {
    if (!deletingUser) return;
    try {
      const res = await fetch(`/api/admin/admin-users?id=${deletingUser.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const data = await res.json();
        alert(data.error || "Failed to delete user");
        return;
      }
      setIsDeleteDialogOpen(false);
      fetchUsers();
    } catch (error) {
      console.error("Failed to delete user:", error);
      alert("Failed to delete user");
    }
  };

  const columns = [
    {
      key: "no",
      label: "No",
      width: "40",
      nowrap: true,
      render: (user: AdminUser, index: number) => (
        <span className="font-bold text-[#8A8FA3] tabular-nums">{index + 1}</span>
      ),
    },
    {
      key: "name",
      label: "Username",
      nowrap: true,
      render: (user: AdminUser) => <span className="text-[13.5px] font-semibold text-[#1A1D27]">{user.name}</span>,
    },
    {
      key: "fullName",
      label: "Full Name",
      render: (user: AdminUser) => <span className="text-[13.5px] text-[#3D4354]">{user.fullName || "-"}</span>,
    },
    {
      key: "role",
      label: "Role",
      nowrap: true,
      render: (user: AdminUser) => {
        const color = ROLE_COLORS[user.role] || "#6B7280";
        return (
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
            style={{ background: `${color}12`, border: `1px solid ${color}2E`, color }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
            {ROLE_LABELS[user.role]}
          </span>
        );
      },
    },
    {
      key: "teams",
      label: "Teams",
      nowrap: true,
      render: (user: AdminUser) => {
        const teams = user.teams && user.teams.length > 0 ? user.teams : ["KING88"];
        return (
          <div className="flex flex-wrap gap-1">
            {teams.map((t) => {
              const color = t === "KING88" ? "#9333EA" : t === "SKY24" ? "#3B82F6" : "#F97316";
              return (
                <span
                  key={t}
                  className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
                  style={{ background: `${color}12`, border: `1px solid ${color}2E`, color }}
                >
                  {t}
                </span>
              );
            })}
          </div>
        );
      },
    },
    {
      key: "permissions",
      label: "Permissions",
      nowrap: true,
      render: (user: AdminUser) => (
        <div className="flex flex-wrap gap-1">
          {!user.permissions || user.permissions.length === 0 ? (
            <span className="text-[12.5px] text-[#A0A4B6]">All</span>
          ) : (
            <>
              {user.permissions.slice(0, 3).map((p) => (
                <span
                  key={p}
                  className="text-[9.5px] px-1.5 py-0.5 rounded-md font-medium border border-[#E5E7EF] bg-[#FAFBFD] text-[#5A6072]"
                >
                  {p}
                </span>
              ))}
              {user.permissions.length > 3 && (
                <span className="text-[9.5px] px-1.5 py-0.5 rounded-md font-semibold border border-[#E8DFFB] bg-[#F6F3FE] text-[#6535C8]">
                  +{user.permissions.length - 3}
                </span>
              )}
            </>
          )}
        </div>
      ),
    },
    {
      key: "createdAt",
      label: "Created",
      nowrap: true,
      render: (user: AdminUser) => (
        <span className="text-[12.5px] text-[#8A8FA3]">{new Date(user.createdAt).toLocaleDateString()}</span>
      ),
    },
    {
      key: "isActive",
      label: "Status",
      nowrap: true,
      render: (user: AdminUser) => (
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
          style={{
            background: user.isActive ? "#EAF7EF" : "#FDF0F0",
            border: `1px solid ${user.isActive ? "#C9EDD5" : "#F5D5D5"}`,
            color: user.isActive ? "#15803D" : "#C43E3E",
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: user.isActive ? "#22C55E" : "#EF4444" }} />
          {user.isActive ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      nowrap: true,
      render: (user: AdminUser) => (
        <div className="flex items-center gap-0.5">
          <Button variant="outline" size="sm" onClick={() => handleOpenEdit(user)} title="Edit" className="rounded-lg">
            <Edit className="w-4 h-4" />
          </Button>
          <Button variant="destructive" size="sm" onClick={() => handleOpenDelete(user)} title="Delete" className="rounded-lg">
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Users style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Admin Users</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Manage admin accounts</p>
          </div>
        </div>
        <Button
          onClick={handleOpenCreate}
          className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
          style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Admin User
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-white rounded-2xl p-2.5 border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)]">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA0B2]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <Input
            placeholder="Search by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 h-9 rounded-lg border-[#E5E7EF] focus:border-[#7C4DF1] focus:ring-2 focus:ring-[#7C4DF1]/15"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 280px)", minHeight: "500px" }}>
            <DataTable data={users} columns={columns} searchPlaceholder="Search users..." />
          </div>
          <p className="text-[12.5px] text-[#8A8FA3]">Total: {total} users</p>
        </>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit Admin User" : "Create Admin User"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Username *</label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Enter username"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Full Name</label>
              <Input
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="Enter full name"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">{editingUser ? "New Password" : "Password *"}</label>
              <Input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder={editingUser ? "Leave blank to keep current" : "Enter password"}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Role</label>
              <select
                value={formData.role}
                onChange={(e) => handleRoleChange(e.target.value as Role)}
                className="w-full p-2 border rounded-md"
              >
                {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Teams</label>
              <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50 rounded-lg">
                {["KING88", "SKY24", "B88"].map((t) => (
                  <label key={t} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.teams?.includes(t) || false}
                      onChange={(e) => {
                        const current = formData.teams || [];
                        const updated = e.target.checked
                          ? [...current, t]
                          : current.filter(tm => tm !== t);
                        setFormData({ ...formData, teams: updated });
                      }}
                      className="rounded"
                    />
                    <span className="text-sm font-medium">{t}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-[#868D9E]">Select one or more teams</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Permissions</label>
              <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-lg">
                {PERMISSIONS.map((perm) => (
                  <label key={perm.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.permissions?.includes(perm.key) || false}
                      onChange={(e) => {
                        const current = formData.permissions || [];
                        const updated = e.target.checked
                          ? [...current, perm.key]
                          : current.filter(p => p !== perm.key);
                        setFormData({ ...formData, permissions: updated });
                      }}
                      className="rounded"
                    />
                    <span className="text-sm">{perm.label}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-[#868D9E]">Role defaults are pre-selected. Uncheck any to customize for this user.</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Status</label>
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={formData.isActive === true}
                    onChange={() => setFormData({ ...formData, isActive: true })}
                    className="rounded"
                  />
                  <span className="text-sm font-medium text-green-700">Active</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={formData.isActive === false}
                    onChange={() => setFormData({ ...formData, isActive: false })}
                    className="rounded"
                  />
                  <span className="text-sm font-medium text-red-700">Inactive</span>
                </label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              className="h-10 rounded-lg border-[#E2E8F0]"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90"
              style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
            >
              {editingUser ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete Admin User</DialogTitle></DialogHeader>
          {deletingUser && (
            <p className="text-slate-600">Are you sure you want to delete <span className="font-medium">{deletingUser.name}</span>? This action cannot be undone.</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsDeleteDialogOpen(false)}
              className="h-10 rounded-lg border-[#E2E8F0]"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              className="h-10 rounded-lg bg-red-500 hover:bg-red-600"
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}