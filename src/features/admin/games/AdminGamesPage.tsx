"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dices, Plus, Edit, Trash2, Users, Gift, Sparkles, ToggleLeft, ToggleRight, ExternalLink, Gamepad2, Link2, CalendarDays, Palette, Settings2, Image as ImageIcon, Save } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import useSWR from "swr";

interface GamePromotion {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  gameType: string | null;
  slug: string | null;
  spinConditionId: string | null;
  team: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isClosed: boolean;
  _count?: { prizes: number; spinResults: number; gameAccounts: number };
}

interface SpinConditionOption {
  id: string;
  name: string;
  spinType: string;
  maxSpins: number;
  maxSpinsPerDay: number;
  isActive: boolean;
}

const TEAM_META: Record<string, { color: string }> = {
  KING88: { color: "#9333EA" },
  SKY24: { color: "#3B82F6" },
  B88: { color: "#F97316" },
};

// Playable engines. Slot/Puzzle arrive in later phases.
const GAME_TYPES: { value: string; label: string; icon: string; soon?: boolean }[] = [
  { value: "WHEEL", label: "Lucky Wheel", icon: "🎰" },
  { value: "SLOT", label: "Slot", icon: "🍒" },
  { value: "PUZZLE", label: "Puzzle", icon: "🧩" },
];

const GAME_LABEL: Record<string, string> = {
  WHEEL: "Lucky Wheel",
  SLOT: "Slot",
  PUZZLE: "Puzzle",
};

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

export default function GamesAdminPage() {
  const { data, isLoading, mutate } = useSWR<{ promotions: GamePromotion[] }>("/api/admin/promotions", fetcher);
  const { data: conditionsData } = useSWR<{ conditions: SpinConditionOption[] }>("/api/admin/conditions", fetcher);
  const { data: controlsData } = useSWR<{ controls: Array<{ id: string; promotionId: string | null; isActive: boolean }> }>(
    "/api/admin/result-control",
    fetcher
  );
  const hasOwnControl = (gameId: string) =>
    (controlsData?.controls || []).some(c => c.isActive && c.promotionId === gameId);
  const activeConditions = (conditionsData?.conditions || []).filter(c => c.isActive);

  const games = (data?.promotions || []).filter(p => p.gameType);

  const [filterTeam, setFilterTeam] = useState<string>("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<GamePromotion | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    title: "",
    slug: "" as string,
    imageUrl: "" as string,
    description: "",
    gameType: "WHEEL",
    team: "KING88",
    spinConditionId: "" as string,
    startDate: "",
    endDate: "",
    isActive: true,
  });

  const filteredGames = filterTeam === "all" ? games : games.filter(g => g.team === filterTeam);

  const handleOpenDialog = async (game?: GamePromotion) => {
    setSaveError(null);
    if (game) {
      setEditingGame(game);
      // The list response omits the multi-MB base64 image; fetch the full row
      // so (a) the logo preview shows and (b) saving doesn't wipe it.
      let full = game;
      try {
        const res = await fetch(`/api/admin/promotions?id=${game.id}`, { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (data.promotions?.[0]) full = data.promotions[0];
        }
      } catch (error) {
        console.error("Failed to load full game:", error);
      }
      setFormData({
        title: full.title,
        slug: full.slug || "",
        imageUrl: full.imageUrl || "",
        description: full.description || "",
        gameType: full.gameType || "WHEEL",
        team: full.team,
        spinConditionId: full.spinConditionId || "",
        startDate: full.startDate.split("T")[0],
        endDate: full.endDate.split("T")[0],
        isActive: full.isActive,
      });
    } else {
      setEditingGame(null);
      const today = new Date().toISOString().split("T")[0];
      const in7 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      setFormData({
        title: "",
        slug: "",
        imageUrl: "",
        description: "",
        gameType: "WHEEL",
        team: filterTeam !== "all" ? filterTeam : "KING88",
        spinConditionId: "",
        startDate: today,
        endDate: in7,
        isActive: true,
      });
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.title.trim() || !formData.startDate || !formData.endDate) {
      setSaveError("Title, start date, and end date are required");
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload = {
        title: formData.title,
        slug: formData.slug.trim() || undefined,
        imageUrl: formData.imageUrl,
        description: formData.description,
        gameType: formData.gameType,
        spinConditionId: formData.spinConditionId || null,
        team: formData.team,
        startDate: formData.startDate,
        endDate: `${formData.endDate}T23:59:59`,
        isActive: formData.isActive,
      };
      const res = await fetch("/api/admin/promotions", {
        method: editingGame ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(editingGame ? { id: editingGame.id, ...payload } : payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (editingGame && (editingGame.slug || "") !== (formData.slug.trim() || "")) {
          const from = editingGame.slug ? `/${editingGame.slug}` : "(no URL)";
          const to = data.promotion?.slug ? `/${data.promotion.slug}` : "(none)";
          alert(`Game URL changed: ${from} → ${to}\n\nThe old link no longer works. Update anywhere it was shared.`);
        }
        mutate();
        setIsDialogOpen(false);
      } else {
        setSaveError(data.error || "Failed to save game");
      }
    } catch {
      setSaveError("Network error — please try again");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (game: GamePromotion) => {
    await fetch("/api/admin/promotions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: game.id, isActive: !game.isActive }),
    });
    mutate();
  };

  const handleCloseGame = async (game: GamePromotion) => {
    await fetch("/api/admin/promotions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: game.id, isClosed: !game.isClosed }),
    });
    mutate();
  };

  const handleDelete = async (game: GamePromotion) => {
    if (!confirm(`Delete game "${game.title}"? Its prizes return to the global pool.`)) return;
    const res = await fetch(`/api/admin/promotions?id=${game.id}`, { method: "DELETE", credentials: "include" });
    if (res.ok) {
      mutate();
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to delete game");
    }
  };

  const gameStatus = (game: GamePromotion) => {
    const now = new Date();
    const s = new Date(game.startDate);
    const e = new Date(game.endDate);
    if (game.isClosed) return { label: "Closed", bg: "#FDF0F0", bd: "#F5D5D5", fg: "#C43E3E" };
    if (!game.isActive) return { label: "Disabled", bg: "#F5F6FA", bd: "#EAEBF1", fg: "#5A6072" };
    if (now < s) return { label: "Upcoming", bg: "#EFF5FE", bd: "#D5E2F5", fg: "#2563EB" };
    if (now > e) return { label: "Expired", bg: "#FEF3C7", bd: "#FDE68A", fg: "#92400E" };
    return { label: "Live", bg: "#EAF7EF", bd: "#C9EDD5", fg: "#15803D" };
  };

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
            <Gamepad2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[22px] font-bold text-[#212529]">Games</h1>
            <p className="text-[14px] text-[#6B7280] mt-0.5">
              Lucky games for each team — create, assign, and manage
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Team filter tabs */}
          <div className="flex items-center bg-[#F4F5F7] rounded-lg p-1">
            {["all", "KING88", "SKY24", "B88"].map((t) => (
              <button
                key={t}
                onClick={() => setFilterTeam(t)}
                className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                  filterTeam === t
                    ? "bg-white text-[#1D4ED8] shadow-sm"
                    : "text-[#6B7280] hover:text-[#495057]"
                }`}
              >
                {t === "all" ? "All Teams" : t}
              </button>
            ))}
          </div>
          <Button
            onClick={() => handleOpenDialog()}
            className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(37,99,235,0.28)] hover:shadow-[0_8px_22px_rgba(37,99,235,0.36)] hover:opacity-95"
            style={{ background: "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Game
          </Button>
        </div>
      </div>

      {/* Game cards */}
      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#2563EB]/25 border-t-[#2563EB]" />
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#EAEBF1] flex flex-col items-center justify-center py-16 text-center shadow-sm">
          <div className="w-16 h-16 rounded-full bg-[#F4F5F7] flex items-center justify-center mb-4">
            <Dices className="w-8 h-8 text-[#E2E8F0]" />
          </div>
          <p className="text-[14px] font-semibold text-[#495057]">No games for {filterTeam === "all" ? "any team" : filterTeam} yet</p>
          <p className="text-[12.5px] text-[#8A8FA3] mt-1">
            Create a lucky game, assign it to a team, and that team&apos;s players will get it in their hub
          </p>
          <Button
            onClick={() => handleOpenDialog()}
            className="mt-5 h-10 rounded-xl text-white font-semibold"
            style={{ background: "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Game
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredGames.map((game) => {
            const meta = TEAM_META[game.team] || { color: "#6B7280" };
            const status = gameStatus(game);
            const typeMeta = GAME_TYPES.find(t => t.value === game.gameType);
            return (
              <div
                key={game.id}
                className="bg-white rounded-xl border border-[#EAEBF1] overflow-hidden shadow-sm hover:shadow-md transition-all"
              >
                {/* Game banner strip */}
                <div
                  className="h-20 flex items-center justify-between px-5"
                  style={{ background: "linear-gradient(135deg, #1D4ED8 0%, #8B5CF6 100%)" }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-3xl">{typeMeta?.icon || "🎲"}</span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-white truncate">{game.title}</p>
                      <p className="text-[11.5px] text-white/70">{GAME_LABEL[game.gameType || ""] || game.gameType}</p>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold flex-shrink-0"
                    style={{ background: "rgba(255,255,255,0.2)", color: "#fff" }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: status.fg }} />
                    {status.label}
                  </span>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-3 divide-x divide-[#F1F2F6] border-b border-[#F1F2F6]">
                  <div className="px-3 py-3 text-center">
                    <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{game._count?.prizes ?? 0}</p>
                    <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Prizes</p>
                  </div>
                  <div className="px-3 py-3 text-center">
                    <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{game._count?.gameAccounts ?? 0}</p>
                    <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Players</p>
                  </div>
                  <div className="px-3 py-3 text-center">
                    <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{game._count?.spinResults ?? 0}</p>
                    <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Spins</p>
                  </div>
                </div>

                {/* Meta */}
                <div className="px-4 py-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
                      style={{ background: `${meta.color}12`, border: `1px solid ${meta.color}2E`, color: meta.color }}
                    >
                      {game.team}
                    </span>
                    <span className="text-[11px] text-[#8A8FA3]">
                      {fmtDate(game.startDate)} – {fmtDate(game.endDate)}
                    </span>
                  </div>

                  {/* Rules summary chips */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full font-medium bg-[#F5F6FA] text-[#5A6072] border border-[#EAEBF1]">
                      Rules: {(() => {
                        const cond = activeConditions.find(c => c.id === game.spinConditionId);
                        if (!cond) return "Global spin rules";
                        return cond.spinType === "FIXED" ? `Fixed ${cond.maxSpins || "∞"} spins` : `${cond.maxSpinsPerDay}/day`;
                      })()}
                    </span>
                    <span
                      className={`text-[10.5px] px-2 py-0.5 rounded-full font-medium border ${
                        hasOwnControl(game.id)
                          ? "bg-[#F0EAFE] text-[#1D4ED8] border-[#DDD0FA]"
                          : "bg-[#F5F6FA] text-[#5A6072] border-[#EAEBF1]"
                      }`}
                    >
                      Control: {hasOwnControl(game.id) ? "Own rule" : "Inherits global"}
                    </span>
                  </div>

                  {game.slug && (
                    <a
                      href={`/${game.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 text-[11.5px] text-[#1D4ED8] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      /{game.slug}
                    </a>
                  )}
                </div>

                {/* Quick links + actions */}
                <div className="px-4 py-3 border-t border-[#F1F2F6] flex items-center gap-1.5">
                  <Link
                    href={`/admin/prizes?pool=${game.id}`}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#495057] transition-colors"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    Prizes
                  </Link>
                  <Link
                    href={`/admin/users?team=${game.team}`}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#495057] transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Players
                  </Link>
                  <div className="flex-1" />
                  <button
                    onClick={() => handleToggleActive(game)}
                    className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                    title={game.isActive ? "Disable" : "Enable"}
                  >
                    {game.isActive ? <ToggleRight className="w-5 h-5 text-green-600" /> : <ToggleLeft className="w-5 h-5 text-slate-400" />}
                  </button>
                  <button
                    onClick={() => handleCloseGame(game)}
                    className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                    title={game.isClosed ? "Reopen" : "Close game"}
                  >
                    <Sparkles className={`w-4 h-4 ${game.isClosed ? "text-green-600" : "text-red-500"}`} />
                  </button>
                  <button onClick={() => handleOpenDialog(game)} className="p-1.5 hover:bg-[#EFF6FF] rounded-lg transition-colors" title="Edit">
                    <Edit className="w-4 h-4 text-[#5A6072]" />
                  </button>
                  <button onClick={() => handleDelete(game)} className="p-1.5 hover:bg-[#FFF0F0] rounded-lg transition-colors" title="Delete">
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Game Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="p-0 gap-0 max-w-lg max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-2xl">
          <DialogHeader className="px-5 sm:px-6 pt-5 pb-4 bg-gradient-to-br from-[#FAF7FF] via-white to-white border-b border-[#F1F2F6]">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl shadow-md" style={{ background: "linear-gradient(135deg, #FDE68A 0%, #F59E0B 100%)" }}>
                <Gamepad2 className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-[15.5px] font-bold text-[#1A1D27] leading-snug">
                  {editingGame ? `Edit ${editingGame.title}` : "Create New Game"}
                </DialogTitle>
                <p className="text-[12px] text-[#8A8FA3] mt-0.5 leading-snug">
                  A lucky game assigned to one team — that team&apos;s players get it in their hub
                </p>
              </div>
              <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-[#1D4ED8]/[0.08] text-[#1D4ED8] shrink-0">
                {GAME_TYPES.find(t => t.value === formData.gameType)?.label || "Game"}
              </span>
            </div>
          </DialogHeader>

          <form
            className="px-5 sm:px-6 py-5 space-y-6"
            onSubmit={(e) => { e.preventDefault(); handleSave(); }}
          >
            {saveError && (
              <div className="p-3 rounded-xl bg-[#FDF0F0] border border-[#F5D5D5] text-[12.5px] text-[#C43E3E] flex items-start gap-2">
                <span className="mt-0.5 h-4 w-4 shrink-0 grid place-items-center rounded-full bg-[#C43E3E] text-white text-[10px] font-bold">!</span>
                <span>{saveError}</span>
              </div>
            )}

            {/* ── Identity ─────────────────────────────────────────────── */}
            <fieldset className="space-y-4">
              <legend className="sr-only">Identity</legend>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#A0A5B8]">
                <Palette className="h-3.5 w-3.5 text-[#2563EB]" />
                Identity
                <span className="h-px flex-1 bg-[#F1F2F6]" />
              </div>

              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                {/* Logo */}
                <div className="flex sm:flex-col items-center gap-2 sm:w-24 shrink-0">
                  <div
                    className={`relative w-24 h-24 rounded-2xl grid place-items-center overflow-hidden transition-colors ${formData.imageUrl ? "border border-[#E5E7EF] bg-white" : "border-2 border-dashed border-[#DDE0EA] bg-[#FAFAFC]"}`}
                  >
                    {formData.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={formData.imageUrl} alt="Game logo preview" className="w-full h-full object-contain p-1.5" />
                    ) : (
                      <div className="text-center">
                        <span className="text-2xl">{GAME_TYPES.find(t => t.value === formData.gameType)?.icon || "🎲"}</span>
                        <p className="mt-1 text-[9px] font-medium text-[#B9BDCB]">No logo</p>
                      </div>
                    )}
                  </div>
                  <div className="flex sm:flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => document.getElementById("game-logo-upload")?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11.5px] font-semibold border border-[#1D4ED8]/35 text-[#1D4ED8] hover:bg-[#1D4ED8]/[0.06] transition-colors"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      {formData.imageUrl ? "Change" : "Upload"}
                    </button>
                    {formData.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, imageUrl: "" })}
                        className="px-2.5 py-1.5 rounded-full text-[11.5px] font-semibold border border-red-200 text-red-500 hover:bg-red-50 transition-colors"
                      >
                        Remove
                      </button>
                    )}
                    <p className="text-[9.5px] text-[#9CA3AF] text-center">PNG/JPG · ≤5 MB</p>
                  </div>
                  <input
                    id="game-logo-upload"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 5 * 1024 * 1024) {
                        alert("Image too large. Please use a file under 5 MB.");
                        e.target.value = "";
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = (ev) => {
                        if (typeof ev.target?.result === "string") {
                          setFormData({ ...formData, imageUrl: ev.target.result });
                        }
                      };
                      reader.onerror = () => alert("Failed to read image file. Please try another file.");
                      reader.readAsDataURL(file);
                      e.target.value = "";
                    }}
                  />
                </div>

                {/* Title + description */}
                <div className="flex-1 min-w-0 space-y-3.5">
                  <div className="space-y-1.5">
                    <label htmlFor="game-title" className="text-[12.5px] font-semibold text-[#3A3F4E]">
                      Game Title <span className="text-red-400">*</span>
                    </label>
                    <Input
                      id="game-title"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g. Win Slot"
                      className="h-11 rounded-xl border-[#E5E7EF] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="game-desc" className="text-[12.5px] font-semibold text-[#3A3F4E]">
                      Description <span className="font-normal text-[#9CA3AF]">(shown to players)</span>
                    </label>
                    <textarea
                      id="game-desc"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="One line players read on their game page"
                      rows={2}
                      className="w-full px-3 py-2.5 border border-[#E5E7EF] rounded-xl text-[13px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 focus:border-[#2563EB] resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Game type — segmented picker */}
              <div className="space-y-1.5">
                <label className="text-[12.5px] font-semibold text-[#3A3F4E]">Game Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {GAME_TYPES.map((t) => {
                    const selected = formData.gameType === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        disabled={t.soon}
                        onClick={() => setFormData({ ...formData, gameType: t.value })}
                        className={`flex flex-col items-center gap-1 px-2 py-3.5 rounded-xl border text-[12px] font-semibold transition-all ${
                          selected
                            ? "border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-[0_4px_14px_rgba(29,78,216,0.28)] scale-[1.02]"
                            : t.soon
                              ? "border-[#EAEBF1] bg-[#FAFAFC] text-[#B9BDCB] cursor-not-allowed"
                              : "border-[#E5E7EF] bg-white text-[#6B7280] hover:border-[#C4B5FD] hover:bg-[#FAFAFE] hover:-translate-y-0.5"
                        }`}
                      >
                        <span className={`text-xl ${selected ? "" : "grayscale-0"}`}>{t.icon}</span>
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </fieldset>

            {/* ── Player URL ───────────────────────────────────────────── */}
            <fieldset className="space-y-1.5">
              <legend className="sr-only">Player URL</legend>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#A0A5B8]">
                <Link2 className="h-3.5 w-3.5 text-[#F59E0B]" />
                Player URL
                <span className="h-px flex-1 bg-[#F1F2F6]" />
              </div>
              <div className="flex items-stretch rounded-xl border border-[#E5E7EF] bg-white overflow-hidden focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15">
                <span className="grid place-items-center px-3 text-[13px] font-semibold text-[#9CA3AF] bg-[#FAFAFC] border-r border-[#E5E7EF] select-none">
                  /
                </span>
                <input
                  value={formData.slug || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })
                  }
                  placeholder="e.g. newyear-gift"
                  className="flex-1 min-w-0 px-3 py-2.5 font-mono text-[13px] focus:outline-none"
                  aria-label="Game URL slug"
                />
              </div>
              <p className="text-[11px] text-[#6B7280] leading-relaxed">
                {formData.slug ? (
                  <>
                    Players open{" "}
                    <span className="px-1.5 py-0.5 rounded bg-[#1D4ED8]/[0.07] font-mono text-[11px] text-[#1D4ED8]">
                      /{formData.slug}
                    </span>
                  </>
                ) : (
                  "Empty = auto from title. This URL avoids reserved names (login, admin, …)."
                )}
              </p>
            </fieldset>

            {/* ── Assignment ───────────────────────────────────────────── */}
            <fieldset className="space-y-1.5">
              <legend className="sr-only">Assignment</legend>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#A0A5B8]">
                <Settings2 className="h-3.5 w-3.5 text-[#10B981]" />
                Assignment
                <span className="h-px flex-1 bg-[#F1F2F6]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[12.5px] font-semibold text-[#3A3F4E]">
                    Team <span className="text-red-400">*</span>
                  </label>
                  <Select value={formData.team} onValueChange={(value) => setFormData({ ...formData, team: value || "KING88" })}>
                    <SelectTrigger className="h-11 rounded-xl border-[#E5E7EF] focus:ring-2 focus:ring-[#2563EB]/15 focus:border-[#2563EB]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="KING88">KING88</SelectItem>
                      <SelectItem value="SKY24">SKY24</SelectItem>
                      <SelectItem value="B88">B88</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[12.5px] font-semibold text-[#3A3F4E]">Spin Rules</label>
                  <Select
                    value={formData.spinConditionId || "__default"}
                    onValueChange={(value) => setFormData({ ...formData, spinConditionId: value && value !== "__default" ? value : "" })}
                  >
                    <SelectTrigger className="h-11 rounded-xl border-[#E5E7EF] focus:ring-2 focus:ring-[#2563EB]/15 focus:border-[#2563EB]">
                      <SelectValue>
                        {(() => {
                          const sel = activeConditions.find((c) => c.id === formData.spinConditionId);
                          return sel
                            ? `${sel.name} (${sel.spinType === "FIXED" ? `Fixed ${sel.maxSpins || "∞"}` : `Daily ${sel.maxSpinsPerDay}/day`})`
                            : "Global spin rules";
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__default">Global spin rules</SelectItem>
                      {activeConditions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} ({c.spinType === "FIXED" ? `Fixed ${c.maxSpins || "∞"}` : `Daily ${c.maxSpinsPerDay}/day`})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </fieldset>

            {/* ── Schedule ─────────────────────────────────────────────── */}
            <fieldset className="space-y-1.5">
              <legend className="sr-only">Schedule</legend>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#A0A5B8]">
                <CalendarDays className="h-3.5 w-3.5 text-[#3B82F6]" />
                Schedule
                <span className="h-px flex-1 bg-[#F1F2F6]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="game-start" className="text-[12.5px] font-semibold text-[#3A3F4E]">
                    Start Date <span className="text-red-400">*</span>
                  </label>
                  <Input id="game-start" type="date" value={formData.startDate} onChange={(e) => setFormData({ ...formData, startDate: e.target.value })} className="h-11 rounded-xl border-[#E5E7EF] focus:ring-2 focus:ring-[#2563EB]/15 focus:border-[#2563EB]" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="game-end" className="text-[12.5px] font-semibold text-[#3A3F4E]">
                    End Date <span className="text-red-400">*</span>
                  </label>
                  <Input id="game-end" type="date" value={formData.endDate} onChange={(e) => setFormData({ ...formData, endDate: e.target.value })} className="h-11 rounded-xl border-[#E5E7EF] focus:ring-2 focus:ring-[#2563EB]/15 focus:border-[#2563EB]" />
                </div>
              </div>
              <div className="mt-1 flex items-center justify-between rounded-xl border border-[#EAEBF1] bg-[#FAFAFC] px-3.5 py-3">
                <div>
                  <p className="text-[12.5px] font-semibold text-[#3A3F4E]">Visible to players</p>
                  <p className="text-[11px] text-[#9CA3AF]">{formData.isActive ? "Live in the players' games hub" : "Hidden until you enable it"}</p>
                </div>
                <Switch
                  id="game-active"
                  checked={formData.isActive}
                  onCheckedChange={(checked) => setFormData({ ...formData, isActive: checked })}
                />
              </div>
            </fieldset>

            {/* after-create tip */}
            <div className="rounded-xl bg-[#F8F9FA] border border-[#F1F2F6] px-3.5 py-3">
              <p className="text-[11.5px] text-[#6B7280] leading-relaxed">
                After creating: assign its <strong className="text-[#3A3F4E]">prize pool</strong> on the Prizes page and create
                <strong className="text-[#3A3F4E]"> player accounts</strong> on the Accounts page — both are one click away on the game card.
              </p>
            </div>
          </form>

          {/* Sticky footer actions */}
          <DialogFooter className="sticky bottom-0 z-10 flex flex-row-reverse gap-2.5 bg-white/95 backdrop-blur border-t border-[#F1F2F6] px-5 sm:px-6 py-4 mt-0">
            <Button
              type="submit"
              onClick={handleSave}
              disabled={isSaving}
              className="h-11 flex-1 sm:flex-[1.4] rounded-xl text-white font-semibold shadow-md transition-all hover:opacity-90 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:hover:scale-100"
              style={{ background: "linear-gradient(135deg, #1D4ED8 0%, #8B5CF6 100%)" }}
            >
              {isSaving ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Saving…
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <Save className="h-4 w-4" />
                  {editingGame ? "Save Changes" : "Create Game"}
                </span>
              )}
            </Button>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)} className="h-11 flex-1 rounded-xl border-[#E2E8F0] text-[#6B7280] hover:bg-[#FAFAFC]">
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
