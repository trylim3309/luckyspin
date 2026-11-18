"use client";

import { useState, useEffect, useRef } from "react";
import {
  Megaphone,
  Plus,
  Loader2,
  MoreVertical,
  Pencil,
  Trash2,
  ImageIcon,
  Mic,
  Video,
  FileText,
  Send,
  X,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { promotionsApi, telegramApi, leadsApi, Promotion, PromotionMedia, } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function mediaIcon(mt: string) {
  switch (mt) {
    case "image": return <ImageIcon className="h-3 w-3" />;
    case "audio": return <Mic className="h-3 w-3" />;
    case "video": return <Video className="h-3 w-3" />;
    default: return <FileText className="h-3 w-3" />;
  }
}

export default function PromotionsPage() {
  const { toast } = useToast();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  // create/edit dialog
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [formName, setFormName] = useState("");
  const [formCaption, setFormCaption] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [removedMedia, setRemovedMedia] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  // delete dialog
  const [deleting, setDeleting] = useState<Promotion | null>(null);

  // send dialog
  const [sending, setSending] = useState<Promotion | null>(null);
  const [sendSending, setSendSending] = useState(false);
  const [sendLeads, setSendLeads] = useState<any[]>([]);
  const [sendSearch, setSendSearch] = useState("");
  const [sendSelected, setSendSelected] = useState<string[]>([]);
  const [sendAccountId, setSendAccountId] = useState("");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [sendResult, setSendResult] = useState<{ sent: number; failed: number; errors: string[] } | null>(null);

  useEffect(() => { fetchPromotions(); fetchAccounts(); }, []);

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      const active = (response.data.items || []).filter((a: any) => a.status === "active" && (!a.flood_wait_until || new Date(a.flood_wait_until) <= new Date()));
      setAccounts(active);
      if (active.length > 0) setSendAccountId((prev) => prev || active[0].id);
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    }
  };

  // Debounced lead search for the send dialog
  useEffect(() => {
    if (!sending) return;
    const t = setTimeout(async () => {
      try {
        const params: any = { page: 1, page_size: 25 };
        if (sendSearch) params.search = sendSearch;
        const response = await leadsApi.list(params);
        setSendLeads(response.data.items || []);
      } catch {
        /* keep old list */
      }
    }, 350);
    return () => clearTimeout(t);
  }, [sendSearch, sending]);

  const openSend = (p: Promotion) => {
    setSending(p);
    setSendSelected([]);
    setSendSearch("");
    setSendResult(null);
  };

  const handleSend = async () => {
    if (!sending || sendSelected.length === 0 || !sendAccountId) {
      toast({ title: "Missing selection", description: "Pick at least one lead and an account", variant: "destructive" });
      return;
    }
    setSendSending(true);
    try {
      const response = await promotionsApi.send(sending.id, {
        lead_ids: sendSelected,
        telegram_account_id: sendAccountId,
      });
      setSendResult({
        sent: response.data.sent || 0,
        failed: response.data.failed || 0,
        errors: response.data.errors || [],
      });
      toast({
        title: response.data.failed > 0 ? "Partially sent" : "Promotion sent",
        description: `Sent: ${response.data.sent}, Failed: ${response.data.failed}`,
        ...(response.data.failed > 0 ? { variant: "destructive" as const } : {}),
      });
      fetchPromotions();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to send", variant: "destructive" });
    } finally {
      setSendSending(false);
    }
  };

  const fetchPromotions = async () => {
    setLoading(true);
    try {
      const response = await promotionsApi.list();
      setPromotions(response.data.items || []);
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to load promotions", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setFormName("");
    setFormCaption("");
    setPendingFiles([]);
    setRemovedMedia([]);
    setShowForm(true);
  };

  const openEdit = (p: Promotion) => {
    setEditing(p);
    setFormName(p.name);
    setFormCaption(p.caption || "");
    setPendingFiles([]);
    setRemovedMedia([]);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!formName.trim()) {
      toast({ title: "Name required", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      let promoId = editing?.id;
      if (editing) {
        await promotionsApi.update(editing.id, { name: formName.trim(), caption: formCaption });
        for (const mid of removedMedia) {
          await promotionsApi.deleteMedia(editing.id, mid);
        }
        if (pendingFiles.length > 0) {
          await promotionsApi.addMedia(editing.id, pendingFiles);
        }
      } else {
        const res = await promotionsApi.create({ name: formName.trim(), caption: formCaption, files: pendingFiles });
        promoId = res.data.id;
      }
      toast({ title: editing ? "Promotion updated" : "Promotion created", description: formName.trim() });
      setShowForm(false);
      fetchPromotions();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to save promotion", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await promotionsApi.delete(deleting.id);
      toast({ title: "Deleted", description: deleting.name });
      setDeleting(null);
      fetchPromotions();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to delete", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const mediaUrl = (m: PromotionMedia) => {
    const base = m.url.startsWith("http") ? m.url : `${API_URL}${m.url}`;
    return base;
  };

  const filtered = promotions.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.caption || "").toLowerCase().includes(search.toLowerCase())
  );

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" });

  const fmtSize = (n: number | null) =>
    n == null ? "" : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.ceil(n / 1024)}KB`;

  // Local preview URL for files chosen but not yet uploaded
  const previewUrl = (file: File) => URL.createObjectURL(file);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Promotions</h1>
          <p className="text-sm text-text-secondary">
            {promotions.length} promotion{promotions.length !== 1 ? "s" : ""} · ready to send to leads
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4 mr-2" />
          Add Promotion
        </Button>
      </div>

      {/* Search */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <Input
              placeholder="Search promotions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-0">
            <div className="flex flex-col items-center py-16">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-100">
                <Megaphone className="h-7 w-7 text-text-secondary" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-text-primary">No promotions yet</h3>
              <p className="mt-1 max-w-xs text-center text-sm text-text-secondary">
                Create reusable promotions with a caption, poster images and voice notes — staff send them to leads.
              </p>
              <Button className="mt-4" onClick={openCreate}>
                <Plus className="h-4 w-4 mr-2" />
                Add Promotion
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const poster = p.media.find((m) => m.media_type === "image");
            const audio = p.media.find((m) => m.media_type === "audio");
            return (
              <Card key={p.id} className="flex flex-col overflow-hidden">
                {/* Poster or icon strip */}
                <div className="relative h-40 w-full bg-surface-100">
                  {poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl(poster)}
                      alt={p.name}
                      className="h-full w-full cursor-pointer object-cover"
                      onClick={() => window.open(mediaUrl(poster), "_blank")}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Megaphone className="h-10 w-10 text-text-secondary/50" />
                    </div>
                  )}
                  {p.media.length > (poster ? 1 : 0) && (
                    <Badge className="absolute right-2 top-2 bg-black/60 text-white border-0">
                      {p.media.length} file{p.media.length !== 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>
                <CardContent className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-text-primary">{p.name}</p>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openSend(p)}>
                          <Send className="h-4 w-4 mr-2" />
                          Send to Leads
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openEdit(p)}>
                          <Pencil className="h-4 w-4 mr-2" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-red-600 focus:text-red-600"
                          onClick={() => setDeleting(p)}
                        >
                          <Trash2 className="h-4 w-4 mr-2" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  {p.caption && (
                    <p className="mt-1 line-clamp-3 text-sm text-text-secondary">{p.caption}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.media.filter((m) => m.media_type !== "image").map((m) => (
                      m.media_type === "audio" ? (
                        <div key={m.id} className="flex items-center gap-2 rounded-lg bg-surface-100 px-2 py-1.5">
                          <Mic className="h-3.5 w-3.5 text-violet-600" />
                          <audio controls src={mediaUrl(m)} className="h-6 w-36" preload="none" />
                        </div>
                      ) : (
                        <a
                          key={m.id}
                          href={mediaUrl(m)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-surface-100 px-2 py-1.5 text-xs text-text-secondary hover:text-text-primary"
                        >
                          {mediaIcon(m.media_type)}
                          {m.original_name} ({fmtSize(m.file_size)})
                        </a>
                      )
                    ))}
                  </div>
                  <div className="mt-auto flex items-center justify-between pt-3 text-xs text-text-secondary">
                    <span>{fmtDate(p.created_at)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Send className="h-3 w-3" />
                      sent {p.sent_count || 0}×
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create/Edit Dialog */}
      <Dialog open={showForm} onOpenChange={(open) => { setShowForm(open); if (!open) setEditing(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Promotion" : "Add Promotion"}</DialogTitle>
            <DialogDescription>
              Caption text, poster pictures and voice notes — staff send these to leads.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                placeholder="e.g. July Birthday Bonus"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Caption (message text)</Label>
              <textarea
                rows={4}
                placeholder="The message staff will send to leads... emoji supported 🎂"
                value={formCaption}
                onChange={(e) => setFormCaption(e.target.value)}
                className="flex w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm transition-colors placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            {editing && (editing.media.length > 0 || removedMedia.length > 0) && (
              <div className="space-y-2">
                <Label>Current files</Label>
                <div className="flex flex-wrap gap-2">
                  {editing.media
                    .filter((m) => !removedMedia.includes(m.id))
                    .map((m) => (
                      <div key={m.id} className="group relative overflow-hidden rounded-lg border border-border">
                        {m.media_type === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={mediaUrl(m)} alt={m.original_name} className="h-16 w-16 object-cover" />
                        ) : (
                          <div className="flex h-16 w-20 items-center justify-center">
                            {mediaIcon(m.media_type)}
                          </div>
                        )}
                        <button
                          type="button"
                          title="Remove file"
                          className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white opacity-100"
                          onClick={() => setRemovedMedia((prev) => [...prev, m.id])}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>{editing ? "Add files" : "Files"} — poster images, voice notes (max 20MB each)</Label>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept="image/*,audio/*,video/*"
                className="hidden"
                onChange={(e) => {
                  setPendingFiles((prev) => [...prev, ...Array.from(e.target.files || [])]);
                  e.target.value = "";
                }}
              />
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <Plus className="h-4 w-4 mr-2" />
                Choose Files
              </Button>
              {pendingFiles.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {pendingFiles.map((f, i) => (
                    <div key={i} className="group relative overflow-hidden rounded-lg border border-border">
                      {f.type.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={previewUrl(f)} alt={f.name} className="h-16 w-16 object-cover" />
                      ) : (
                        <div className="flex h-16 w-24 items-center justify-center gap-1 text-xs text-text-secondary">
                          {f.type.startsWith("audio/") && <Mic className="h-4 w-4" />}
                          {f.name.slice(0, 18)}
                        </div>
                      )}
                      <button
                        type="button"
                        className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white"
                        onClick={() => setPendingFiles((prev) => prev.filter((_, j) => j !== i))}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? "Save Changes" : "Create Promotion"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send to Leads Dialog */}
      <Dialog open={!!sending} onOpenChange={(open) => { if (!open) { setSending(null); setSendResult(null); setSendSelected([]); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Send Promotion</DialogTitle>
            <DialogDescription>
              {sending?.name} will be sent as a Telegram message (caption + posters + voice) to the selected leads.
            </DialogDescription>
          </DialogHeader>

          {!sendResult ? (
            sending && (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label>Send using account</Label>
                  <Select value={sendAccountId} onValueChange={setSendAccountId}>
                    <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} {a.username ? `(@${a.username})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {accounts.length === 0 && (
                    <p className="text-xs text-red-500">No active accounts available.</p>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Leads ({sendSelected.length} selected)</Label>
                    {sendSelected.length > 0 && (
                      <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setSendSelected([])}>
                        Clear
                      </Button>
                    )}
                  </div>
                  <Input
                    placeholder="Search leads by name or username..."
                    value={sendSearch}
                    onChange={(e) => setSendSearch(e.target.value)}
                  />
                  <div className="max-h-64 space-y-1 overflow-y-auto">
                    {sendLeads.length === 0 && (
                      <p className="py-4 text-center text-xs text-text-secondary">No leads match…</p>
                    )}
                    {sendLeads.map((lead) => {
                      const picked = sendSelected.includes(lead.id);
                      return (
                        <button
                          key={lead.id}
                          type="button"
                          onClick={() =>
                            setSendSelected((prev) => picked ? prev.filter((id) => id !== lead.id) : [...prev, lead.id])
                          }
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${picked ? "border-primary bg-primary/5" : "border-border hover:bg-surface-50"}`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-text-primary">
                              {lead.first_name || "Unknown"} {lead.last_name || ""}
                            </p>
                            <p className="text-xs text-text-secondary">@{lead.username || lead.telegram_user_id}</p>
                          </div>
                          <span className={`h-4 w-4 shrink-0 rounded border ${picked ? "border-primary bg-primary" : "border-border"}`} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )
          ) : (
            <div className="space-y-3">
              <div className="rounded-lg bg-surface-100 p-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-text-secondary">Sent:</span><span className="font-bold text-emerald-600">{sendResult.sent}</span></div>
                <div className="flex justify-between"><span className="text-text-secondary">Failed:</span><span className="font-bold text-red-600">{sendResult.failed}</span></div>
              </div>
              {sendResult.errors.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="mb-1 text-xs font-medium text-red-600">Errors:</p>
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-red-600">
                    {sendResult.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}
                    {sendResult.errors.length > 5 && <li>…and {sendResult.errors.length - 5} more</li>}
                  </ul>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {!sendResult ? (
              <>
                <Button variant="outline" onClick={() => { setSending(null); setSendSelected([]); }}>Cancel</Button>
                <Button onClick={handleSend} disabled={sendSending || sendSelected.length === 0 || !sendAccountId}>
                  {sendSending ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Sending…</>
                  ) : (
                    <><Send className="h-4 w-4 mr-2" />Send to {sendSelected.length} Lead{sendSelected.length !== 1 ? "s" : ""}</>
                  )}
                </Button>
              </>
            ) : (
              <Button onClick={() => { setSending(null); setSendResult(null); setSendSelected([]); }}>Done</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Promotion</DialogTitle>
            <DialogDescription>
              Deleting <strong>{deleting?.name}</strong> and its {deleting?.media.length || 0} file(s) cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}