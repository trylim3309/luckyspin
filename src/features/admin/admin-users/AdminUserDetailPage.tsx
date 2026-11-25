"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import AdminUserEditDialog from "@/features/admin/admin-users/AdminUserEditDialog";

import { ROLE_COLORS, ROLE_LABELS, roleInitials, type Role } from "@/features/admin/admin-users/staff-roles";

interface AdminUser {
  id: string;
  name: string;
  fullName: string | null;
  role: Role;
  permissions: string[];
  teams: string[];
  isActive: boolean;
  createdAt: string;
  photoUrl?: string | null;
}

const TEAM_COLORS: Record<string, string> = {
  KING88: "#9333EA",
  SKY24: "#3B82F6",
  B88: "#F97316",
};

const PERMISSION_LABELS: Record<string, string> = {
  prizes: "Prizes Management",
  conditions: "Spin Conditions",
  result_control: "Result Control",
  users: "Accounts",
  spin_history: "Spin History",
  promotions: "Promotions",
  team: "Team Management",
  settings: "Settings",
  customers: "Customers",
};

export default function AdminUserDetailPage() {
  const params = useParams();
  const userId = params.id as string;
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const router = useRouter();

  useEffect(() => {
    // Direct-URL guard: managers with "settings" see any profile; everyone
    // else may view their own profile page only.
    fetch("/api/admin/me", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        const a = data?.admin;
        const ok =
          a?.role === "SUPER_ADMIN" ||
          !a?.permissions ||
          (a.permissions.length === 0 ? true : a.permissions.includes("settings")) ||
          a?.id === userId;
        setCanManage(
          (a?.role === "SUPER_ADMIN" ||
            !a?.permissions ||
            (a.permissions.length === 0 ? true : a.permissions.includes("settings"))) ??
            false
        );
        if (!ok) router.push("/admin/dashboard");
      })
      .catch(() => {});
  }, [router, userId]);

  useEffect(() => {
    fetch(`/api/admin/admin-users?id=${userId}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed"))))
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setIsLoading(false));
  }, [userId]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#2563EB]/25 border-t-[#2563EB]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-3">
        <p className="text-[#5A6172] text-sm">Account not found.</p>
        <Link href="/admin/admin-users" className="text-[13px] font-semibold text-[#2563EB] hover:underline">
          ← Back to accounts
        </Link>
      </div>
    );
  }

  const color = ROLE_COLORS[user.role] || "#6B7280";
  const initials = roleInitials(user);
  const teams = user.teams && user.teams.length > 0 ? user.teams : ["KING88"];

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-5">
        <Link
          href="/admin/admin-users"
          className="w-9 h-9 rounded-lg border border-[#E5E7EF] bg-white inline-flex items-center justify-center text-[#5A6172] hover:text-[#2563EB] hover:border-[#2563EB]/40 transition-colors"
        >
          <ArrowLeft className="w-4.5 h-4.5" />
        </Link>
        <h1 className="text-[17px] font-bold text-[#1A1D27] tracking-tight">Account Profile</h1>
      </div>

      <div className="bg-white rounded-2xl border border-[#EAECF2] shadow-sm overflow-hidden">
        <div
          className="h-20"
          style={{ background: `linear-gradient(120deg, ${color}33, ${color}0D 60%, transparent)` }}
        />
        <div className="px-6 pb-6 -mt-10 text-center">
          <div
            className="w-20 h-20 rounded-full overflow-hidden inline-flex items-center justify-center text-[24px] font-bold ring-4 ring-white"
            style={{
              background: user.photoUrl ? "#fff" : `linear-gradient(135deg, ${color}26, ${color}45)`,
              border: `2px solid ${color}55`,
              color,
            }}
          >
            {user.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.photoUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              initials || "?"
            )}
          </div>
          <h2 className="text-[18px] font-bold text-[#1A1D27] mt-3">{user.fullName || user.name}</h2>
          <p className="text-[13px] text-[#8A8FA3]">@{user.name}</p>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold mt-2.5" style={{ background: `${color}12`, border: `1px solid ${color}2E`, color }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
            {ROLE_LABELS[user.role] || user.role}
          </div>
          <div
            className={"inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold mt-2.5 ml-1.5 " + (user.isActive ? "bg-[#10B98114] text-[#10B981] border border-[#10B98138]" : "bg-[#EF444414] text-[#EF4444] border border-[#EF444438]")}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {user.isActive ? "Active" : "Inactive"}
          </div>
        </div>

        <div className="px-6 pb-6 space-y-4 border-t border-slate-100 pt-5">
          <div>
            <p className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider mb-2">Teams</p>
            <div className="flex flex-wrap gap-1.5">
              {teams.map((t) => {
                const tc = TEAM_COLORS[t] || "#F97316";
                return (
                  <span
                    key={t}
                    className="text-[10.5px] px-2 py-1 rounded-md font-bold uppercase tracking-wider"
                    style={{ background: `${tc}12`, border: `1px solid ${tc}2E`, color: tc }}
                  >
                    {t}
                  </span>
                );
              })}
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider mb-2">Permissions</p>
            <div className="flex flex-wrap gap-1.5">
              {(user.permissions.length > 0 ? user.permissions : []).map((k) => (
                <span
                  key={k}
                  className="text-[11px] px-2 py-1 rounded-md bg-[#F8FAFC] border border-[#EAECF2] text-[#3D4354]"
                >
                  {PERMISSION_LABELS[k] || k}
                </span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <p className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider mb-1">Created</p>
              <p className="text-[13px] text-[#3D4354]">{new Date(user.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider mb-1">Login ID</p>
              <p className="text-[13px] text-[#3D4354]">@{user.name}</p>
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              className="h-9 rounded-lg text-white font-semibold text-[13px] px-5 shadow-md shadow-[#2563EB]/20 transition-all hover:shadow-[#2563EB]/35 hover:-translate-y-px inline-flex items-center"
              style={{ background: "linear-gradient(135deg, #1D4ED8 0%, #8B5CF6 100%)" }}
            >
              Edit Account
            </button>
          </div>
        </div>
      </div>

      <AdminUserEditDialog
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        editingUser={user}
        rolePermissions={{}}
        selfEdit={!canManage || undefined}
        onSaved={(updated) => {
          setUser((u) => ({ ...(u as AdminUser), ...updated, photoUrl: updated.photoUrl ?? null }));
        }}
      />
    </div>
  );
}
