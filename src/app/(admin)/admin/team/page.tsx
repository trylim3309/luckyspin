"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/admin/DataTable";
import { Plus, Edit, ToggleLeft, ToggleRight, Handshake } from "lucide-react";
import useSWR from "swr";

interface Team {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
}

const defaultTeams = [
  { id: "1", name: "KING88", code: "KING88", description: "King88 Team", isActive: true, createdAt: new Date().toISOString() },
  { id: "2", name: "SKY24", code: "SKY24", description: "Sky24 Team", isActive: true, createdAt: new Date().toISOString() },
  { id: "3", name: "B88", code: "B88", description: "B88 Team", isActive: true, createdAt: new Date().toISOString() },
];

export default function TeamPage() {
  const [teams, setTeams] = useState<Team[]>(defaultTeams);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    code: "",
    description: "",
    isActive: true,
  });

  const handleOpenDialog = (team?: Team) => {
    if (team) {
      setEditingTeam(team);
      setFormData({
        name: team.name,
        code: team.code,
        description: team.description || "",
        isActive: team.isActive,
      });
    } else {
      setEditingTeam(null);
      setFormData({ name: "", code: "", description: "", isActive: true });
    }
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!formData.name.trim() || !formData.code.trim()) {
      alert("Name and Code are required");
      return;
    }

    if (editingTeam) {
      setTeams(teams.map(t => t.id === editingTeam.id ? { ...t, ...formData } : t));
    } else {
      setTeams([...teams, { id: Date.now().toString(), ...formData, createdAt: new Date().toISOString() }]);
    }
    setIsDialogOpen(false);
  };

  const handleToggle = (team: Team) => {
    setTeams(teams.map(t => t.id === team.id ? { ...t, isActive: !t.isActive } : t));
  };

  const getColorBadge = (code: string) => {
    const colors: Record<string, string> = {
      KING88: "#9333EA",
      SKY24: "#3B82F6",
      B88: "#F97316",
    };
    return colors[code] || "#6B7280";
  };

  const columns = [
    {
      key: "code",
      label: "Team",
      nowrap: true,
      render: (team: Team) => {
        const color = getColorBadge(team.code);
        return (
          <span
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[11.5px] font-bold uppercase tracking-wider"
            style={{ background: `${color}12`, border: `1px solid ${color}2E`, color }}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: color }} />
            {team.code}
          </span>
        );
      },
    },
    { key: "name", label: "Name", render: (team: Team) => (
      <span className="text-[13.5px] font-semibold text-[#1A1D27]">{team.name}</span>
    )},
    { key: "description", label: "Description", render: (team: Team) => (
      <span className="text-[13px] text-[#5A6072]">{team.description || "—"}</span>
    )},
    {
      key: "isActive",
      label: "Status",
      nowrap: true,
      render: (team: Team) => (
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
          style={{
            background: team.isActive ? "#EAF7EF" : "#F5F6FA",
            border: `1px solid ${team.isActive ? "#C9EDD5" : "#EAEBF1"}`,
            color: team.isActive ? "#15803D" : "#5A6072",
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: team.isActive ? "#22C55E" : "#9AA0B2" }} />
          {team.isActive ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      nowrap: true,
      render: (team: Team) => (
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => handleToggle(team)}
            className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
            title={team.isActive ? "Deactivate" : "Activate"}
          >
            {team.isActive ? (
              <ToggleRight className="w-5 h-5 text-green-600" />
            ) : (
              <ToggleLeft className="w-5 h-5 text-slate-400" />
            )}
          </button>
          <button
            onClick={() => handleOpenDialog(team)}
            className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors"
            title="Edit"
          >
            <Edit className="w-4 h-4 text-[#5A6072]" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Handshake style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Team Management</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Manage your teams</p>
          </div>
        </div>
        <Button
          onClick={() => handleOpenDialog()}
          className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
          style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Team
        </Button>
      </div>

      <DataTable data={teams} columns={columns} onEdit={handleOpenDialog} />

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTeam ? "Edit Team" : "Add New Team"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Team Code</label>
              <Input
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                placeholder="e.g. KING88"
                disabled={!!editingTeam}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Team name"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Team description"
              />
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
              {editingTeam ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
