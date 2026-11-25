"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar } from "@/features/admin/Sidebar";
import { AdminHeader } from "@/features/admin/Header";

export function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ id: string; name: string; fullName?: string; role: string; permissions?: string[]; teams?: string[]; photoUrl?: string | null } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isSmallScreen, setIsSmallScreen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);

  // Check screen size immediately
  useEffect(() => {
    const checkScreenSize = () => {
      const isSmall = window.innerWidth < 1024;
      setIsSmallScreen(isSmall);
      setSidebarCollapsed(false);
      setSidebarHidden(isSmall); // Hidden on small screens, visible on large screens
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);
    return () => window.removeEventListener("resize", checkScreenSize);
  }, []);

  // Auth probe: /api/admin/me is a zero-DB cookie check. The session used to be
  // probed with the heavy /api/admin/dashboard (6 sequential DB round-trips
  // against the remote DB), which stalled every admin page load by seconds.
  useEffect(() => {
    fetch("/api/admin/me", { credentials: "include" })
      .then((res) => {
        if (res.ok) {
          return res.json();
        }
        return null;
      })
      .then((data) => {
        if (data?.admin) {
          setCurrentUser({
            id: data.admin.id,
            name: data.admin.name,
            fullName: data.admin.fullName,
            role: data.admin.role,
            permissions: data.admin.permissions || [],
            teams: data.admin.teams || [],
            photoUrl: data.admin.photoUrl || null,
          });
          setIsAuthenticated(true);
          setIsLoading(false);
        } else {
          setIsLoading(false);
          router.push("/admin/login");
        }
      })
      .catch(() => {
        setIsLoading(false);
        router.push("/admin/login");
      });
  }, [router]);

  // The sidebar/header logo is served by /api/admin/logo as a real image with
  // ETag revalidation. The settings JSON (which carries a multi-MB base64
  // adminLogoUrl) is no longer fetched at layout level, so admin loads stop
  // downloading megabytes just to render the nav.
  const adminLogoUrl = "/api/admin/logo";

  if (isLoading || !isAuthenticated) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "#F6F7FA",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          className="spin"
          style={{
            width: "36px",
            height: "36px",
            borderRadius: "50%",
            border: "3px solid rgba(124, 65, 215, 0.22)",
            borderTopColor: "#2563EB",
          }}
        />
      </div>
    );
  }

  return (
    <div className="admin-content-root" style={{ minHeight: "100vh", background: "#F6F7FA", zIndex: 1 }}>
      <AdminSidebar
        collapsed={sidebarCollapsed}
        hidden={isSmallScreen ? sidebarHidden : false}
        onCollapsedChange={setSidebarCollapsed}
        onHiddenChange={setSidebarHidden}
        adminLogoUrl={adminLogoUrl}
        permissions={currentUser?.permissions}
        role={currentUser?.role}
      />
      <AdminHeader
        user={currentUser}
        sidebarCollapsed={sidebarCollapsed}
        sidebarHidden={isSmallScreen ? sidebarHidden : false}
        isSmallScreen={isSmallScreen}
        onSidebarToggle={() => setSidebarHidden(!sidebarHidden)}
      />
      <main
        style={{
          paddingTop: "60px",
          paddingLeft: isSmallScreen
            ? (sidebarHidden ? "0" : "260px")
            : (sidebarCollapsed ? "76px" : "260px"),
          // No minHeight here: the wrapper keeps the full-height canvas, and a
          // second 100vh main made every page ~74px taller than the viewport —
          // forcing a phantom scrollbar even for a 2-row table.
          transition: "padding-left 0.3s ease",
          position: "relative",
          zIndex: 1,
        }}
      >
        <div style={{ padding: isSmallScreen ? "14px" : "24px" }}>{children}</div>
      </main>

      {/* Modern professional type for the whole admin shell: Geist renders
          Latin and Khmer glyphs fall back to the project's Khmer fonts, in
          both locales (beats the data-locale Khmer override for the admin UI).
          !important is required to outweigh html[data-locale="kh"] * rules. */}
      <style>{`
        .admin-content-root, .admin-content-root *,
        [data-slot="dialog-content"], [data-slot="dialog-content"] * {
          /* dialogs render in a body-level portal, outside the shell — cover them too */
          font-family: var(--font-geist-sans), "Khmer Battambang", "Niroth", "Battambang", "Moul", "Khmer OS", system-ui, sans-serif !important;
        }
        .admin-content-root {
          color: #1A1D27;
        }
      `}</style>
    </div>
  );
}