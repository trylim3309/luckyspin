"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CalendarClock,
  Coins,
  Shield,
  ShieldCheck,
  Gift,
  Settings,
  Volume2,
  FileText,
  History,
  Tag,
  Handshake,
  Users,
  Atom,
  Check,
  Info,
  Target,
  Network,
} from "lucide-react";

type Role = "SUPER_ADMIN" | "ADMIN" | "AGENT" | "TEAM_LEADER" | "MANAGER" | "VIEWER";

const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  AGENT: "Agent",
  TEAM_LEADER: "Team Leader",
  MANAGER: "Manager",
  VIEWER: "Viewer",
};

const ROLE_SHORT: Record<Role, string> = {
  SUPER_ADMIN: "SA",
  ADMIN: "AD",
  AGENT: "AG",
  TEAM_LEADER: "TL",
  MANAGER: "MG",
  VIEWER: "VW",
};

const ROLE_COLORS: Record<Role, { base: string; gradient: string }> = {
  SUPER_ADMIN: { base: "#9333EA", gradient: "linear-gradient(135deg, #9333EA, #C084FC)" },
  ADMIN: { base: "#1D4ED8", gradient: "linear-gradient(135deg, #1D4ED8, #8B5CF6)" },
  AGENT: { base: "#3B82F6", gradient: "linear-gradient(135deg, #3B82F6, #60A5FA)" },
  TEAM_LEADER: { base: "#10B981", gradient: "linear-gradient(135deg, #10B981, #6EE7B7)" },
  MANAGER: { base: "#F59E0B", gradient: "linear-gradient(135deg, #F59E0B, #FBBF24)" },
  VIEWER: { base: "#6B7280", gradient: "linear-gradient(135deg, #6B7280, #9CA3AF)" },
};

const PERMISSION_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  prizes: Gift,
  conditions: Settings,
  result_control: Volume2,
  users: FileText,
  spin_history: History,
  promotions: Tag,
  sale_commission: Target,
  team: Handshake,
  settings: Atom,
  customers: Users,
  sb24: Network,
  sb24_api_configurations: Network,
  sb24_daily_reports: CalendarClock,
  sb24_cash_back: Coins,
};

const PERMISSIONS = [
  { key: "prizes", label: "Prizes Management", description: "Create, edit, delete prizes" },
  { key: "conditions", label: "Spin Conditions", description: "Manage spin rules and limits" },
  { key: "result_control", label: "Result Control", description: "Override spin outcomes" },
  { key: "users", label: "Accounts", description: "Manage admin user accounts" },
  { key: "spin_history", label: "Spin History", description: "View all spin records" },
  { key: "promotions", label: "Promotions", description: "Manage promotional campaigns" },
  { key: "sale_commission", label: "Sale Commission", description: "Manage sale commission prize plans" },
  { key: "team", label: "Team Management", description: "View team stats and leaderboard" },
  { key: "settings", label: "Settings", description: "Configure system settings" },
  { key: "customers", label: "Customers", description: "Manage customer CRM" },
  { key: "sb24", label: "SB24 (all pages)", description: "Full SB24 access — API Configurations, Daily Reports and Cash Back" },
  { key: "sb24_api_configurations", label: "SB24 — API Configurations", description: "Manage SB24 API connections per team" },
  { key: "sb24_daily_reports", label: "SB24 — Daily Reports", description: "View the SB24 daily ledger and verification" },
  { key: "sb24_cash_back", label: "SB24 — Cash Back Report", description: "View the cash back (account detail) report" },
];

export default function RolesPage() {
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchPermissions();
  }, []);

  const fetchPermissions = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/roles");
      const data = await res.json();
      setRolePermissions(data.roles);
      setIsDirty(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTogglePermission = (permissionKey: string) => {
    if (!selectedRole) return;

    const current = rolePermissions[selectedRole] || [];
    const updated = current.includes(permissionKey)
      ? current.filter(p => p !== permissionKey)
      : [...current, permissionKey];

    setRolePermissions({
      ...rolePermissions,
      [selectedRole]: updated,
    });
    setIsDirty(true);
    setSaved(false);
  };

  const handleSelectAll = () => {
    if (!selectedRole) return;
    setRolePermissions({
      ...rolePermissions,
      [selectedRole]: PERMISSIONS.map(p => p.key),
    });
    setIsDirty(true);
    setSaved(false);
  };

  const handleClearAll = () => {
    if (!selectedRole) return;
    setRolePermissions({
      ...rolePermissions,
      [selectedRole]: [],
    });
    setIsDirty(true);
    setSaved(false);
  };

  const handleSave = async () => {
    if (!selectedRole) return;

    setIsSaving(true);
    try {
      await fetch("/api/admin/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: selectedRole,
          permissions: rolePermissions[selectedRole] || [],
        }),
      });
      setIsDirty(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setIsSaving(false);
    }
  };

  const selectedPermissions = selectedRole ? (rolePermissions[selectedRole] || []) : [];

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <ShieldCheck className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold text-[#212529]">Role Permissions</h1>
          <p className="text-[14px] text-[#6B7280] mt-0.5">
            Configure default permissions for each role
          </p>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* Role List */}
        <div className="w-full lg:w-72 flex-shrink-0 bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-[#E2E8F0]">
            <h2 className="text-[14px] font-semibold text-[#495057]">Roles</h2>
            <p className="text-[12px] text-[#6B7280]">Select a role to configure</p>
          </div>
          <div className="p-2 space-y-0.5">
            {(Object.keys(ROLE_LABELS) as Role[]).map((role) => {
              const active = selectedRole === role;
              const meta = ROLE_COLORS[role];
              const count = rolePermissions[role]?.length || 0;
              return (
                <button
                  key={role}
                  onClick={() => setSelectedRole(role)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all text-left ${
                    active ? "bg-[#1D4ED8]/[0.07]" : "hover:bg-[#F4F5F7]"
                  }`}
                >
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-[12px] font-bold flex-shrink-0"
                    style={{ background: meta.gradient }}
                  >
                    {ROLE_SHORT[role]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className={`text-[13.5px] font-semibold truncate ${active ? "text-[#1D4ED8]" : "text-[#212529]"}`}>
                      {ROLE_LABELS[role]}
                    </div>
                    <div className="text-[11.5px] text-[#6B7280]">
                      {count} permission{count !== 1 ? "s" : ""}
                    </div>
                  </div>
                  {active && <Check className="w-4 h-4 text-[#1D4ED8] flex-shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Permissions Panel */}
        <div className="flex-1 min-w-0 bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm w-full">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
            {selectedRole ? (
              <>
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ background: ROLE_COLORS[selectedRole].gradient }}
                  >
                    <Shield className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#212529]">
                      {ROLE_LABELS[selectedRole]}
                    </h2>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-full font-semibold"
                        style={{
                          background: ROLE_COLORS[selectedRole].base + "14",
                          color: ROLE_COLORS[selectedRole].base,
                        }}
                      >
                        {selectedRole}
                      </span>
                      <span className="text-[12px] text-[#6B7280]">
                        {selectedPermissions.length} of {PERMISSIONS.length} permissions
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isDirty && (
                    <span className="flex items-center gap-1.5 text-[12px] text-[#92400E] bg-[#FEF3C7] px-2.5 py-1 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                      Unsaved changes
                    </span>
                  )}
                  <div className="flex items-center rounded-lg border border-[#E2E8F0] overflow-hidden">
                    <button
                      onClick={handleSelectAll}
                      className="px-3 py-1.5 text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] transition-colors"
                    >
                      Select all
                    </button>
                    <div className="w-px self-stretch bg-[#E2E8F0]" />
                    <button
                      onClick={handleClearAll}
                      className="px-3 py-1.5 text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] transition-colors"
                    >
                      Clear
                    </button>
                  </div>
                  <Button
                    onClick={handleSave}
                    disabled={isSaving || !isDirty}
                    className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90 disabled:opacity-40"
                  >
                    {isSaving ? "Saving..." : saved ? "✓ Saved" : "Save Changes"}
                  </Button>
                </div>
              </>
            ) : (
              <div>
                <h2 className="text-[15px] font-semibold text-[#212529]">Permissions</h2>
                <p className="text-[12px] text-[#6B7280]">Select a role to view and edit its permissions</p>
              </div>
            )}
          </div>

          {/* Panel body */}
          {selectedRole ? (
            <div className="p-5">
              {selectedRole === "SUPER_ADMIN" && (
                <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#F0EAFE] border border-[#DDD0FA]">
                  <Info className="w-4 h-4 text-[#1D4ED8] flex-shrink-0 mt-0.5" />
                  <p className="text-[12.5px] text-[#55318F] leading-relaxed">
                    Super Admin has full access to all admin pages by default — individual permission
                    settings are informational only.
                  </p>
                </div>
              )}

              {/* Progress bar */}
              <div className="mb-5">
                <div className="h-1.5 bg-[#F4F5F7] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] rounded-full transition-all duration-300"
                    style={{ width: `${(selectedPermissions.length / PERMISSIONS.length) * 100}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {PERMISSIONS.map((perm) => {
                  const checked = selectedPermissions.includes(perm.key);
                  const Icon = PERMISSION_ICONS[perm.key] || Shield;
                  return (
                    <label
                      key={perm.key}
                      className={`group flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all ${
                        checked
                          ? "border-[#1D4ED8] bg-[#1D4ED8]/[0.04] shadow-[0_2px_10px_rgba(29,78,216,0.1)]"
                          : "border-[#E2E8F0] hover:border-[#C4B5FD] hover:bg-[#FAFAFE]"
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
                          checked
                            ? "bg-[#1D4ED8]/10 text-[#1D4ED8]"
                            : "bg-[#F4F5F7] text-[#A0A0B2] group-hover:text-[#6B7280]"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className={`text-[13.5px] font-semibold ${checked ? "text-[#495057]" : "text-[#212529]"}`}>
                          {perm.label}
                        </div>
                        <div className="text-[12px] text-[#6B7280] mt-0.5 leading-snug">
                          {perm.description}
                        </div>
                      </div>
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => handleTogglePermission(perm.key)}
                        className="mt-0.5 data-[state=checked]:bg-[#1D4ED8] data-[state=checked]:border-[#1D4ED8]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-16 h-16 rounded-full bg-[#F4F5F7] flex items-center justify-center mb-4">
                <Shield className="w-8 h-8 text-[#E2E8F0]" />
              </div>
              <p className="text-[14px] text-[#6B7280]">No role selected</p>
              <p className="text-[12px] text-[#A0A0B2] mt-1">
                Select a role from the list to edit its permissions
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
