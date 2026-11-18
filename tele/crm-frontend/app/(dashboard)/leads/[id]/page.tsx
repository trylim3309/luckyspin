"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  MessageSquare,
  Phone,
  Mail,
  Calendar,
  Tag as TagIcon,
  User,
  Clock,
  Send,
  Plus,
  Loader2,
  ExternalLink,
  UserPlus,
  Check,
  X,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { leadsApi, contactsApi, groupsApi, Lead, LeadStatus, LeadActivity, LeadNote, FollowUp, Tag, TelegramGroup } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const STATUS_OPTIONS: { value: LeadStatus; label: string; color: string }[] = [
  { value: "new", label: "New", color: "bg-blue-500" },
  { value: "contacted", label: "Contacted", color: "bg-orange-500" },
  { value: "interested", label: "Interested", color: "bg-yellow-500" },
  { value: "follow_up", label: "Follow Up", color: "bg-purple-500" },
  { value: "customer", label: "Customer", color: "bg-emerald-500" },
  { value: "not_interested", label: "Not Interested", color: "bg-gray-500" },
  { value: "blocked", label: "Blocked", color: "bg-red-500" },
  { value: "archived", label: "Archived", color: "bg-gray-400" },
];

export default function LeadProfilePage({ params }: { params: { id: string } }) {
  const { toast } = useToast();
  const { id } = params;
  const router = useRouter();
  const [lead, setLead] = useState<Lead | null>(null);
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [notes, setNotes] = useState<LeadNote[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");

  // Dialogs
  const [showNoteDialog, setShowNoteDialog] = useState(false);
  const [showFollowUpDialog, setShowFollowUpDialog] = useState(false);
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [showInviteDialog, setShowInviteDialog] = useState(false);

  // Data
  const [groups, setGroups] = useState<TelegramGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  // Form states
  const [noteContent, setNoteContent] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpTime, setFollowUpTime] = useState("");
  const [followUpReason, setFollowUpReason] = useState("");
  const [newStatus, setNewStatus] = useState<LeadStatus>("new");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchLead();
    fetchTags();
    fetchGroups();
  }, [id]);

  const fetchLead = async () => {
    try {
      const response = await leadsApi.get(id);
      setLead(response.data);
      setActivities(response.data.activities || []);
      setNotes(response.data.notes || []);
      setNewStatus(response.data.status);
    } catch (error) {
      console.error("Failed to fetch lead:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchTags = async () => {
    try {
      const response = await leadsApi.getTags();
      setTags(response.data || []);
    } catch (error) {
      console.error("Failed to fetch tags:", error);
    }
  };

  const fetchGroups = async () => {
    try {
      const response = await groupsApi.list(1, 100, "destination");
      const bothResponse = await groupsApi.list(1, 100, "both");
      const allGroups = [
        ...(response.data.items || []),
        ...((bothResponse.data.items || []).filter(
          (g: TelegramGroup) => !response.data.items?.find((r: TelegramGroup) => r.id === g.id)
        )),
      ];
      setGroups(allGroups);
    } catch (error) {
      console.error("Failed to fetch groups:", error);
    }
  };

  const handleAddContact = async () => {
    setSubmitting(true);
    try {
      const response = await contactsApi.addContact(id);
      if (response.data.success) {
        toast({ title: "Success", description: "Contact added successfully!" });
      } else {
        toast({ title: "Failed", description: response.data.message, variant: "destructive" });
      }
      fetchLead();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to add contact", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInviteToGroup = async () => {
    if (!selectedGroupId) {
      toast({ title: "No group selected", description: "Please select a group", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const response = await contactsApi.inviteToGroup(id, selectedGroupId);
      if (response.data.success) {
        toast({ title: "Success", description: "Invited successfully!" });
      } else if (response.data.invite_method === "link_fallback") {
        toast({ title: "Partial success", description: `Direct invite failed: ${response.data.message}. Please use the invite link instead.`, variant: "destructive" });
      } else {
        toast({ title: "Failed", description: response.data.message, variant: "destructive" });
      }
      setShowInviteDialog(false);
      fetchLead();
    } catch (error: any) {
      toast({ title: "Error", description: error.response?.data?.detail || "Failed to invite", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddNote = async () => {
    if (!noteContent.trim()) return;
    setSubmitting(true);
    try {
      await leadsApi.addNote(id, noteContent);
      setNoteContent("");
      setShowNoteDialog(false);
      fetchLead();
    } catch (error) {
      console.error("Failed to add note:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFollowUp = async () => {
    if (!followUpDate || !followUpTime || !followUpReason) return;
    setSubmitting(true);
    try {
      const scheduledAt = new Date(`${followUpDate}T${followUpTime}:00`).toISOString();
      await leadsApi.createFollowUp({
        lead_id: id,
        scheduled_at: scheduledAt,
        reason: followUpReason,
      });
      setFollowUpDate("");
      setFollowUpTime("");
      setFollowUpReason("");
      setShowFollowUpDialog(false);
      fetchLead();
    } catch (error) {
      console.error("Failed to create follow-up:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async () => {
    setSubmitting(true);
    try {
      await leadsApi.updateStatus(id, newStatus);
      setShowStatusDialog(false);
      fetchLead();
    } catch (error) {
      console.error("Failed to update status:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status: LeadStatus) => {
    const option = STATUS_OPTIONS.find((s) => s.value === status);
    return (
      <Badge className={`${option?.color} text-white border-0`}>
        {option?.label || status}
      </Badge>
    );
  };

  const getLeadScoreBadge = (score: number) => {
    if (score >= 70) return <Badge variant="warning">🔥 Hot Lead ({score})</Badge>;
    if (score >= 40) return <Badge variant="secondary">🟡 Warm Lead ({score})</Badge>;
    return <Badge variant="outline">⚪ New Lead ({score})</Badge>;
  };

  const getActivityIcon = (action: string) => {
    switch (action) {
      case "imported":
        return <UserPlus className="h-4 w-4 text-blue-500" />;
      case "status_changed":
        return <Check className="h-4 w-4 text-green-500" />;
      case "note_added":
        return <TagIcon className="h-4 w-4 text-purple-500" />;
      case "follow_up_scheduled":
        return <Calendar className="h-4 w-4 text-orange-500" />;
      case "assigned":
        return <User className="h-4 w-4 text-indigo-500" />;
      default:
        return <Clock className="h-4 w-4 text-gray-500" />;
    }
  };

  const formatActivity = (activity: LeadActivity) => {
    switch (activity.action) {
      case "imported":
        return "Imported from group";
      case "status_changed":
        return `Status changed to ${String(activity.details?.new_status ?? "")}`;
      case "note_added":
        return "Note added";
      case "follow_up_scheduled":
        return "Follow-up scheduled";
      case "assigned":
        return "Assigned to staff";
      default:
        return activity.action;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="flex flex-col items-center justify-center h-64">
        <p className="text-text-secondary mb-4">Lead not found</p>
        <Button onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Go Back
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4 mr-2" />
          </Button>
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarFallback className="bg-primary/10 text-primary text-xl">
                {lead.first_name?.charAt(0) || lead.username?.charAt(0) || "?"}
              </AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-2xl font-bold">
                {lead.first_name} {lead.last_name || ""}
              </h1>
              <p className="text-text-secondary">
                {lead.username ? `@${lead.username}` : `Telegram ID: ${lead.telegram_user_id}`}
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {lead.username && (
            <Button
              variant="outline"
              onClick={() => window.open(`https://t.me/${lead.username}`, "_blank")}
            >
              <ExternalLink className="h-4 w-4 mr-2" />
              Open Telegram
            </Button>
          )}
          <Button onClick={() => setShowStatusDialog(true)}>
            Change Status
          </Button>
        </div>
      </div>

      {/* Status and Score */}
      <div className="flex items-center gap-4">
        {getStatusBadge(lead.status)}
        {getLeadScoreBadge(lead.lead_score)}
        {lead.tags.map((tag) => (
          <Badge
            key={tag.id}
            variant="outline"
            style={{ borderColor: tag.color, color: tag.color }}
          >
            {tag.name}
          </Badge>
        ))}
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="notes">Notes ({notes.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity ({activities.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Telegram Information */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Telegram Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">User ID</span>
                  <span className="font-mono">{lead.telegram_user_id}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Username</span>
                  <span>
                    {lead.username ? (
                      <a
                        href={`https://t.me/${lead.username}`}
                        target="_blank"
                        className="text-primary hover:underline"
                      >
                        @{lead.username}
                      </a>
                    ) : (
                      "Not set"
                    )}
                  </span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Phone</span>
                  <span>{lead.phone || "Hidden"}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Premium</span>
                  <span>{lead.is_premium ? "Yes" : "No"}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Verified</span>
                  <span>{lead.is_verified ? "Yes" : "No"}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Bot</span>
                  <span>{lead.is_bot ? "Yes" : "No"}</span>
                </div>
              </CardContent>
            </Card>

            {/* CRM Information */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">CRM Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Status</span>
                  {getStatusBadge(lead.status)}
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Lead Score</span>
                  <span>{lead.lead_score}/100</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Assigned To</span>
                  <span>{lead.staff_name || "Unassigned"}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Last Contacted</span>
                  <span>{lead.last_contacted_at ? formatDate(lead.last_contacted_at) : "Never"}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Imported</span>
                  <span>{formatDate(lead.created_at)}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Source Groups */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Source Groups</CardTitle>
            </CardHeader>
            <CardContent>
              {lead.source_groups.length === 0 ? (
                <p className="text-text-secondary">No source groups recorded</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {lead.source_groups.map((group, i) => (
                    <Badge key={i} variant="outline">
                      {group}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quick Actions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Quick Actions</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setShowNoteDialog(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Note
                </Button>
                <Button variant="outline" onClick={() => setShowFollowUpDialog(true)}>
                  <Calendar className="h-4 w-4 mr-2" />
                  Schedule Follow-Up
                </Button>
                {lead.username && (
                  <Button
                    variant="outline"
                    onClick={() => window.open(`https://t.me/${lead.username}`, "_blank")}
                  >
                    <MessageSquare className="h-4 w-4 mr-2" />
                    Open Chat
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={handleAddContact}
                  disabled={submitting}
                >
                  <UserPlus className="h-4 w-4 mr-2" />
                  Add Contact
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedGroupId("");
                    setShowInviteDialog(true);
                  }}
                >
                  <Users className="h-4 w-4 mr-2" />
                  Invite to Group
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notes" className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setShowNoteDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Add Note
            </Button>
          </div>
          {notes.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center">
                <p className="text-text-secondary">No notes yet</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {notes.map((note) => (
                <Card key={note.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="text-sm">{note.content}</p>
                        <p className="text-xs text-text-secondary mt-2">
                          {note.staff_name} • {formatDateTime(note.created_at)}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="activity" className="space-y-4">
          {activities.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center">
                <p className="text-text-secondary">No activity yet</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {activities.map((activity) => (
                <Card key={activity.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      <div className="p-2 rounded-full bg-surface-100">
                        {getActivityIcon(activity.action)}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm">{formatActivity(activity)}</p>
                        {activity.details?.note_preview && (
                          <p className="text-xs text-text-secondary mt-1 italic">
                            &quot;{String(activity.details.note_preview)}&quot;
                          </p>
                        )}
                        <p className="text-xs text-text-secondary mt-1">
                          {activity.staff_name || "System"} • {formatDateTime(activity.created_at)}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Add Note Dialog */}
      <Dialog open={showNoteDialog} onOpenChange={setShowNoteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Note</DialogTitle>
            <DialogDescription>
              Add a private note about this lead
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="note">Note</Label>
              <textarea
                id="note"
                className="flex w-full rounded-md border border-border bg-white px-3 py-2 text-sm min-h-[100px]"
                placeholder="Enter your note..."
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNoteDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddNote} disabled={submitting || !noteContent.trim()}>
              {submitting ? "Saving..." : "Save Note"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Follow-Up Dialog */}
      <Dialog open={showFollowUpDialog} onOpenChange={setShowFollowUpDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Follow-Up</DialogTitle>
            <DialogDescription>
              Schedule a follow-up task for this lead
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="time">Time</Label>
                <Input
                  id="time"
                  type="time"
                  value={followUpTime}
                  onChange={(e) => setFollowUpTime(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reason">Reason</Label>
              <textarea
                id="reason"
                className="flex w-full rounded-md border border-border bg-white px-3 py-2 text-sm min-h-[80px]"
                placeholder="Reason for follow-up..."
                value={followUpReason}
                onChange={(e) => setFollowUpReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowFollowUpDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateFollowUp}
              disabled={submitting || !followUpDate || !followUpTime || !followUpReason.trim()}
            >
              {submitting ? "Creating..." : "Create Follow-Up"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Status Dialog */}
      <Dialog open={showStatusDialog} onOpenChange={setShowStatusDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change Lead Status</DialogTitle>
            <DialogDescription>
              Update the status of this lead
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Select value={newStatus} onValueChange={(v) => setNewStatus(v as LeadStatus)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowStatusDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateStatus} disabled={submitting}>
              {submitting ? "Updating..." : "Update Status"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite to Group Dialog */}
      <Dialog open={showInviteDialog} onOpenChange={setShowInviteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite to Group</DialogTitle>
            <DialogDescription>
              Select a company group to invite this lead
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="group">Company Group</Label>
              <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a group" />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInviteDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleInviteToGroup} disabled={submitting || !selectedGroupId}>
              {submitting ? "Inviting..." : "Invite"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
