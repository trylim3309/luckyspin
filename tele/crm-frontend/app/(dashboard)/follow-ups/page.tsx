"use client";

import { useState, useEffect } from "react";
import {
  Calendar,
  Search,
  Filter,
  Plus,
  Loader2,
  Check,
  X,
  Clock,
  AlertCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { leadsApi, FollowUp } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils";
import Link from "next/link";

export default function FollowUpsPage() {
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showCompletedDialog, setShowCompletedDialog] = useState<string | null>(null);
  const [completionNotes, setCompletionNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchFollowUps();
  }, [statusFilter]);

  const fetchFollowUps = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (statusFilter !== "all") params.status = statusFilter;
      if (statusFilter === "upcoming") params.upcoming = "true";

      const response = await leadsApi.getFollowUps(params);
      setFollowUps(response.data || []);
    } catch (error) {
      console.error("Failed to fetch follow-ups:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = async (followUpId: string) => {
    setSubmitting(true);
    try {
      await leadsApi.updateFollowUp(followUpId, {
        status: "completed",
        notes: completionNotes || undefined,
      });
      setShowCompletedDialog(null);
      setCompletionNotes("");
      fetchFollowUps();
    } catch (error) {
      console.error("Failed to complete follow-up:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (followUpId: string) => {
    if (!confirm("Are you sure you want to cancel this follow-up?")) return;
    try {
      await leadsApi.updateFollowUp(followUpId, { status: "cancelled" });
      fetchFollowUps();
    } catch (error) {
      console.error("Failed to cancel follow-up:", error);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "upcoming":
        return <Badge variant="secondary">Upcoming</Badge>;
      case "due_today":
        return <Badge variant="warning">Due Today</Badge>;
      case "overdue":
        return <Badge variant="destructive">Overdue</Badge>;
      case "completed":
        return <Badge variant="success">Completed</Badge>;
      case "cancelled":
        return <Badge variant="outline">Cancelled</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "upcoming":
        return <Clock className="h-4 w-4 text-blue-500" />;
      case "due_today":
        return <AlertCircle className="h-4 w-4 text-orange-500" />;
      case "overdue":
        return <AlertCircle className="h-4 w-4 text-red-500" />;
      case "completed":
        return <Check className="h-4 w-4 text-green-500" />;
      case "cancelled":
        return <X className="h-4 w-4 text-gray-400" />;
      default:
        return null;
    }
  };

  const isOverdue = (scheduledAt: string) => {
    return new Date(scheduledAt) < new Date() && statusFilter !== "completed" && statusFilter !== "cancelled";
  };

  const isDueToday = (scheduledAt: string) => {
    const today = new Date().toDateString();
    const scheduled = new Date(scheduledAt).toDateString();
    return today === scheduled && statusFilter !== "completed" && statusFilter !== "cancelled";
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Follow-Ups</h1>
          <p className="text-text-secondary">Manage your follow-up tasks</p>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
                <SelectItem value="due_today">Due Today</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: "Upcoming", count: followUps.filter((f) => f.status === "upcoming").length, color: "text-blue-600" },
          { label: "Due Today", count: followUps.filter((f) => isDueToday(f.scheduled_at)).length, color: "text-orange-600" },
          { label: "Overdue", count: followUps.filter((f) => isOverdue(f.scheduled_at)).length, color: "text-red-600" },
          { label: "Completed", count: followUps.filter((f) => f.status === "completed").length, color: "text-green-600" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">{stat.label}</span>
                <span className={`text-2xl font-bold ${stat.color}`}>{stat.count}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Follow-ups Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            Follow-Up Tasks
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : followUps.length === 0 ? (
            <div className="text-center py-12">
              <Calendar className="h-12 w-12 text-text-secondary mx-auto mb-4" />
              <h3 className="text-lg font-medium text-text-primary mb-2">No follow-ups found</h3>
              <p className="text-text-secondary">
                {statusFilter === "all"
                  ? "Schedule follow-ups from lead profiles"
                  : "Try a different filter"}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lead</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Assigned To</TableHead>
                  <TableHead className="w-[120px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {followUps.map((followUp) => (
                  <TableRow
                    key={followUp.id}
                    className={isOverdue(followUp.scheduled_at) ? "bg-red-50" : ""}
                  >
                    <TableCell>
                      <Link
                        href={`/leads/${followUp.lead_id}`}
                        className="flex items-center gap-3 hover:underline"
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary/10 text-primary text-xs">
                            {followUp.lead_name?.charAt(0) || "?"}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium">
                          {followUp.lead_name || "Unknown Lead"}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-sm">
                          {formatDate(followUp.scheduled_at)}
                        </p>
                        <p className="text-xs text-text-secondary">
                          {new Date(followUp.scheduled_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm max-w-[200px] truncate" title={followUp.reason}>
                        {followUp.reason}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getStatusIcon(followUp.status)}
                        {getStatusBadge(
                          isOverdue(followUp.scheduled_at)
                            ? "overdue"
                            : isDueToday(followUp.scheduled_at)
                            ? "due_today"
                            : followUp.status
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm">{followUp.staff_name || "-"}</span>
                    </TableCell>
                    <TableCell>
                      {followUp.status !== "completed" && followUp.status !== "cancelled" && (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowCompletedDialog(followUp.id)}
                            className="text-green-600"
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCancel(followUp.id)}
                            className="text-red-600"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Complete Dialog */}
      <Dialog open={!!showCompletedDialog} onOpenChange={() => setShowCompletedDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete Follow-Up</DialogTitle>
            <DialogDescription>
              Mark this follow-up as completed
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Notes (optional)</label>
              <textarea
                className="flex w-full rounded-md border border-border bg-white px-3 py-2 text-sm min-h-[80px]"
                placeholder="Add any notes about this follow-up..."
                value={completionNotes}
                onChange={(e) => setCompletionNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCompletedDialog(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => showCompletedDialog && handleComplete(showCompletedDialog)}
              disabled={submitting}
            >
              {submitting ? "Completing..." : "Complete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
