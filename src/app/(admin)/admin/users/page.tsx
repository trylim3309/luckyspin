"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/admin/DataTable";
import { Ban, Trash2, Plus, Edit, LogOut, Users } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  team: string;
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
    team: "KING88" as string,
  });

  // Team filter: accounts grouped by the team's own player list.
  // Non-global roles (AGENT/TEAM_LEADER) are locked to their own teams[] list.
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [myTeams, setMyTeams] = useState<string[] | "all">("all");
  useEffect(() => {
    fetch("/api/admin/me", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        const urlTeam = new URLSearchParams(window.location.search).get("team");
        if (!d.admin) return;
        if (["SUPER_ADMIN", "ADMIN", "MANAGER"].includes(d.admin.role)) {
          if (urlTeam && ["KING88", "SKY24", "B88"].includes(urlTeam)) setTeamFilter(urlTeam);
          return;
        }
        // Team-scoped role: lock the dropdown to their teams
        const teams = (d.admin.teams || []).filter(Boolean);
        if (teams.length === 0) {
          setMyTeams([]);
          setTeamFilter("__none__");
        } else {
          setMyTeams(teams);
          setTeamFilter(urlTeam && teams.includes(urlTeam) ? urlTeam : teams[0]);
        }
      })
      .catch(() => {});
  }, []);

  const [conditions, setConditions] = useState<SpinCondition[]>([]);
  const [isDepositDialogOpen, setIsDepositDialogOpen] = useState(false);
  const [selectedCondition, setSelectedCondition] = useState<SpinCondition | null>(null);
  const [depositSpins, setDepositSpins] = useState(0);
  const [isDepositing, setIsDepositing] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [isWithdrawDialogOpen, setIsWithdrawDialogOpen] = useState(false);
  const [withdrawSpins, setWithdrawSpins] = useState(0);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const { data: usersData, isLoading, mutate } = useSWR(
    `/api/admin/users?search=${encodeURIComponent(search)}&page=${page}&limit=${limit}${teamFilter !== "all" ? `&team=${teamFilter}` : ""}`,
    fetcher
  );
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
    setFormData({ username: "", password: "", firstName: "", lastName: "", phone: "", email: "", balance: 0, team: teamFilter !== "all" ? teamFilter : "KING88" });
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setFormData(
      {
        username: user.username,
        password: "",
        firstName: user.firstName,
        lastName: user.lastName || "",
        phone: user.phone || "",
        email: user.email || "",
        balance: user.balance,
        team: user.team,
      }
    );
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    try {
      const method = editingUser ? "PUT" : "POST";
      const body: Record<string, unknown> = { username: formData.username, firstName: formData.firstName, lastName: formData.lastName || null, phone: formData.phone || null, email: formData.email || null, balance: formData.balance, team: formData.team };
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
    setDepositError(null);
  };

  const handleRemoveSpins = (user: User) => {
    setAdjustingUser(user);
    setWithdrawSpins(1);
    setIsWithdrawDialogOpen(true);
  };

  const handleDepositSpins = async () => {
    if (!adjustingUser) return;
    if (!depositSpins || depositSpins <= 0) {
      setDepositError("Enter a valid number of spins");
      return;
    }
    setIsDepositing(true);
    setDepositError(null);
    try {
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
        setDepositError(data.error || "Failed to deposit spins");
      }
    } catch {
      setDepositError("Network error — please try again");
    } finally {
      setIsDepositing(false);
    }
  };

  const handleWithdrawSpins = async () => {
    if (!adjustingUser || !withdrawSpins || withdrawSpins <= 0 || withdrawSpins > adjustingUser.totalSpins) return;
    setIsWithdrawing(true);
    try {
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
    } finally {
      setIsWithdrawing(false);
    }
  };

  const columns = [
    { key: "no", label: "#", width: "3%", minWidth: "30px", nowrap: true, render: (_: User, index: number) => (
      <span className="font-bold text-[#8A8FA3] tabular-nums">{(page - 1) * limit + index + 1}</span>
    )},
    { key: "account", label: t("userManagement.account"), minWidth: "120px", nowrap: true, render: (user: User) => (
      <div className="flex flex-col items-start gap-1">
        <Link href={`/admin/users/${user.id}`} className="font-semibold text-[#6535C8] hover:text-[#7C4DF1] hover:underline transition-colors">{user.username}</Link>
        {/* Team badge only for viewers who actually manage several teams */}
        {(myTeams === "all" || myTeams.length > 1) && (
          <span
            className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
            style={{
              background: user.team === "KING88" ? "#9333EA12" : user.team === "SKY24" ? "#3B82F612" : "#F9731612",
              border: `1px solid ${user.team === "KING88" ? "#9333EA2E" : user.team === "SKY24" ? "#3B82F62E" : "#F973162E"}`,
              color: user.team === "KING88" ? "#9333EA" : user.team === "SKY24" ? "#3B82F6" : "#F97316",
            }}
          >
            {user.team}
          </span>
        )}
      </div>
    ) },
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
        <Select value={teamFilter} onValueChange={(value) => { setTeamFilter(value || "all"); setPage(1); }}>
          <SelectTrigger style={{ width: 200 }} className="h-9 rounded-lg">
            <SelectValue placeholder="Team">
              {teamFilter === "all"
                ? "All teams"
                : teamFilter === "__none__"
                  ? "No teams assigned"
                  : `${teamFilter} players`}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {myTeams === "all" ? (
              <>
                <SelectItem value="all">All teams</SelectItem>
                <SelectItem value="KING88">KING88</SelectItem>
                <SelectItem value="SKY24">SKY24</SelectItem>
                <SelectItem value="B88">B88</SelectItem>
              </>
            ) : (
              myTeams.map((tm) => (
                <SelectItem key={tm} value={tm}>{tm}</SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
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
            <div className="space-y-1.5">
              {/* Team picker only for admins who can have multiple teams; a
                  single-team owner gets a fixed label instead */}
              {myTeams !== "all" && myTeams.length === 1 ? (
                <div className="flex items-center justify-between h-10 px-3 rounded-lg border border-[#E5E7EF] bg-[#F8F9FA]">
                  <span className="text-[12px] font-semibold text-[#3D4354]">Team</span>
                  <span
                    className="text-[11px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider"
                    style={{
                      background: myTeams[0] === "KING88" ? "#9333EA12" : myTeams[0] === "SKY24" ? "#3B82F612" : "#F9731612",
                      border: `1px solid ${myTeams[0] === "KING88" ? "#9333EA2E" : myTeams[0] === "SKY24" ? "#3B82F62E" : "#F973162E"}`,
                      color: myTeams[0] === "KING88" ? "#9333EA" : myTeams[0] === "SKY24" ? "#3B82F6" : "#F97316",
                    }}
                  >
                    {myTeams[0]}
                  </span>
                </div>
              ) : (
                <>
                  <label className="text-[12px] font-semibold text-[#3D4354]">Team *</label>
                  <Select value={formData.team} onValueChange={(value) => setFormData({ ...formData, team: value || "KING88" })}>
                    <SelectTrigger className="h-10 rounded-lg border-[#E5E7EF]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {myTeams === "all" ? (
                        <>
                          <SelectItem value="KING88">KING88</SelectItem>
                          <SelectItem value="SKY24">SKY24</SelectItem>
                          <SelectItem value="B88">B88</SelectItem>
                        </>
                      ) : (
                        myTeams.map((tm) => (
                          <SelectItem key={tm} value={tm}>{tm}</SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </>
              )}
              <p className="text-[11px] text-[#8A8FA3]">
                {myTeams !== "all" && myTeams.length === 1
                  ? `All accounts you create belong to ${myTeams[0]}.`
                  : "The account belongs to this team and can only play this team's game(s) and prize pools."}
              </p>
            </div>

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
        <DialogContent className="max-w-md p-0 gap-0 overflow-hidden ring-[#EAEBF1]">
          <DialogHeader className="px-6 pt-5 pb-4 border-b border-[#F1F2F6] flex flex-row items-center gap-3 space-y-0 text-left pr-14">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "linear-gradient(135deg, #10B981, #34D399)" }}>
              <Plus className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-[15px] font-bold text-[#1A1D27]">{t("dialogs.depositSpins")}</DialogTitle>
              <p className="text-[12px] text-[#8A8FA3] mt-0.5">Add spins to the account balance</p>
            </div>
          </DialogHeader>

          <div className="px-6 py-5 space-y-4">
            {depositError && (
              <div className="p-3 rounded-lg bg-[#FDF0F0] border border-[#F5D5D5] text-[12.5px] text-[#C43E3E]">
                {depositError}
              </div>
            )}

            {/* User summary */}
            {adjustingUser && (
              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#F8F9FA] border border-[#F1F2F6]">
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-[13px] font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #7C4DF1, #9B7CF6)" }}>
                  {(adjustingUser.firstName || adjustingUser.username).charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-[#1A1D27] truncate">
                    {adjustingUser.firstName} {adjustingUser.lastName || ""}
                  </p>
                  <p className="text-[12px] text-[#8A8FA3] truncate">{adjustingUser.username}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-[17px] font-bold text-[#6535C8] tabular-nums leading-tight">{adjustingUser.totalSpins}</p>
                  <p className="text-[10px] text-[#8A8FA3] uppercase tracking-[0.06em]">Current spins</p>
                </div>
              </div>
            )}

            {/* Condition (optional) */}
            {conditions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold text-[#3D4354]">
                  Condition <span className="font-normal text-[#8A8FA3]">(optional)</span>
                </label>
                <select
                  value={selectedCondition?.id || ""}
                  onChange={(e) => {
                    const c = conditions.find(x => x.id === e.target.value);
                    setSelectedCondition(c || null);
                    if (c) setDepositSpins(c.spinType === "FIXED" ? (c.maxSpins > 0 ? c.maxSpins : 1) : c.maxSpinsPerDay);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5E7EF] bg-white text-[13px] text-[#1A1D27] outline-none focus:border-[#7C4DF1] focus:ring-2 focus:ring-[#7C4DF1]/15 cursor-pointer transition-all"
                >
                  <option value="">No condition — plain deposit</option>
                  {conditions.filter(c => c.isActive).map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.spinType === "FIXED" ? `Fixed: ${c.maxSpins || "∞"}` : `Daily: ${c.maxSpinsPerDay}/day`})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Amount */}
            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-[#3D4354]">Number of Spins to Add</label>
              <Input
                type="number"
                min="1"
                value={depositSpins}
                onChange={(e) => { setDepositSpins(parseInt(e.target.value) || 0); setDepositError(null); }}
                className="h-11 rounded-lg border-[#E5E7EF] text-[15px] font-semibold text-[#1A1D27]"
              />
            </div>

            {/* Quick presets */}
            <div className="flex items-center gap-2">
              {[1, 10, 50, 100].map((n) => (
                <button
                  key={n}
                  onClick={() => setDepositSpins(n)}
                  className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors ${
                    depositSpins === n
                      ? "bg-[#EAF7EF] text-[#15803D] border-[#C9EDD5]"
                      : "bg-white text-[#5A6072] border-[#E5E7EF] hover:bg-[#F3F4F8]"
                  }`}
                >
                  +{n}
                </button>
              ))}
            </div>

            {/* Result preview */}
            {adjustingUser && (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#EAF7EF] border border-[#C9EDD5]">
                <span className="text-[12.5px] font-medium text-[#15803D]">After deposit</span>
                <span className="text-[14px] font-bold text-[#15803D] tabular-nums">
                  {adjustingUser.totalSpins} → {adjustingUser.totalSpins + (depositSpins > 0 ? depositSpins : 0)}
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="px-6 py-4 gap-2 bg-[#FAFAFC] border-t border-[#F1F2F6]">
            <Button
              variant="outline"
              onClick={() => setIsDepositDialogOpen(false)}
              className="h-10 rounded-xl border-[#E5E7EF] hover:bg-[#F3F4F8]"
            >
              {t("dialogs.cancel")}
            </Button>
            <Button
              onClick={handleDepositSpins}
              disabled={isDepositing || !depositSpins || depositSpins <= 0}
              className="h-10 rounded-xl text-white font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: "linear-gradient(135deg, #10B981 0%, #34D399 100%)" }}
            >
              {isDepositing ? "Depositing..." : t("dialogs.deposit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Withdraw Dialog */}
      <Dialog open={isWithdrawDialogOpen} onOpenChange={setIsWithdrawDialogOpen}>
        <DialogContent className="max-w-md p-0 gap-0 overflow-hidden ring-[#EAEBF1]">
          <DialogHeader className="px-6 pt-5 pb-4 border-b border-[#F1F2F6] flex flex-row items-center gap-3 space-y-0 text-left pr-14">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "linear-gradient(135deg, #EF4444, #F87171)" }}>
              <Trash2 className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-[15px] font-bold text-[#1A1D27]">{t("dialogs.withdrawSpins")}</DialogTitle>
              <p className="text-[12px] text-[#8A8FA3] mt-0.5">Remove spins from the account balance</p>
            </div>
          </DialogHeader>

          {adjustingUser && (
            <div className="px-6 py-5 space-y-4">
              {/* User summary */}
              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#F8F9FA] border border-[#F1F2F6]">
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-[13px] font-bold flex-shrink-0" style={{ background: "linear-gradient(135deg, #7C4DF1, #9B7CF6)" }}>
                  {(adjustingUser.firstName || adjustingUser.username).charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-[#1A1D27] truncate">
                    {adjustingUser.firstName} {adjustingUser.lastName || ""}
                  </p>
                  <p className="text-[12px] text-[#8A8FA3] truncate">{adjustingUser.username}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-[17px] font-bold text-[#6535C8] tabular-nums leading-tight">{adjustingUser.totalSpins}</p>
                  <p className="text-[10px] text-[#8A8FA3] uppercase tracking-[0.06em]">Current spins</p>
                </div>
              </div>

              {/* Amount */}
              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold text-[#3D4354]">Number of Spins to Withdraw</label>
                <Input
                  type="number"
                  min="1"
                  max={adjustingUser.totalSpins}
                  value={withdrawSpins}
                  onChange={(e) => setWithdrawSpins(parseInt(e.target.value) || 0)}
                  className="h-11 rounded-lg border-[#E5E7EF] text-[15px] font-semibold text-[#1A1D27]"
                />
                <p className="text-[11.5px] text-[#8A8FA3]">Cannot exceed the current balance ({adjustingUser.totalSpins})</p>
              </div>

              {/* Result preview */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#FDF0F0] border border-[#F5D5D5]">
                <span className="text-[12.5px] font-medium text-[#C43E3E]">After withdraw</span>
                <span className="text-[14px] font-bold text-[#C43E3E] tabular-nums">
                  {adjustingUser.totalSpins} → {Math.max(0, adjustingUser.totalSpins - Math.max(0, withdrawSpins))}
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="px-6 py-4 gap-2 bg-[#FAFAFC] border-t border-[#F1F2F6]">
            <Button
              variant="outline"
              onClick={() => setIsWithdrawDialogOpen(false)}
              className="h-10 rounded-xl border-[#E5E7EF] hover:bg-[#F3F4F8]"
            >
              {t("dialogs.cancel")}
            </Button>
            <Button
              onClick={handleWithdrawSpins}
              disabled={isWithdrawing || !adjustingUser || !withdrawSpins || withdrawSpins <= 0 || withdrawSpins > adjustingUser.totalSpins}
              className="h-10 rounded-xl text-white font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: "linear-gradient(135deg, #EF4444 0%, #F87171 100%)" }}
            >
              {isWithdrawing ? "Withdrawing..." : t("dialogs.withdraw")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}