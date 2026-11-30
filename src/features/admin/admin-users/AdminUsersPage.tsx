"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DataTable } from "@/features/admin/DataTable";
import { Users, Trash2, Plus, Edit } from "lucide-react";
import AdminUserEditDialog, { type AdminUser } from "@/features/admin/admin-users/AdminUserEditDialog";
import { ROLE_COLORS, ROLE_LABELS, roleInitials } from "@/features/admin/admin-users/staff-roles";

export default function AdminUsersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  // Active / Inactive tabs — the list fetch passes isActive accordingly
  const [statusTab, setStatusTab] = useState<"active" | "inactive">("active");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<AdminUser | null>(null);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});

  useEffect(() => {
    // Access guard mirrors the sidebar: needs SUPER_ADMIN, no restrictions, or
    // the "settings" permission. Direct-URL visitors get bounced.
    fetch("/api/admin/me", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        const a = data?.admin;
        const ok =
          a?.role === "SUPER_ADMIN" || !a?.permissions || (a.permissions.length === 0 ? true : a.permissions.includes("settings"));
        if (!ok) router.push("/admin/dashboard");
      })
      .catch(() => {});
    fetchUsers();
    fetch("/api/admin/roles", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("failed"))))
      .then((data) => setRolePermissions(data.roles))
      .catch(() => {});
  }, [statusTab]);

  useEffect(() => {
    const editId = searchParams.get("edit");
    if (editId && users.length > 0) {
      const target = users.find((u) => u.id === editId);
      if (target) {
        setEditingUser(target);
        setIsDialogOpen(true);
      } else {
        router.push("/admin/admin-users");
      }
      router.replace("/admin/admin-users");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users]);

  const fetchUsers = async () => {
    try {
      const response = await fetch(
        `/api/admin/admin-users?isActive=${statusTab === "active" ? "true" : "false"}`,
        {
          credentials: "include",
        }
      );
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

  const handleOpenDelete = (user: AdminUser) => {
    setDeletingUser(user);
    setIsDeleteDialogOpen(true);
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
      render: (user: AdminUser) => {
        const color = ROLE_COLORS[user.role] || "#6B7280";
        const initials = roleInitials(user);
        const photo = user.photoUrl;
        return (
          <span className="inline-flex items-center gap-2.5">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photo}
                alt=""
                className="w-8 h-8 shrink-0 rounded-full object-cover"
                style={{ border: `1.5px solid ${color}55` }}
              />
            ) : (
              <span
                className="w-8 h-8 shrink-0 rounded-full inline-flex items-center justify-center text-[12px] font-bold"
                style={{
                  background: `linear-gradient(135deg, ${color}26, ${color}45)`,
                  border: `1.5px solid ${color}55`,
                  color,
                }}
              >
                {initials || "?"}
              </span>
            )}
            <span className="text-[13.5px] font-semibold text-[#1A1D27]">{user.name}</span>
          </span>
        );
      },
    },
    {
      key: "fullName",
      label: "Full Name",
      render: (user: AdminUser) =>
        user.fullName ? (
          <Link
            href={`/admin/admin-users/${user.id}`}
            className="text-[13.5px] text-[#3D4354] hover:text-[#2563EB] hover:underline cursor-pointer"
            title="Open profile"
          >
            {user.fullName}
          </Link>
        ) : (
          <span className="text-[13.5px] text-[#3D4354]">-</span>
        ),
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
                <span className="text-[9.5px] px-1.5 py-0.5 rounded-md font-semibold border border-[#DBEAFE] bg-[#EFF6FF] text-[#6535C8]">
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
          <Button variant="outline" size="sm" onClick={() => { setEditingUser(user); setIsDialogOpen(true); }} title="Edit" className="rounded-lg">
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
          <div className="w-11 h-11 rounded-2xl bg-[#EFF6FF] border border-[#DBEAFE] flex items-center justify-center shadow-[0_4px_14px_rgba(37,99,235,0.10)]">
            <Users style={{ width: 20, height: 20, color: "#2563EB" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Admin Users</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Manage admin accounts</p>
          </div>
        </div>
        <Button
          onClick={() => { setEditingUser(null); setIsDialogOpen(true); }}
          className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(37,99,235,0.28)] hover:shadow-[0_8px_22px_rgba(37,99,235,0.36)] hover:opacity-95"
          style={{ background: "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)" }}
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Admin User
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#2563EB]/25 border-t-[#2563EB]" />
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 215px)", minHeight: "500px" }}>
            <DataTable
              data={users}
              columns={columns}
              searchPlaceholder="Search users..."
              actions={
                /* Active / Inactive tabs — the list itself follows this tab */
                <div className="flex items-center gap-0.5 rounded-xl bg-[#F3F4F8] border border-[#EAEBF1] p-0.5">
                  {([
                    { key: "active" as const, label: "Active", dot: "#22C55E" },
                    { key: "inactive" as const, label: "Inactive", dot: "#EF4444" },
                  ]).map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => setStatusTab(tab.key)}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-[10px] text-[12px] font-medium transition-all ${
                        statusTab === tab.key
                          ? "bg-white text-[#1A1D27] shadow-[0_1px_2px_rgba(15,20,40,0.08)]"
                          : "text-[#5A6072] hover:text-[#1A1D27]"
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: tab.dot }} />
                      {tab.label}
                    </button>
                  ))}
                </div>
              }
            />
          </div>
          <p className="text-[12.5px] text-[#8A8FA3]">Total: {total} {statusTab === "active" ? "active" : "inactive"} users</p>
        </>
      )}

      <AdminUserEditDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        editingUser={editingUser}
        rolePermissions={rolePermissions}
        onSaved={() => fetchUsers()}
      />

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
