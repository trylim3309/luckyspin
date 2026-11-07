"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Edit, ToggleLeft, ToggleRight, Trash2, Volume2, Users, Gamepad2 } from "lucide-react";
import useSWR from "swr";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Compact Yes/No-style chip reused in the control cards
function BooleanChip({ on, label }: { on: boolean; label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
      style={{
        background: on ? "#EAF7EF" : "#F5F6FA",
        border: `1px solid ${on ? "#C9EDD5" : "#EAEBF1"}`,
        color: on ? "#15803D" : "#C43E3E",
      }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: on ? "#22C55E" : "#EF4444" }} />
      {label}
    </span>
  );
}

interface ResultControl {
  id: string;
  mode: string;
  globalWinPercentage: number;
  globalLosePercentage: number;
  forcedPrizeId: string | null;
  targetTelegramId: string | null;
  forceWin: boolean;
  forceLose: boolean;
  blockBigPrize: boolean;
  isActive: boolean;
  promotionId?: string | null;
  promotion?: { id: string; title: string; gameType: string | null; team: string } | null;
  prize: { id: string; name: string; type: string } | null;
}

interface Prize {
  id: string;
  name: string;
  type: string;
}

export default function ResultControlPage() {
  const [controls, setControls] = useState<ResultControl[]>([]);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  // Scope: edit rules for the classic wheel (global) or one specific game
  const [scope, setScope] = useState<string>("global");

  const { data: promotionsData } = useSWR<{ promotions: Array<{ id: string; title: string; gameType: string | null; team: string }> }>(
    "/api/admin/promotions",
    (url: string) => fetch(url, { credentials: "include" }).then(r => r.json())
  );
  const gamePromotions = (promotionsData?.promotions || []).filter(p => p.gameType);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingControl, setEditingControl] = useState<ResultControl | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deletingControl, setDeletingControl] = useState<ResultControl | null>(null);
  const [formData, setFormData] = useState({
    mode: "RANDOM",
    globalWinPercentage: 100,
    globalLosePercentage: 0,
    forcedPrizeId: "",
    targetTelegramId: "",
    forceWin: false,
    forceLose: false,
    blockBigPrize: false,
    isActive: true,
    promotionId: "global" as string,
  });

  useEffect(() => {
    Promise.all([fetchControls(), fetchPrizes()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-scope: reload rules and prize options for the selected game/global
  useEffect(() => {
    fetchControls();
    fetchPrizes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  const fetchControls = async () => {
    try {
      const response = await fetch("/api/admin/result-control", {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        setControls(data.controls);
      }
    } catch (error) {
      console.error("Failed to fetch controls:", error);
    }
  };

  const fetchPrizes = async (targetScope?: string) => {
    const useScope = targetScope ?? scope;
    try {
      const response = await fetch(`/api/admin/prizes?promotion=${useScope === "global" ? "global" : useScope}`, {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        setPrizes(data.prizes);
      }
    } catch (error) {
      console.error("Failed to fetch prizes:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenDialog = (control?: ResultControl) => {
    if (control) {
      setEditingControl(control);
      setFormData({
        mode: control.mode,
        globalWinPercentage: control.globalWinPercentage,
        globalLosePercentage: control.globalLosePercentage,
        forcedPrizeId: control.forcedPrizeId || "",
        targetTelegramId: control.targetTelegramId || "",
        forceWin: control.forceWin,
        forceLose: control.forceLose,
        blockBigPrize: control.blockBigPrize,
        isActive: control.isActive,
        promotionId: control.promotionId || "global",
      });
    } else {
      setEditingControl(null);
      setFormData({
        mode: "RANDOM",
        globalWinPercentage: 100,
        globalLosePercentage: 0,
        forcedPrizeId: "",
        targetTelegramId: "",
        forceWin: false,
        forceLose: false,
        blockBigPrize: false,
        isActive: true,
        promotionId: scope,
      });
    }
    setIsDialogOpen(true);
  };

  const handleOpenDelete = (control: ResultControl) => {
    setDeletingControl(control);
    setIsDeleteDialogOpen(true);
  };

  const handleSave = async () => {
    try {
      const url = editingControl ? "/api/admin/result-control" : "/api/admin/result-control";
      const method = editingControl ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingControl
            ? { id: editingControl.id, ...formData, promotionId: formData.promotionId === "global" ? null : formData.promotionId }
            : { ...formData, forcedPrizeId: formData.forcedPrizeId || null, targetTelegramId: formData.targetTelegramId || null, promotionId: formData.promotionId === "global" ? null : formData.promotionId }
        ),
        credentials: "include",
      });

      if (response.ok) {
        fetchControls();
        setIsDialogOpen(false);
      }
    } catch (error) {
      console.error("Failed to save control:", error);
    }
  };

  const handleToggleActive = async (control: ResultControl) => {
    try {
      await fetch("/api/admin/result-control", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: control.id, isActive: !control.isActive }),
        credentials: "include",
      });
      fetchControls();
    } catch (error) {
      console.error("Failed to toggle control:", error);
    }
  };

  const handleDelete = async () => {
    if (!deletingControl) return;
    try {
      await fetch(`/api/admin/result-control?id=${deletingControl.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      setIsDeleteDialogOpen(false);
      fetchControls();
    } catch (error) {
      console.error("Failed to delete control:", error);
    }
  };


  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Volume2 style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Result Control</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Control spin outcomes and prize distribution</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-[#F4F5F7] rounded-lg p-1">
            <button
              onClick={() => setScope("global")}
              className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                scope === "global" ? "bg-white text-[#6D41D7] shadow-sm" : "text-[#6B7280] hover:text-[#495057]"
              }`}
            >
              Global (Classic Wheel)
            </button>
            {gamePromotions.map((g) => (
              <button
                key={g.id}
                onClick={() => setScope(g.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                  scope === g.id ? "bg-white text-[#6D41D7] shadow-sm" : "text-[#6B7280] hover:text-[#495057]"
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                {g.title}
              </button>
            ))}
          </div>
          <Button
            onClick={() => handleOpenDialog()}
            className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
            style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Control Rule
          </Button>
        </div>
      </div>

      {/* Scope context line */}
      <p className="text-[12px] text-[#8A8FA3]">
        {scope === "global"
          ? "Rules below apply to the classic wheel — games without their own rule inherit these."
          : `Rules below apply only to “${gamePromotions.find(g => g.id === scope)?.title || "game"}”. Players of this game use them before any global rule.`}
      </p>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : controls.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center mb-4">
            <Volume2 style={{ width: 24, height: 24, color: "#B9A6F3" }} />
          </div>
          <p className="text-[13.5px] font-medium text-[#5A6072]">No control rules yet</p>
          <p className="text-[12px] text-[#A0A4B6] mt-1">Add a rule to override the random spin algorithm (use with care)</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {controls.filter((c) => (scope === "global" ? !c.promotionId : c.promotionId === scope)).map((c) => {
            const color = "#7C4DF1";
            return (
              <div
                key={c.id}
                className="group bg-white rounded-2xl border border-[#EAEBF1] p-5 shadow-[0_1px_3px_rgba(15,20,40,0.05)] hover:border-[#E0D5FB] hover:shadow-[0_10px_28px_-12px_rgba(124,77,241,0.20)] transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105"
                      style={{ background: `${color}0F`, border: `1px solid ${color}26` }}
                    >
                      <Volume2 style={{ width: 18, height: 18, color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-bold font-mono tracking-wide text-[#1A1D27]">{c.mode}</p>
                      <p className="text-[11px] text-[#8A8FA3] mt-0.5">
                        {c.promotion ? `🎯 ${c.promotion.title}` : "Global (Classic Wheel)"}
                        {c.prize?.name ? ` • Forces: ${c.prize.name}` : ""}
                      </p>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold flex-shrink-0"
                    style={{
                      background: c.isActive ? "#EAF7EF" : "#F3F4F8",
                      border: `1px solid ${c.isActive ? "#C9EDD5" : "#EAEBF1"}`,
                      color: c.isActive ? "#15803D" : "#5A6072",
                    }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: c.isActive ? "#22C55E" : "#9AA0B2" }} />
                    {c.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4">
                  <div className="rounded-xl bg-[#FAFBFD] border border-[#F1F2F6] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Global Win</p>
                    <p className="text-[16px] font-bold text-[#10B981] tabular-nums leading-tight mt-0.5">{c.globalWinPercentage}%</p>
                  </div>
                  <div className="rounded-xl bg-[#FAFBFD] border border-[#F1F2F6] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Force flags</p>
                    <div className="flex gap-1 mt-1">
                      {c.forceWin && <BooleanChip on label="Win" />}
                      {c.forceLose && <BooleanChip on={false} label="Lose" />}
                      {!c.forceWin && !c.forceLose && <span className="text-[10.5px] text-[#A0A4B6]">None</span>}
                    </div>
                  </div>
                </div>

                <div className="mt-3 text-[11px] text-[#8A8FA3] flex items-center gap-1.5">
                  <Users style={{ width: 13, height: 13, color: "#9BA0B2" }} />
                  {c.targetTelegramId ? `Target: ${c.targetTelegramId}` : "All users"}
                </div>

                <div className="flex items-center justify-end gap-0.5 mt-3 pt-3 border-t border-[#F1F2F6]">
                  <Button variant="outline" size="sm" onClick={() => handleOpenDialog(c)} title="Edit" className="rounded-lg">
                    <Edit className="w-4 h-4" />
                  </Button>
                  <Button
                    variant={c.isActive ? "destructive" : "default"}
                    size="sm"
                    onClick={() => handleToggleActive(c)}
                    title={c.isActive ? "Deactivate" : "Activate"}
                    className="rounded-lg"
                  >
                    {c.isActive ? <ToggleLeft className="w-4 h-4" /> : <ToggleRight className="w-4 h-4" />}
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => handleOpenDelete(c)} title="Delete" className="rounded-lg">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingControl ? "Edit Control Rule" : "Add Result Control Rule"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Applies To</label>
              <Select value={formData.promotionId} onValueChange={(val) => setFormData({ ...formData, promotionId: val || "global" })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="global">Global (Classic Wheel)</SelectItem>
                  {gamePromotions.map((g) => (
                    <SelectItem key={g.id} value={g.id}>{g.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Control Mode</label>
              <Select value={formData.mode} onValueChange={(val) => setFormData({ ...formData, mode: val || "RANDOM" })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="RANDOM">Random by Probability</SelectItem>
                  <SelectItem value="ADMIN_CONTROL">Admin Control</SelectItem>
                  <SelectItem value="FORCE_WIN">Force Win</SelectItem>
                  <SelectItem value="FORCE_LOSE">Force Lose</SelectItem>
                  <SelectItem value="USER_SPECIFIC">User Specific</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Global Win %</label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={formData.globalWinPercentage}
                  onChange={(e) => setFormData({ ...formData, globalWinPercentage: parseInt(e.target.value) || 0 })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Global Lose %</label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={formData.globalLosePercentage}
                  onChange={(e) => setFormData({ ...formData, globalLosePercentage: parseInt(e.target.value) || 0 })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Target Telegram ID (optional)</label>
              <Input
                value={formData.targetTelegramId}
                onChange={(e) => setFormData({ ...formData, targetTelegramId: e.target.value })}
                placeholder="Specific user Telegram ID"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Forced Prize (optional)</label>
              <Select value={formData.forcedPrizeId} onValueChange={(val) => setFormData({ ...formData, forcedPrizeId: val || "" })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a prize" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">None</SelectItem>
                  {prizes.map((prize) => (
                    <SelectItem key={prize.id} value={prize.id}>
                      {prize.name} ({prize.type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="forceWin"
                  checked={formData.forceWin}
                  onChange={(e) => setFormData({ ...formData, forceWin: e.target.checked })}
                />
                <label htmlFor="forceWin" className="text-sm font-medium">Force Win (always win)</label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="forceLose"
                  checked={formData.forceLose}
                  onChange={(e) => setFormData({ ...formData, forceLose: e.target.checked })}
                />
                <label htmlFor="forceLose" className="text-sm font-medium">Force Lose (always lose)</label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="blockBigPrize"
                  checked={formData.blockBigPrize}
                  onChange={(e) => setFormData({ ...formData, blockBigPrize: e.target.checked })}
                />
                <label htmlFor="blockBigPrize" className="text-sm font-medium">Block Big Prizes</label>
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
              {editingControl ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Control Rule</DialogTitle>
          </DialogHeader>
          {deletingControl && (
            <p className="text-slate-600">
              Are you sure you want to delete this control rule?
              <br />
              <span className="font-medium">{deletingControl.mode} - {deletingControl.prize?.name || "All prizes"}</span>
            </p>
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