"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/admin/DataTable";
import { Plus, Edit, Trash2, X, Check, Clock, ToggleLeft, ToggleRight, Tag } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import useSWR from "swr";

interface Promotion {
  id: string;
  title: string;
  description: string | null;
  remarks: string | null;
  imageUrl: string | null;
  hasImage?: boolean;
  type: string;
  discount: number;
  gameType?: string | null;
  slug?: string | null;
  spinConditionId?: string | null;
  team: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isClosed: boolean;
  createdAt: string;
  _count?: { prizes: number; spinResults: number };
}

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

export default function PromotionsPage() {
  const router = useRouter();
  const { data, isLoading, mutate } = useSWR<{ promotions: Promotion[] }>("/api/admin/promotions", fetcher);
  const { data: conditionsData } = useSWR<{ conditions: Array<{ id: string; name: string; spinType: string; maxSpins: number; maxSpinsPerDay: number; isActive: boolean }> }>(
    "/api/admin/conditions",
    fetcher
  );
  const activeConditions = (conditionsData?.conditions || []).filter(c => c.isActive);
  const promotions = data?.promotions || [];

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPromotion, setEditingPromotion] = useState<Promotion | null>(null);
  const [filterTeam, setFilterTeam] = useState<string>("all");

  const filteredPromotions = filterTeam === "all"
    ? promotions
    : promotions.filter(p => p.team === filterTeam);

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    remarks: "",
    imageUrl: "",
    type: "DISCOUNT",
    discount: 0,
    gameType: "" as string,
    spinConditionId: "" as string,
    team: "KING88",
    startDate: "",
    endDate: "",
    isActive: true,
  });

  const handleOpenDialog = async (promotion?: Promotion) => {
    if (promotion) {
      // The list response intentionally omits the multi-MB base64 image; fetch
      // the full row so saving doesn't wipe the existing image.
      let full = promotion;
      try {
        const res = await fetch(`/api/admin/promotions?id=${promotion.id}`, { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (data.promotions?.[0]) full = data.promotions[0];
        }
      } catch (error) {
        console.error("Failed to load full promotion:", error);
      }
      setEditingPromotion(full);
      setFormData({
        title: full.title,
        description: full.description || "",
        remarks: full.remarks || "",
        imageUrl: full.imageUrl || "",
        type: full.type,
        discount: full.discount,
        gameType: full.gameType || "",
        spinConditionId: full.spinConditionId || "",
        team: full.team,
        startDate: full.startDate.split("T")[0],
        endDate: full.endDate.split("T")[0],
        isActive: full.isActive,
      });
    } else {
      setEditingPromotion(null);
      const today = new Date().toISOString().split("T")[0];
      setFormData({
        title: "",
        description: "",
        remarks: "",
        imageUrl: "",
        type: "DISCOUNT",
        discount: 0,
        gameType: "",
        spinConditionId: "",
        team: "KING88",
        startDate: today,
        endDate: today,
        isActive: true,
      });
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.title.trim() || !formData.startDate || !formData.endDate) {
      alert("Title, start date, and end date are required");
      return;
    }

    try {
      const url = editingPromotion ? "/api/admin/promotions" : "/api/admin/promotions";
      const method = editingPromotion ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingPromotion ? { id: editingPromotion.id, ...formData } : formData),
        credentials: "include",
      });

      if (response.ok) {
        mutate();
        setIsDialogOpen(false);
      } else {
        const data = await response.json();
        alert(data.error || "Failed to save promotion");
      }
    } catch (error) {
      console.error("Failed to save promotion:", error);
      alert("Failed to save promotion");
    }
  };

  const handleToggleActive = async (promotion: Promotion) => {
    try {
      await fetch("/api/admin/promotions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: promotion.id, isActive: !promotion.isActive }),
        credentials: "include",
      });
      mutate();
    } catch (error) {
      console.error("Failed to toggle promotion:", error);
    }
  };

  const handleClosePromotion = async (promotion: Promotion) => {
    try {
      await fetch("/api/admin/promotions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: promotion.id, isClosed: !promotion.isClosed }),
        credentials: "include",
      });
      mutate();
    } catch (error) {
      console.error("Failed to close promotion:", error);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Tag style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Promotions</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Manage your marketing promotions</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Select value={filterTeam} onValueChange={(value) => setFilterTeam(value || "all")}>
            <SelectTrigger style={{ width: 160 }} className="rounded-xl" >
              <SelectValue placeholder="Filter by team">
                {filterTeam !== "all" ? filterTeam : "All Teams"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Teams</SelectItem>
              <SelectItem value="KING88">KING88</SelectItem>
              <SelectItem value="SKY24">SKY24</SelectItem>
              <SelectItem value="B88">B88</SelectItem>
            </SelectContent>
          </Select>
          <Button
            onClick={() => handleOpenDialog()}
            className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
            style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Promotion
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : filteredPromotions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center mb-4">
            <Tag style={{ width: 24, height: 24, color: "#B9A6F3" }} />
          </div>
          <p className="text-[13.5px] font-medium text-[#5A6072]">No promotions yet</p>
          <p className="text-[12px] text-[#A0A4B6] mt-1">Marketing promotions for your campaigns appear here</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPromotions.map((promotion) => {
            const teamColor = promotion.team === "KING88" ? "#9333EA" : promotion.team === "SKY24" ? "#3B82F6" : "#F97316";
            const closed = promotion.isClosed;
            const inactive = !promotion.isActive;
            const now = new Date();
            const sDate = new Date(promotion.startDate);
            const eDate = new Date(promotion.endDate);
            const upcoming = !closed && !inactive && now < sDate;
            const expired = !closed && !inactive && now > eDate;
            const running = !closed && !inactive && !upcoming && !expired;
            const status = closed
              ? { label: "Closed", bg: "#FDF0F0", bd: "#F5D5D5", fg: "#C43E3E" }
              : upcoming
              ? { label: "Upcoming", bg: "#EFF5FE", bd: "#D5E2F5", fg: "#2563EB" }
              : running
              ? { label: "Active", bg: "#EAF7EF", bd: "#C9EDD5", fg: "#15803D" }
              : { label: "Expired", bg: "#F5F6FA", bd: "#EAEBF1", fg: "#5A6072" };
            return (
              <div
                key={promotion.id}
                className="group bg-white rounded-2xl border border-[#EAEBF1] p-4 shadow-[0_1px_3px_rgba(15,20,40,0.05)] hover:border-[#E0D5FB] hover:shadow-[0_10px_28px_-12px_rgba(124,77,241,0.20)] transition-all"
              >
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => router.push(`/admin/promotions/${promotion.id}`)}
                    className="w-14 h-14 rounded-xl flex items-center justify-center overflow-hidden flex-shrink-0 bg-slate-100 transition-transform group-hover:scale-105"
                    title="Open promotion"
                  >
                    {promotion.hasImage ? (
                      <img src={`/api/admin/promotions/image?id=${promotion.id}`} alt={promotion.title} className="w-full h-full object-cover" />
                    ) : (
                      <Tag style={{ width: 22, height: 22, color: "#9BA0B2" }} />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <button
                      onClick={() => router.push(`/admin/promotions/${promotion.id}`)}
                      className="text-left text-[14px] font-semibold text-[#1A1D27] hover:text-[#6535C8] transition-colors truncate max-w-full block"
                    >
                      {promotion.title}
                    </button>
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <span
                        className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
                        style={{ background: `${teamColor}12`, border: `1px solid ${teamColor}2E`, color: teamColor }}
                      >
                        {promotion.team}
                      </span>
                      {promotion.gameType && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                          🎰 Lucky Game
                        </span>
                      )}
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                        style={{ background: status.bg, border: `1px solid ${status.bd}`, color: status.fg }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: status.fg }} />
                        {status.label}
                      </span>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    {promotion.gameType ? (
                      <>
                        <span className="text-[17px] font-bold tabular-nums text-[#6535C8] leading-none block">
                          {promotion._count?.prizes ?? 0}
                        </span>
                        <p className="text-[10px] text-[#8A8FA3] mt-0.5">prizes</p>
                      </>
                    ) : (
                      <>
                        <span className="text-[17px] font-bold tabular-nums text-[#6535C8] leading-none block">
                          {promotion.type === "DISCOUNT" ? `${promotion.discount}%` : `$${promotion.discount}`}
                        </span>
                        <p className="text-[10px] text-[#8A8FA3] mt-0.5">
                          {promotion.type === "DISCOUNT" ? "discount" : "credit"}
                        </p>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-[#F1F2F6] text-[11px] text-[#8A8FA3]">
                  <Clock style={{ width: 13, height: 13, color: "#9BA0B2" }} />
                  {formatDate(promotion.startDate)} – {formatDate(promotion.endDate)}
                </div>

                <div className="flex items-center justify-between mt-3">
                  <span className="text-[10.5px] text-[#A0A4B6] truncate max-w-[55%]" title={promotion.remarks || ""}>
                    {promotion.remarks || "No remarks"}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => handleToggleActive(promotion)}
                      className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                      title={promotion.isActive ? "Deactivate" : "Activate"}
                    >
                      {promotion.isActive ? (
                        <ToggleRight className="w-5 h-5 text-green-600" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                    <button
                      onClick={() => handleClosePromotion(promotion)}
                      className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                      title={promotion.isClosed ? "Reopen" : "Close"}
                    >
                      {promotion.isClosed ? (
                        <Check className="w-5 h-5 text-green-600" />
                      ) : (
                        <X className="w-5 h-5 text-red-500" />
                      )}
                    </button>
                    <button
                      onClick={() => handleOpenDialog(promotion)}
                      className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Edit className="w-4 h-4 text-[#5A6072]" />
                    </button>
                    <button
                      onClick={async () => {
                        if (confirm(`Delete promotion "${promotion.title}"?`)) {
                          try {
                            const res = await fetch(`/api/admin/promotions?id=${promotion.id}`, {
                              method: "DELETE",
                              credentials: "include",
                            });
                            if (res.ok) {
                              mutate();
                            } else {
                              const data = await res.json();
                              alert(data.error || "Failed to delete promotion");
                            }
                          } catch (error) {
                            console.error("Delete error:", error);
                            alert("Failed to delete promotion");
                          }
                        }
                      }}
                      className="p-1.5 hover:bg-[#FFF0F0] rounded-lg transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

            {/* Add/Edit Promotion Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingPromotion ? "Edit Promotion" : "Add New Promotion"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Promotion title"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Captions</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Promotion description"
                rows={4}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#6D41D7] focus:border-transparent resize-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Remarks</label>
              <textarea
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                placeholder="Internal notes or remarks"
                rows={3}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#6D41D7] focus:border-transparent resize-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Image</label>
              <div className="flex items-center gap-4">
                <div
                  className="w-24 h-24 rounded-lg bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center hover:border-purple-500 transition-colors cursor-pointer overflow-hidden"
                  onClick={() => document.getElementById("promotion-image-upload")?.click()}
                >
                  {formData.imageUrl ? (
                    <img src={formData.imageUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-slate-400 text-2xl">+</span>
                  )}
                </div>
                <input
                  id="promotion-image-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 5 * 1024 * 1024) {
                      alert("Image too large. Please use an image under 5MB.");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                      if (ev.target?.result) {
                        setFormData({ ...formData, imageUrl: ev.target.result as string });
                      }
                    };
                    reader.onerror = () => {
                      alert("Failed to read image file. Please try another file.");
                    };
                    reader.readAsDataURL(file);
                  }}
                />
                {formData.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, imageUrl: "" })}
                    className="text-xs text-red-500 hover:text-red-700"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Team</label>
                <Select value={formData.team} onValueChange={(value) => setFormData({ ...formData, team: value || "KING88" })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="KING88">KING88</SelectItem>
                    <SelectItem value="SKY24">SKY24</SelectItem>
                    <SelectItem value="B88">B88</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Type</label>
                <Select value={formData.type} onValueChange={(value) => setFormData({ ...formData, type: value || "DISCOUNT" })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DISCOUNT">Discount</SelectItem>
                    <SelectItem value="FREE_SPIN">Free Spin</SelectItem>
                    <SelectItem value="CASHBACK">Cashback</SelectItem>
                    <SelectItem value="OTHER">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">
                  {formData.gameType ? "Amount" : "Discount"}
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={formData.discount}
                  onChange={(e) => setFormData({ ...formData, discount: parseFloat(e.target.value) || 0 })}
                />
              </div>
            </div>

            {/* Lucky Game configuration */}
            <div className="rounded-xl border border-[#E8DFFB] bg-[#FAF8FE] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-[#1A1D27]">Lucky Game</label>
                <Select
                  value={formData.gameType || "__none"}
                  onValueChange={(value) => setFormData({ ...formData, gameType: value && value !== "__none" ? value : "" })}
                >
                  <SelectTrigger style={{ width: 200 }}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">None — regular promotion</SelectItem>
                    <SelectItem value="WHEEL">Lucky Wheel</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {formData.gameType ? (
                <>
                  <div className="space-y-2">
                    <label className="text-[12px] font-semibold text-[#3D4354]">Spin rules (budget)</label>
                    <Select
                      value={formData.spinConditionId || "__none"}
                      onValueChange={(value) => setFormData({ ...formData, spinConditionId: value && value !== "__none" ? value : "" })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Use global spin rules" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">Use global spin rules</SelectItem>
                        {activeConditions.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} ({c.spinType === "FIXED" ? `Fixed ${c.maxSpins || "∞"}` : `Daily ${c.maxSpinsPerDay}/day`})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-[11.5px] text-[#6B7280] leading-relaxed">
                    Players of <strong>{formData.team}</strong> will see this game after login at
                    <code className="mx-1 px-1 py-0.5 rounded bg-white border border-[#E8DFFB] text-[#6D41D7]">/games</code>.
                    Assign its prize pool on the Prizes page.
                  </p>
                </>
              ) : (
                <p className="text-[11.5px] text-[#8A8FA3]">
                  Turn this promotion into a playable lucky game for the selected team.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Start Date *</label>
                <Input
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">End Date *</label>
                <Input
                  type="date"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="isActive"
                checked={formData.isActive}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              />
              <label htmlFor="isActive" className="text-sm font-medium">Active</label>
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
              {editingPromotion ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}