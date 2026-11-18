"use client";

import { useState, useEffect } from "react";
import {
  ListTodo,
  Search,
  Filter,
  Loader2,
  Pause,
  Play,
  Square,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { jobsApi, Job } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    fetchJobs();
  }, [statusFilter, page]);

  const fetchJobs = async () => {
    setLoading(true);
    try {
      const params: any = { page, page_size: 20 };
      if (statusFilter !== "all") params.status = statusFilter;
      const response = await jobsApi.list(params);
      setJobs(response.data.items || []);
      setTotalPages(response.data.pages);
    } catch (error) {
      console.error("Failed to fetch jobs:", error);
    } finally {
      setLoading(false);
    }
  };

  const handlePause = async (jobId: string) => {
    setActionLoading(jobId);
    try {
      await jobsApi.pause(jobId);
      fetchJobs();
    } catch (error) {
      console.error("Failed to pause job:", error);
    } finally {
      setActionLoading(null);
    }
  };

  const handleResume = async (jobId: string) => {
    setActionLoading(jobId);
    try {
      await jobsApi.resume(jobId);
      fetchJobs();
    } catch (error) {
      console.error("Failed to resume job:", error);
    } finally {
      setActionLoading(null);
    }
  };

  const handleStop = async (jobId: string) => {
    if (!confirm("Are you sure you want to stop this job?")) return;
    setActionLoading(jobId);
    try {
      await jobsApi.stop(jobId);
      fetchJobs();
    } catch (error) {
      console.error("Failed to stop job:", error);
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "queued":
        return <Badge variant="secondary">Queued</Badge>;
      case "running":
        return <Badge className="bg-blue-500 text-white">Running</Badge>;
      case "completed":
        return <Badge className="bg-green-500 text-white">Completed</Badge>;
      case "failed":
        return <Badge variant="destructive">Failed</Badge>;
      case "paused":
        return <Badge variant="warning">Paused</Badge>;
      case "cancelled":
        return <Badge variant="outline">Cancelled</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "queued":
        return <Clock className="h-4 w-4 text-gray-400" />;
      case "running":
        return <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />;
      case "completed":
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case "failed":
        return <XCircle className="h-4 w-4 text-red-500" />;
      case "paused":
        return <Pause className="h-4 w-4 text-yellow-500" />;
      case "cancelled":
        return <Square className="h-4 w-4 text-gray-400" />;
      default:
        return null;
    }
  };

  const getJobTypeLabel = (type: string) => {
    switch (type) {
      case "import_members":
        return "Import Members";
      case "add_contacts":
        return "Add Contacts";
      case "invite_to_group":
        return "Invite to Group";
      case "send_messages":
        return "Send Messages";
      default:
        return type;
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Jobs</h1>
          <p className="text-text-secondary">Background tasks and operations</p>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="queued">Queued</SelectItem>
                <SelectItem value="running">Running</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="paused">Paused</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Jobs Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ListTodo className="h-5 w-5 text-primary" />
            Background Jobs
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : jobs.length === 0 ? (
            <div className="text-center py-12">
              <ListTodo className="h-12 w-12 text-text-secondary mx-auto mb-4" />
              <h3 className="text-lg font-medium text-text-primary mb-2">No jobs found</h3>
              <p className="text-text-secondary">
                {statusFilter === "all"
                  ? "Import members or add contacts to see jobs here"
                  : "Try a different filter"}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead>Successful</TableHead>
                  <TableHead>Failed</TableHead>
                  <TableHead>Skipped</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-[150px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getStatusIcon(job.status)}
                        <span className="font-medium">{getJobTypeLabel(job.job_type)}</span>
                      </div>
                      {job.error_message && (
                        <p className="text-xs text-red-500 mt-1 max-w-[200px] truncate">
                          {job.error_message}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{getStatusBadge(job.status)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 bg-surface-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-primary rounded-full transition-all"
                            style={{ width: `${job.progress_percent}%` }}
                          />
                        </div>
                        <span className="text-sm">{job.progress_percent}%</span>
                      </div>
                      <p className="text-xs text-text-secondary mt-1">
                        {job.processed_items.toLocaleString()} / {job.total_items.toLocaleString()}
                      </p>
                    </TableCell>
                    <TableCell>
                      <span className="text-green-600">{job.successful_items.toLocaleString()}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-red-600">{job.failed_items.toLocaleString()}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-gray-500">{job.skipped_items.toLocaleString()}</span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm">{formatDateTime(job.created_at)}</span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {job.status === "running" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handlePause(job.id)}
                            disabled={actionLoading === job.id}
                          >
                            <Pause className="h-4 w-4" />
                          </Button>
                        )}
                        {job.status === "paused" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleResume(job.id)}
                            disabled={actionLoading === job.id}
                          >
                            <Play className="h-4 w-4" />
                          </Button>
                        )}
                        {(job.status === "running" || job.status === "queued" || job.status === "paused") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleStop(job.id)}
                            disabled={actionLoading === job.id}
                            className="text-red-600"
                          >
                            <Square className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-text-secondary">
            Page {page} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
