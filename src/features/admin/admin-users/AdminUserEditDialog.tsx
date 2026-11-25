"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  downscaleToDataUrl,
  PERMISSIONS,
  ROLE_COLORS,
  ROLE_DEFAULT_PERMISSIONS,
  ROLE_LABELS,
  roleInitials,
  type Role,
} from "./staff-roles";

export interface AdminUser {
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

export default function AdminUserEditDialog({
  open,
  onOpenChange,
  editingUser,
  rolePermissions,
  onSaved,
  selfEdit = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingUser: AdminUser | null;
  rolePermissions: Record<string, string[]>;
  onSaved: (user: AdminUser) => void;
  selfEdit?: boolean;
}) {
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [formData, setFormData] = useState<{
    name: string;
    fullName: string;
    password: string;
    role: Role;
    teams: string[];
    permissions?: string[];
    isActive: boolean;
    photoUrl?: string | null;
  }>({
    name: "",
    fullName: "",
    password: "",
    role: "AGENT",
    teams: ["KING88"],
    isActive: true,
    photoUrl: null,
  });

  const roleColor = ROLE_COLORS[formData.role] || "#6B7280";
  const dialogInitials = formData.photoUrl
    ? ""
    : roleInitials({ name: formData.name, fullName: formData.fullName });

  // Prefill whenever the dialog opens for a user
  const prefill = (user: AdminUser | null) => {
    setAvatarPreview(user?.photoUrl || null);
    setFormData({
      name: user?.name || "",
      fullName: user?.fullName || "",
      password: "",
      role: (user?.role as Role) || "AGENT",
      teams: user?.teams && user.teams.length > 0 ? user.teams : ["KING88"],
      permissions: user?.permissions && user.permissions.length > 0 ? user.permissions : (rolePermissions[user?.role as Role] || ROLE_DEFAULT_PERMISSIONS.AGENT),
      isActive: user ? (user.isActive ?? true) : true,
      photoUrl: user?.photoUrl || null,
    });
  };
  // expose prefill through an effect-free API: refill on each open
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editingUser?.id || "new")) {
    setOpenedFor(editingUser?.id || "new");
    prefill(editingUser);
  }
  if (!open && openedFor !== null) setOpenedFor(null);

  const handleRoleChange = (newRole: Role) => {
    const currentPerms = formData.permissions || [];
    const defaultPerms = rolePermissions[newRole] || ROLE_DEFAULT_PERMISSIONS[newRole] || [];
    setFormData({
      ...formData,
      role: newRole,
      permissions:
        currentPerms.length === 0 ||
        (currentPerms.length === defaultPerms.length && currentPerms.every((p, i) => p === defaultPerms[i]))
          ? defaultPerms
          : currentPerms,
    });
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
      body.photoUrl = selfEdit ? formData.photoUrl ?? null : (formData.photoUrl ?? null);
      if (formData.password) body.password = formData.password;
      if (!selfEdit) {
        if (formData.permissions && formData.permissions.length > 0) {
          body.permissions = formData.permissions;
        }
        body.isActive = formData.isActive;
      }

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
      const data = await response.json();
      onOpenChange(false);
      onSaved(data.user);
    } catch (error) {
      console.error("Failed to save user:", error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-white border-0 shadow-2xl rounded-2xl max-h-[92vh]">
        <div className="px-6 pt-5 pb-3 text-center border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white">
          <DialogTitle className="text-[16px] font-bold text-[#1A1D27] tracking-tight">
            {editingUser ? "Edit Account" : "Create New Account"}
          </DialogTitle>
          <p className="text-[11.5px] text-[#868D9E] mt-0.5">
            {editingUser ? "Update the account details below" : "Add a new admin or agent to the team"}
          </p>
        </div>
        <div className="px-6 pt-4 pb-1">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div
                className="w-[64px] h-[64px] rounded-full overflow-hidden inline-flex items-center justify-center text-[18px] font-bold"
                style={{
                  background: avatarPreview ? "#ffffff" : `linear-gradient(135deg, ${roleColor}26, ${roleColor}45)`,
                  border: `2px solid ${roleColor}55`,
                  color: roleColor,
                  boxShadow: `0 6px 16px ${roleColor}22`,
                }}
              >
                {avatarPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarPreview} alt="" className="w-full h-full object-cover" />
                ) : (
                  dialogInitials || "?"
                )}
              </div>
              <label
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#2563EB] text-white inline-flex items-center justify-center cursor-pointer shadow-md ring-2 ring-white hover:bg-[#1D4ED8] transition-colors"
                title={avatarPreview ? "Change photo" : "Upload photo"}
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setIsUploadingAvatar(true);
                      downscaleToDataUrl(f, 192)
                        .then((dataUrl) => {
                          setAvatarPreview(dataUrl);
                          setFormData((d) => ({ ...d, photoUrl: dataUrl }));
                        })
                        .catch(() => alert("Failed to load image"))
                        .finally(() => setIsUploadingAvatar(false));
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <div className="flex flex-col gap-2 w-full">
                <Input
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  placeholder="Full name"
                  disabled={selfEdit}
                  style={{ opacity: selfEdit ? 0.6 : 1, pointerEvents: selfEdit ? "none" : "auto" }}
                  className="h-8.5 rounded-lg border-[#E5E7EF] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/10 text-[13px]"
                />
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Username * (login id)"
                  disabled={selfEdit}
                  style={{ opacity: selfEdit ? 0.6 : 1, pointerEvents: selfEdit ? "none" : "auto" }}
                  className="h-8.5 rounded-lg border-[#E5E7EF] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/10 text-[13px]"
                />
              <div className="flex items-center gap-2">
                <Input
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={editingUser ? "New password — leave blank to keep current" : "Password *"}
                  className="h-8.5 rounded-lg border-[#E5E7EF] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/10 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setAvatarPreview(null);
                    setFormData((d) => ({ ...d, photoUrl: null }));
                  }}
                  className={`text-[11px] font-semibold text-[#3D4354] hover:text-red-600 transition-colors whitespace-nowrap ${avatarPreview ? "" : "hidden"}`}
                >
                  Remove photo
                </button>
              </div>
            </div>
          </div>
          <div style={{ opacity: selfEdit ? 0.6 : 1, pointerEvents: selfEdit ? "none" : "auto" }} className="flex items-center gap-2 mt-3">
            <select
              value={formData.role}
              onChange={(e) => handleRoleChange(e.target.value as Role)}
              className="flex-1 h-8.5 px-2.5 rounded-lg border border-[#E5E7EF] bg-white text-[12.5px] font-medium text-[#1A1D27] focus:border-[#2563EB] focus:outline-none"
            >
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
            <div className="inline-flex rounded-lg overflow-hidden border border-[#EAECF2] shrink-0">
              {([true, false] as const).map((active) => {
                const on = formData.isActive === active;
                return (
                  <label
                    key={String(active)}
                    className="inline-flex items-center gap-1.5 px-3.5 h-8.5 cursor-pointer text-[11.5px] font-bold transition-colors"
                    style={{ background: on ? (active ? "#10B98114" : "#EF444414") : "#F8FAFC", color: on ? (active ? "#10B981" : "#EF4444") : "#8A8FA3" }}
                  >
                    <input
                      type="radio"
                      className="hidden"
                      checked={on}
                      onChange={() => setFormData({ ...formData, isActive: active })}
                    />
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: "currentColor" }} />
                    {active ? "Active" : "Inactive"}
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 mt-2.5">
            {["KING88", "SKY24", "B88"].map((t) => {
              const on = formData.teams?.includes(t) || false;
              const tc = t === "KING88" ? "#9333EA" : t === "SKY24" ? "#3B82F6" : "#F97316";
              return (
                <label
                  key={t}
                  className={`flex-1 inline-flex items-center justify-center h-8.5 rounded-lg text-[12px] font-bold transition-all ${selfEdit ? "cursor-default" : "cursor-pointer"}`}
                  style={{
                    background: on ? `${tc}14` : "#F8FAFC",
                    border: `1.5px solid ${on ? `${tc}66` : "#EAECF2"}`,
                    color: on ? tc : "#8A8FA3",
                  }}
                >
                  <input
                    type="checkbox"
                    className="hidden"
                    checked={on}
                    disabled={selfEdit}
                    onChange={(e) => {
                      const current = formData.teams || [];
                      const updated = e.target.checked
                        ? [...current, t]
                        : current.filter(tm => tm !== t);
                      setFormData({ ...formData, teams: updated });
                    }}
                  />
                  {t}
                </label>
              );
            })}
          </div>
          <div className="mt-2.5 p-2.5 rounded-xl border border-[#EAECF2] bg-[#F8FAFC]">
            <div className="grid grid-cols-3 gap-x-3 gap-y-1">
              {PERMISSIONS.map((perm) => {
                const on = formData.permissions?.includes(perm.key) || false;
                return (
                  <label key={perm.key} style={{ cursor: selfEdit ? "default" : "pointer" }} className="inline-flex items-center gap-1.5 group min-w-0">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={selfEdit}
                      onChange={(e) => {
                        const current = formData.permissions || [];
                        const updated = e.target.checked
                          ? [...current, perm.key]
                          : current.filter(p => p !== perm.key);
                        setFormData({ ...formData, permissions: updated });
                      }}
                      className="w-3.5 h-3.5 rounded accent-[#2563EB] shrink-0"
                    />
                    <span className={`text-[11.5px] truncate ${on ? "font-semibold text-[#1A1D27]" : "text-[#5A6172] group-hover:text-[#1A1D27]"}`}>
                      {perm.label}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        <DialogFooter className="px-6 py-3.5 bg-[#FAFBFD] border-t border-slate-100 !justify-between !mx-0 !mb-0 rounded-b-2xl">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="h-9.5 rounded-lg text-[#5A6172] hover:bg-slate-100 hover:text-[#1A1D27] px-4"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            className="h-9.5 rounded-lg text-white font-semibold px-6 shadow-lg shadow-[#2563EB]/25 transition-all hover:shadow-[#2563EB]/40 hover:-translate-y-px"
            style={{ background: "linear-gradient(135deg, #1D4ED8 0%, #8B5CF6 100%)" }}
          >
            {editingUser ? "Update Account" : "Create Account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
