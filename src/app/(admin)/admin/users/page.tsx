"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/admin/DataTable";
import { Ban, Trash2, Plus, Edit, LogOut, Users } from "lucide-react";
import Link from "next/link";
import useSWR from "swr";
import { useLanguage } from "@/components/LanguageProvider";

interface User {
  id: string;
  username: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  balance: number;
  isBlocked: boolean;
  totalSpins: number;
  totalWins: number;
  spinsLeft: number;
  spinType: string;
  dailyUsed?: number;
  lifetimeUsed?: number;
  createdAt: string;
  isOnline?: boolean;
}

interface SpinCondition {
  id: string;
  name: string;
  spinType: "FIXED" | "DAILY";
  maxSpins: number;
  maxSpinsPerDay: number;
  isActive: boolean;
}

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

export default function UsersPage() {
  const { t, locale } = useLanguage();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAdjustDialogOpen, setIsAdjustDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [adjustingUser, setAdjustingUser] = useState<User | null>(null);
  const [adjustAmount, setAdjustAmount] = useState(0);
  const [adjustType, setAdjustType] = useState<"add" | "remove">("add");

  const limit = 50;

  const [formData, setFormData] = useState({
    username: "", password: "", firstName: "", lastName: "", phone: "", email: "", balance: 0,
  });

  const [conditions, setConditions] = useState<SpinCondition[]>([]);
  const [isDepositDialogOpen, setIsDepositDialogOpen] = useState(false);
  const [selectedCondition, setSelectedCondition] = useState<SpinCondition | null>(null);
  const [depositSpins, setDepositSpins] = useState(0);
  const [isWithdrawDialogOpen, setIsWithdrawDialogOpen] = useState(false);
  const [withdrawSpins, setWithdrawSpins] = useState(0);

  const { data: usersData, isLoading, mutate } = useSWR(`/api/admin/users?search=${encodeURIComponent(search)}&page=${page}&limit=${limit}`, fetcher);
  const users = usersData?.users || [];
  const total = usersData?.total || 0;

  useEffect(() => {
    fetch("/api/admin/conditions", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => setConditions(data.conditions || []))
      .catch(console.error);
  }, []);

  const fetchUsers = () => mutate();

  const handleOpenCreate = () => {
    setEditingUser(null);
    setFormData({ username: "", password: "", firstName: "", lastName: "", phone: "", email: "", balance: 0 });
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setFormData({ username: user.username, password: "", firstName: user.firstName, lastName: user.lastName || "", phone: user.phone || "", email: user.email || "", balance: user.balance });
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    try {
      const method = editingUser ? "PUT" : "POST";
      const body: Record<string, unknown> = { username: formData.username, firstName: formData.firstName, lastName: formData.lastName || null, phone: formData.phone || null, email: formData.email || null, balance: formData.balance };
      if (editingUser) body.id = editingUser.id;
      if (!editingUser || formData.password) body.password = formData.password;

      const res = await fetch("/api/admin/users", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "include" });
      if (!res.ok) { alert((await res.json()).error); return; }
      setIsDialogOpen(false);
      fetchUsers();
    } catch (error) {
      console.error("Failed to save user:", error);
    }
  };

  const handleDelete = async () => {
    if (!deletingUser) return;
    await fetch(`/api/admin/users?id=${deletingUser.id}`, { method: "DELETE", credentials: "include" });
    setIsDeleteDialogOpen(false);
    fetchUsers();
  };

  const handleBlockToggle = async (user: User) => {
    await fetch("/api/admin/users", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: user.id, isBlocked: !user.isBlocked }), credentials: "include" });
    fetchUsers();
  };

  const handleLogout = async (user: User) => {
    const confirmed = window.confirm(`Are you sure you want to logout ${user.firstName}?`);
    if (!confirmed) return;
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
        credentials: "include",
      });
      const data = await response.json();
      if (response.ok) {
        window.alert(`${user.firstName} has been logged out successfully.`);
        fetchUsers();
      } else {
        window.alert(data.error || "Failed to logout user");
      }
    } catch (error) {
      console.error("Logout error:", error);
      window.alert("Failed to logout user");
    }
  };

  const handleAddSpins = (user: User) => {
    setAdjustingUser(user);
    setAdjustType("add");
    setIsDepositDialogOpen(true);
    setSelectedCondition(null);
    setDepositSpins(1);
  };

  const handleRemoveSpins = (user: User) => {
    setAdjustingUser(user);
    setWithdrawSpins(1);
    setIsWithdrawDialogOpen(true);
  };

  const handleDepositSpins = async () => {
    if (!adjustingUser || depositSpins <= 0) {
      alert("Please enter a valid number of spins");
      return;
    }
    const res = await fetch("/api/admin/users", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: adjustingUser.id,
        totalSpins: adjustingUser.totalSpins + depositSpins,
        transactionType: "DEPOSIT",
        transactionAmount: depositSpins,
        spinConditionId: selectedCondition?.id || null,
      }),
      credentials: "include",
    });
    if (res.ok) {
      setIsDepositDialogOpen(false);
      fetchUsers();
    } else {
      const data = await res.json();
      alert(data.error || "Failed to deposit spins");
    }
  };

  const handleWithdrawSpins = async () => {
    if (!adjustingUser) return;
    await fetch("/api/admin/users", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: adjustingUser.id,
        totalSpins: Math.max(0, adjustingUser.totalSpins - withdrawSpins),
        transactionType: "WITHDRAW",
        transactionAmount: withdrawSpins,
      }),
      credentials: "include",
    });
    setIsWithdrawDialogOpen(false);
    fetchUsers();
  };

  const columns = [
    { key: "no", label: "#", width: "3%", minWidth: "30px", nowrap: true, render: (_: User, index: number) => (
      <span className="font-bold text-[#8A8FA3] tabular-nums">{(page - 1) * limit + index + 1}</span>
    )},
    { key: "account", label: t("userManagement.account"), minWidth: "120px", nowrap: true, render: (user: User) => <Link href={`/admin/users/${user.id}`} className="font-semibold text-[#6535C8] hover:text-[#7C4DF1] hover:underline transition-colors">{user.username}</Link> },
    { key: "name", label: t("userManagement.name"), minWidth: "170px", render: (user: User) => (
      <span className="font-medium text-[#1A1D27] inline-block text-[14px] leading-[1.6]">
        {user.firstName} {user.lastName || ""}
      </span>
    ) },
    { key: "phone", label: t("userManagement.phone"), nowrap: true, render: (user: User) => <span className="text-slate-500 tabular-nums">{user.phone || "-"}</span> },
    { key: "spinType", label: t("userManagement.type"), nowrap: true, render: (user: User) => {
      const isFixed = user.spinType === "FIXED";
      const color = isFixed ? "#3B82F6" : "#F97316";
      return (
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold"
          style={{ background: `${color}12`, border: `1px solid ${color}2E`, color }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
          {isFixed ? t("userManagement.fixed") : t("userManagement.daily")}
        </span>
      );
    }},
    { key: "spinsLeft", label: t("userManagement.spinsLeft"), nowrap: true, render: (user: User) => (
      <div className="text-center">
        <span className="font-bold text-[16px] tabular-nums text-[#6535C8]">{user.spinsLeft}</span>
        <p className="text-[10.5px] text-[#8A8FA3] leading-tight">{user.lifetimeUsed !== undefined ? `${t("userManagement.used")}: ${user.lifetimeUsed}` : ""}</p>
      </div>
    )},
    { key: "balance", label: t("userManagement.depositWithdraw"), nowrap: true, render: (user: User) => (
      <div className="flex items-center justify-center gap-1.5">
        <button onClick={() => handleAddSpins(user)} className="inline-flex items-center px-2 py-1 rounded-full bg-[#EAF7EF] text-[#15803D] border border-[#C9EDD5] hover:bg-[#DFF4E7] text-[10.5px] font-semibold leading-none transition-colors">{t("dialogs.deposit")}</button>
        <button onClick={() => handleRemoveSpins(user)} className="inline-flex items-center px-2 py-1 rounded-full bg-[#FDF0F0] text-[#C43E3E] border border-[#F5D5D5] hover:bg-[#FBE5E5] text-[10.5px] font-semibold leading-none transition-colors">{t("dialogs.withdraw")}</button>
      </div>
    )},
    { key: "status", label: t("userManagement.status"), nowrap: true, render: (user: User) => {
      const blocked = user.isBlocked;
      return (
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold"
          style={{
            background: blocked ? "#FDF0F0" : "#EAF7EF",
            border: `1px solid ${blocked ? "#F5D5D5" : "#C9EDD5"}`,
            color: blocked ? "#C43E3E" : "#15803D",
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: blocked ? "#EF4444" : "#22C55E" }} />
          {blocked ? t("userManagement.blocked") : t("userManagement.active")}
        </span>
      );
    } },
    { key: "actions", label: t("userManagement.actions"), nowrap: true, render: (user: User) => (
      <div className="flex items-center gap-0.5">
        <button onClick={() => handleOpenEdit(user)} className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors" title="Edit">
          <Edit className="w-4 h-4 text-[#5A6072]" />
        </button>
        <button onClick={() => handleBlockToggle(user)} className="p-1.5 hover:bg-[#FDF0F0] rounded-lg transition-colors" title={user.isBlocked ? "Unblock" : "Block"}>
          <Ban className={`w-4 h-4 ${user.isBlocked ? "text-green-600" : "text-red-500"}`} />
        </button>
        <button onClick={() => { setDeletingUser(user); setIsDeleteDialogOpen(true); }} className="p-1.5 hover:bg-[#FFF0F0] rounded-lg transition-colors" title="Delete">
          <Trash2 className="w-4 h-4 text-red-500" />
        </button>
        <button onClick={() => handleLogout(user)} className="p-1.5 hover:bg-[#FFF7ED] rounded-lg transition-colors" title="Logout User">
          <LogOut className="w-4 h-4 text-orange-600" />
        </button>
      </div>
    )},
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Users style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">{t("userManagement.title")}</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">{t("userManagement.description")}</p>
          </div>
        </div>
        <Button
          onClick={handleOpenCreate}
          className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
          style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
        >
          <Plus className="w-4 h-4 mr-2" />
          {t("userManagement.addUser")}
        </Button>
      </div>

      {/* Search */}
      <div className="flex flex-wrap items-center gap-3 bg-white rounded-2xl p-2.5 border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)]">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA0B2]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <Input
            placeholder={t("userManagement.searchPlaceholder")}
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
          <DataTable data={users} columns={columns} searchable={false} />
          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
            <p className="text-[12.5px] text-[#8A8FA3]">{t("userManagement.total")}: {total} users</p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page === 1}
                className="h-8 rounded-lg px-3"
              >
                {t("userManagement.previous") || "Previous"}
              </Button>
              <span className="text-[12.5px] text-[#5A6072]">
                Page {page} of {Math.ceil(total / limit) || 1}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(page + 1)}
                disabled={page >= Math.ceil(total / limit)}
                className="h-8 rounded-md px-3"
              >
                {t("userManagement.next") || "Next"}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Create/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-md h-[100dvh] max-h-[100dvh] top-0 right-0 left-auto bottom-auto translate-x-0 translate-y-0 rounded-none sm:rounded-l-2xl p-6 drawer-panel flex flex-col gap-3">
          <DialogHeader className="pb-3 border-b border-[#F1F2F6] flex-shrink-0">
            <DialogTitle className="text-[17px] font-bold text-[#1A1D27]">
              {editingUser ? t("dialogs.editUser") : t("dialogs.createUser")}
            </DialogTitle>
            <p className="text-[12px] text-[#8A8FA3] mt-0.5">
              {editingUser ? "Update the account details" : "Fill in the details to create a new spin account"}
            </p>
          </DialogHeader>
          <div className="flex-1 min-h-0 space-y-4 pt-1 pr-1">
            <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">Username <span className="text-red-400">*</span></label><Input value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} placeholder="Enter username" disabled={!!editingUser} className="h-10 rounded-lg border-[#E5E7EF]" /></div>
            <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">Password <span className="text-red-400">*</span></label><Input type="password" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} placeholder={editingUser ? "Leave blank to keep current" : "Enter password"} className="h-10 rounded-lg border-[#E5E7EF]" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">First Name <span className="text-red-400">*</span></label><Input value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} placeholder="First name" className="h-10 rounded-lg border-[#E5E7EF]" /></div>
              <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">Last Name</label><Input value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} placeholder="Last name" className="h-10 rounded-lg border-[#E5E7EF]" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">Phone</label><Input value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="Phone number" className="h-10 rounded-lg border-[#E5E7EF]" /></div>
              <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">Email</label><Input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="Email" className="h-10 rounded-lg border-[#E5E7EF]" /></div>
            </div>
            {editingUser && (
              <div className="space-y-1.5"><label className="text-[12px] font-semibold text-[#3D4354]">Balance ($)</label><Input type="number" step="0.01" value={formData.balance} onChange={(e) => setFormData({ ...formData, balance: parseFloat(e.target.value) || 0 })} className="h-10 rounded-lg border-[#E5E7EF]" /></div>
            )}
          </div>
          <DialogFooter className="pt-4 mt-2 border-t border-[#F1F2F6] gap-2 flex-shrink-0">
            <Button
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              className="h-10 rounded-xl border-[#E5E7EF] hover:bg-[#F3F4F8]"
            >
              {t("dialogs.cancel")}
            </Button>
            <Button
              onClick={handleSave}
              className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
              style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
            >
              {editingUser ? t("dialogs.update") : t("dialogs.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <style>{`
        .drawer-panel {
          box-shadow: -24px 0 60px rgba(15, 20, 40, 0.18);
          animation: drawerIn 0.22s cubic-bezier(0.32, 0.72, 0, 1) both;
        }
        @keyframes drawerIn {
          from { opacity: 0.6; transform: translateX(28px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @media (max-width: 640px) {
          .drawer-panel { animation-name: drawerInMobile; }
          @keyframes drawerInMobile {
            from { opacity: 0; }
            to { opacity: 1; }
          }
        }
      `}</style>

      {/* Delete Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent><DialogHeader><DialogTitle>{t("dialogs.deleteUser")}</DialogTitle></DialogHeader>
          {deletingUser && <p className="text-slate-600">Are you sure you want to delete user <span className="font-medium">{deletingUser.firstName}</span>?</p>}
          <DialogFooter><Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>{t("dialogs.cancel")}</Button><Button variant="destructive" onClick={handleDelete}>{t("dialogs.delete")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deposit Dialog */}
      <Dialog open={isDepositDialogOpen} onOpenChange={setIsDepositDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t("dialogs.depositSpins")}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            {conditions.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Select Condition (Optional)</label>
                <select value={selectedCondition?.id || ""} onChange={(e) => { const c = conditions.find(x => x.id === e.target.value); setSelectedCondition(c || null); if (c) setDepositSpins(c.spinType === "FIXED" ? (c.maxSpins > 0 ? c.maxSpins : 1) : c.maxSpinsPerDay); }} className="w-full p-2 border rounded-md">
                  <option value="">Select a condition...</option>
                  {conditions.filter(c => c.isActive).map(c => (<option key={c.id} value={c.id}>{c.name} ({c.spinType === "FIXED" ? `Fixed: ${c.maxSpins || "∞"}` : `Daily: ${c.maxSpinsPerDay}/day`})</option>))}
                </select>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Number of Spins to Add</label>
              <Input type="number" min="1" value={depositSpins} onChange={(e) => setDepositSpins(parseInt(e.target.value) || 0)} />
              <p className="text-xs text-slate-500">Current total: {adjustingUser?.totalSpins || 0}</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDepositDialogOpen(false)}>{t("dialogs.cancel")}</Button>
            <Button onClick={handleDepositSpins} className="bg-green-600 hover:bg-green-700">{t("dialogs.deposit")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Withdraw Dialog */}
      <Dialog open={isWithdrawDialogOpen} onOpenChange={setIsWithdrawDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{t("dialogs.withdrawSpins")}</DialogTitle></DialogHeader>
          {adjustingUser && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">Withdraw spins from <span className="font-medium">{adjustingUser.firstName}</span>. Current spins: <span className="font-semibold">{adjustingUser.totalSpins}</span></p>
              <div className="space-y-2"><label className="text-sm font-medium">Number of Spins to Withdraw</label><Input type="number" min="1" max={adjustingUser.totalSpins} value={withdrawSpins} onChange={(e) => setWithdrawSpins(parseInt(e.target.value) || 0)} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsWithdrawDialogOpen(false)}>{t("dialogs.cancel")}</Button>
            <Button onClick={handleWithdrawSpins} disabled={!adjustingUser || withdrawSpins <= 0 || withdrawSpins > adjustingUser.totalSpins} className="bg-red-600 hover:bg-red-700">{t("dialogs.withdraw")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}