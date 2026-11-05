"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Gift } from "lucide-react";
import { Plus, Edit, Trash2, ToggleLeft, ToggleRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import useSWR from "swr";

interface Prize {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  color: string;
  value: number;
  type: string;
  stock: number;
  unlimitedStock: boolean;
  probability: number;
  isActive: boolean;
  displayOrder: number;
  promotionId?: string | null;
  promotion?: { id: string; title: string; gameType: string | null } | null;
}

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

export default function PrizesPage() {
  // Prize pool picker: global (legacy wheel) or a lucky-game promotion.
  // Initialized from ?pool= (deep link from the Games admin page).
  const [pool, setPoolState] = useState<string>("__all");
  const setPool = (value: string) => setPoolState(value);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("pool");
    if (q) setPoolState(q);
  }, []);
  const { data, isLoading, mutate } = useSWR<{ prizes: Prize[] }>(
    pool === "__all" ? "/api/admin/prizes" : `/api/admin/prizes?promotion=${encodeURIComponent(pool)}`,
    fetcher
  );
  const { data: promotionsData, mutate: mutatePromotions } = useSWR<{ promotions: Array<{ id: string; title: string; gameType: string | null; _count?: { prizes: number } }> }>(
    "/api/admin/promotions",
    fetcher
  );
  // Tab count badges: per-game from the promotions list, global from the
  // lightweight stats endpoint (NOT a full prizes fetch — images are MBs)
  const { data: classicData, mutate: mutateClassicStats } = useSWR<{ classicWheel: { prizes: number; spins: number; players: number } }>(
    "/api/admin/classic-wheel",
    fetcher
  );
  const globalPrizeCount = classicData?.classicWheel.prizes ?? 0;
  const gamePromotions = (promotionsData?.promotions || []).filter(p => p.gameType);
  const prizes = data?.prizes || [];

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPrize, setEditingPrize] = useState<Prize | null>(null);
  const [formData, setFormData] = useState({
    name: "", description: "", imageUrl: "", color: "#ffffff", value: 0, type: "MONEY",
    stock: 0, unlimitedStock: false, probability: 0, isActive: true, displayOrder: 0,
    promotionId: "" as string | null,
  });

  const handleOpenDialog = (prize?: Prize) => {
    if (prize) {
      setEditingPrize(prize);
      setFormData({
        name: prize.name,
        description: prize.description || "",
        imageUrl: prize.imageUrl || "",
        color: prize.color,
        value: prize.value,
        type: prize.type,
        stock: prize.stock,
        unlimitedStock: (prize as any).unlimitedStock || false,
        probability: prize.probability,
        isActive: prize.isActive,
        displayOrder: prize.displayOrder,
        promotionId: prize.promotionId || "",
      });
    } else {
      setEditingPrize(null);
      // When created from within a pool view, pre-assign that pool
      setFormData({
        name: "",
        description: "",
        imageUrl: "",
        color: "#ffffff",
        value: 0,
        type: "MONEY",
        stock: 0,
        unlimitedStock: false,
        probability: 0,
        isActive: true,
        displayOrder: 0,
        promotionId: pool !== "__all" && pool !== "global" ? pool : "",
      });
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      alert("Prize name is required");
      return;
    }

    try {
      const url = editingPrize ? "/api/admin/prizes" : "/api/admin/prizes";
      const method = editingPrize ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
        editingPrize
          ? { id: editingPrize.id, ...formData, promotionId: formData.promotionId || null }
          : { ...formData, promotionId: formData.promotionId || null }
      ),
        credentials: "include",
      });

      if (response.ok) {
        mutate();
        setIsDialogOpen(false);
      } else {
        const data = await response.json();
        alert(data.error || "Failed to save prize");
      }
    } catch (error) {
      console.error("Failed to save prize:", error);
      alert("Failed to save prize");
    }
  };

  const handleToggleActive = async (prize: Prize) => {
    try {
      await fetch("/api/admin/prizes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: prize.id, isActive: !prize.isActive }),
        credentials: "include",
      });
      mutate();
    } catch (error) {
      console.error("Failed to toggle prize:", error);
    }
  };


  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Gift style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Prize Management</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">
              {pool === "__all"
                ? "All prize pools"
                : pool === "global"
                  ? "Classic Wheel pool — shared by all teams"
                  : `Prizes for “${gamePromotions.find(p => p.id === pool)?.title || "game"}”`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Pool tabs: All / Global Wheel / each game */}
          <div className="flex items-center bg-[#F4F5F7] rounded-lg p-1 flex-wrap">
            <button
              onClick={() => setPool("__all")}
              className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                pool === "__all" ? "bg-white text-[#6D41D7] shadow-sm" : "text-[#6B7280] hover:text-[#495057]"
              }`}
            >
              All
            </button>
            <button
              onClick={() => setPool("global")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                pool === "global" ? "bg-white text-[#6D41D7] shadow-sm" : "text-[#6B7280] hover:text-[#495057]"
              }`}
            >
              🎰 Classic Wheel (Global)
              <span
                className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-semibold ${
                  pool === "global" ? "bg-[#F0EAFE] text-[#6D41D7]" : "bg-[#E9EAF0] text-[#8A8FA3]"
                }`}
              >
                {globalPrizeCount}
              </span>
            </button>
            {gamePromotions.map((p) => (
              <button
                key={p.id}
                onClick={() => setPool(p.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                  pool === p.id ? "bg-white text-[#6D41D7] shadow-sm" : "text-[#6B7280] hover:text-[#495057]"
                }`}
              >
                {p.title}
                <span
                  className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-semibold ${
                    pool === p.id ? "bg-[#F0EAFE] text-[#6D41D7]" : "bg-[#E9EAF0] text-[#8A8FA3]"
                  }`}
                >
                  {p._count?.prizes ?? 0}
                </span>
              </button>
            ))}
          </div>
          <Button
          onClick={() => handleOpenDialog()}
          className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
          style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Prize
        </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : prizes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center mb-4">
            <Gift style={{ width: 24, height: 24, color: "#B9A6F3" }} />
          </div>
          <p className="text-[13.5px] font-medium text-[#5A6072]">No prizes yet</p>
          <p className="text-[12px] text-[#A0A4B6] mt-1">Add prizes to fill the spin wheel</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {prizes.map((prize) => {
            const color = prize.color || "#7C4DF1";
            return (
              <div
                key={prize.id}
                className="group bg-white rounded-2xl border border-[#EAEBF1] p-4 shadow-[0_1px_3px_rgba(15,20,40,0.05)] hover:border-[#E0D5FB] hover:shadow-[0_10px_28px_-12px_rgba(124,77,241,0.20)] transition-all"
              >
                {/* Image + identity */}
                <div className="flex items-center gap-3">
                  <div
                    className="w-14 h-14 rounded-xl flex items-center justify-center overflow-hidden flex-shrink-0 transition-transform group-hover:scale-105"
                    style={{ background: `${color}14`, border: `1px solid ${color}2E` }}
                  >
                    {prize.imageUrl ? (
                      <img src={prize.imageUrl} alt={prize.name} className="w-full h-full object-contain" />
                    ) : (
                      <Gift style={{ width: 22, height: 22, color }} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#1A1D27] truncate">{prize.name}</p>
                    <div className="flex items-center gap-1 mt-1 flex-wrap">
                      <span
                        className="inline-block text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
                        style={{ background: `${color}12`, border: `1px solid ${color}2E`, color }}
                      >
                        {prize.type}
                      </span>
                      <span
                        className={`text-[9.5px] px-1.5 py-0.5 rounded-md font-semibold ${
                          prize.promotionId
                            ? "bg-[#F0EAFE] text-[#6D41D7]"
                            : "bg-[#F5F6FA] text-[#8A8FA3]"
                        }`}
                      >
                        {prize.promotion ? prize.promotion.title : "Global"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Stats: value + stock */}
                <div className="grid grid-cols-2 gap-2 mt-3.5">
                  <div className="rounded-xl bg-[#FAFBFD] border border-[#F1F2F6] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Value</p>
                    <p className="text-[15px] font-bold text-[#1A1D27] tabular-nums leading-tight mt-0.5">${prize.value}</p>
                  </div>
                  <div className="rounded-xl bg-[#FAFBFD] border border-[#F1F2F6] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Stock</p>
                    <p className="text-[15px] font-bold text-[#1A1D27] tabular-nums leading-tight mt-0.5">
                      {prize.unlimitedStock ? "∞" : prize.stock}
                    </p>
                  </div>
                </div>

                {/* Probability bar */}
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[10.5px] text-[#8A8FA3] mb-1">
                    <span className="font-semibold uppercase tracking-wide">Win chance</span>
                    <span className="font-bold text-[#1A1D27] tabular-nums">{prize.probability}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F3F4F8] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(Math.max(prize.probability, 1), 100)}%`,
                        background: `linear-gradient(90deg, ${color}66, ${color})`,
                      }}
                    />
                  </div>
                </div>

                {/* Footer: order, status, actions */}
                <div className="flex items-center justify-between mt-3.5 pt-3 border-t border-[#F1F2F6]">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] w-5 h-5 rounded-md bg-[#F3F4F8] border border-[#EAEBF1] flex items-center justify-center font-bold text-[#5A6072]">
                      {prize.displayOrder}
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                      style={{
                        background: prize.isActive ? "#EAF7EF" : "#F3F4F8",
                        border: `1px solid ${prize.isActive ? "#C9EDD5" : "#EAEBF1"}`,
                        color: prize.isActive ? "#15803D" : "#5A6072",
                      }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: prize.isActive ? "#22C55E" : "#9AA0B2" }} />
                      {prize.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() => handleToggleActive(prize)}
                      className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                      title={prize.isActive ? "Deactivate" : "Activate"}
                    >
                      {prize.isActive ? (
                        <ToggleRight className="w-5 h-5 text-green-600" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                    <button
                      onClick={() => handleOpenDialog(prize)}
                      className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Edit className="w-4 h-4 text-[#5A6072]" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete prize "${prize.name}"?`)) {
                          fetch(`/api/admin/prizes?id=${prize.id}`, {
                            method: "DELETE",
                            credentials: "include",
                          }).then((res) => {
                            if (res.ok) {
                              mutate();
                              mutatePromotions();
                              mutateClassicStats();
                            }
                          });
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

      {/* Add/Edit Prize Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingPrize ? "Edit Prize" : "Add New Prize"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Prize name"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Prize description"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Image</label>
              <div className="flex items-center gap-4">
                <div
                  className="w-16 h-16 rounded-full bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center hover:border-yellow-500 transition-colors cursor-pointer"
                  onClick={() => document.getElementById("prize-image-upload")?.click()}
                >
                  {formData.imageUrl ? (
                    <img src={formData.imageUrl} alt="Preview" className="w-full h-full rounded-full object-cover" />
                  ) : (
                    <span className="text-slate-400 text-2xl">+</span>
                  )}
                </div>
                <input
                  id="prize-image-upload"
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

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="w-12 h-10 rounded cursor-pointer"
                  />
                  <Input
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="flex-1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Type</label>
                <Select value={formData.type} onValueChange={(value) => setFormData({ ...formData, type: value || "MONEY" })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MONEY">Money</SelectItem>
                    <SelectItem value="COUPON">Coupon</SelectItem>
                    <SelectItem value="PRODUCT">Product</SelectItem>
                    <SelectItem value="FREE_SPIN">Free Spin</SelectItem>
                    <SelectItem value="EMPTY">Empty/No Win</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Value ($)</label>
                <Input
                  type="number"
                  value={formData.value}
                  onChange={(e) => setFormData({ ...formData, value: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Stock</label>
                <Input
                  type="number"
                  value={formData.stock}
                  onChange={(e) => setFormData({ ...formData, stock: parseInt(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Probability %</label>
                <Input
                  type="number"
                  step="0.1"
                  value={formData.probability}
                  onChange={(e) => setFormData({ ...formData, probability: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Order</label>
                <Input
                  type="number"
                  value={formData.displayOrder}
                  onChange={(e) => setFormData({ ...formData, displayOrder: parseInt(e.target.value) || 0 })}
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

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="unlimitedStock"
                checked={formData.unlimitedStock || false}
                onChange={(e) => setFormData({ ...formData, unlimitedStock: e.target.checked })}
              />
              <label htmlFor="unlimitedStock" className="text-sm font-medium">Unlimited Stock</label>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Prize Pool</label>
              <Select
                value={formData.promotionId || "__global"}
                onValueChange={(value) => setFormData({ ...formData, promotionId: value === "__global" ? "" : value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__global">Global Wheel (default)</SelectItem>
                  {gamePromotions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11.5px] text-[#8A8FA3]">
                Assigned prizes appear only in that promotion's game; unassigned prizes are the classic global wheel.
              </p>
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
              {editingPrize ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}