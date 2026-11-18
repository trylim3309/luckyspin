"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3, Download, TrendingUp, Users, UserCheck, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";

interface DashboardStats {
  total_leads: number;
  leads_by_status: Record<string, number>;
  leads_by_source: { source: string; count: number }[];
  recent_leads: number;
  hot_leads: number;
  leads_with_phone: number;
  conversion_funnel: {
    new: number;
    contacted: number;
    interested: number;
    customer: number;
  };
  conversion_rates: {
    contacted_pct: number;
    interested_pct: number;
    customer_pct: number;
  };
}

interface StaffMetric {
  staff_id: string;
  staff_name: string;
  role: string;
  total_leads: number;
  contacted_leads: number;
  converted_leads: number;
  completed_followups: number;
  conversion_rate: number;
}

interface StaffPerformance {
  staff_metrics: StaffMetric[];
}

export default function AnalyticsPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [staffMetrics, setStaffMetrics] = useState<StaffPerformance | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const [statsRes, staffRes] = await Promise.all([
        api.get("/analytics/dashboard"),
        api.get("/analytics/staff-performance"),
      ]);
      setStats(statsRes.data);
      setStaffMetrics(staffRes.data);
    } catch (error) {
      console.error("Failed to fetch analytics:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    const data = {
      exported_at: new Date().toISOString(),
      dashboard_stats: stats,
      staff_performance: staffMetrics,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics-${new Date().toISOString().split("T")[0]}.json`;
    a.click();
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Analytics</h1>
            <p className="text-text-secondary">CRM performance and conversion analytics</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <Skeleton className="h-20" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Analytics</h1>
          <p className="text-text-secondary">CRM performance and conversion analytics</p>
        </div>
        <Button variant="outline" onClick={handleExport}>
          <Download className="h-4 w-4 mr-2" />
          Export Report
        </Button>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-text-secondary text-sm">Total Leads</p>
                <p className="text-3xl font-bold">{stats?.total_leads || 0}</p>
              </div>
              <Users className="h-10 w-10 text-primary/20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-text-secondary text-sm">Hot Leads</p>
                <p className="text-3xl font-bold text-orange-500">{stats?.hot_leads || 0}</p>
              </div>
              <Star className="h-10 w-10 text-orange-500/20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-text-secondary text-sm">Contacted</p>
                <p className="text-3xl font-bold text-blue-500">{stats?.conversion_rates?.contacted_pct || 0}%</p>
              </div>
              <UserCheck className="h-10 w-10 text-blue-500/20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-text-secondary text-sm">Conversion Rate</p>
                <p className="text-3xl font-bold text-green-500">{stats?.conversion_rates?.customer_pct || 0}%</p>
              </div>
              <TrendingUp className="h-10 w-10 text-green-500/20" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Conversion Funnel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            Conversion Funnel
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {[
              { label: "New Leads", value: stats?.conversion_funnel?.new || 0, color: "bg-blue-500" },
              { label: "Contacted", value: stats?.conversion_funnel?.contacted || 0, color: "bg-blue-400" },
              { label: "Interested", value: stats?.conversion_funnel?.interested || 0, color: "bg-yellow-500" },
              { label: "Customers", value: stats?.conversion_funnel?.customer || 0, color: "bg-green-500" },
            ].map((stage, i) => {
              const maxVal = stats?.total_leads || 1;
              const pct = Math.round((stage.value / maxVal) * 100);
              return (
                <div key={stage.label} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>{stage.label}</span>
                    <span className="font-medium">{stage.value} ({pct}%)</span>
                  </div>
                  <div className="h-3 bg-surface-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${stage.color} rounded-full transition-all`}
                      style={{ width: `${Math.max(pct, 2)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Leads by Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Leads by Status</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {stats?.leads_by_status && Object.entries(stats.leads_by_status).map(([status, count]) => (
                <div key={status} className="flex justify-between items-center">
                  <Badge variant="outline" className="capitalize">{status.replace("_", " ")}</Badge>
                  <span className="font-medium">{count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Staff Performance</CardTitle>
          </CardHeader>
          <CardContent>
            {staffMetrics?.staff_metrics && staffMetrics.staff_metrics.length > 0 ? (
              <div className="space-y-3">
                {staffMetrics.staff_metrics.map((staff) => (
                  <div key={staff.staff_id} className="flex justify-between items-center">
                    <div>
                      <p className="font-medium">{staff.staff_name}</p>
                      <p className="text-xs text-text-secondary capitalize">{staff.role}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{staff.total_leads} leads</p>
                      <p className="text-xs text-green-600">{staff.conversion_rate}% converted</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-text-secondary text-center py-4">No staff data available</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
