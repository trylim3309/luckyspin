"use client";

import { useEffect, useState, useRef } from "react";
import { Upload, X, Atom } from "lucide-react";

interface CampaignSetting {
  id: string;
  name: string;
  title: string;
  subtitle: string | null;
  themeColor: string;
  adminLogoUrl: string | null;
  isActive: boolean;
}

interface UploadButtonProps {
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  accept?: string;
}

/**
 * Downscale + re-encode a picked image client-side before it's stored as a
 * base64 data URL. The old flow shipped the raw multi-MB file in one PUT,
 * which always died on this network (large-transfer stalls >90s) and would
 * pass Vercel's 4.5MB body limit only for small files. The logo renders at
 * 140x56, so a 512px encode is visually lossless and typically <150KB,
 * making the save instant.
 */
async function downscaleToDataUrl(file: File, maxSize = 512): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not decode image"));
      image.src = objectUrl;
    });
    // PNG keeps transparency (logos); 512px cap keeps the payload tiny.
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No canvas context");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function UploadButton({ onChange, accept = "image/*" }: UploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={onChange}
        style={{ display: "none" }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "10px 20px",
          background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)",
          color: "#FFFFFF",
          border: "none",
          borderRadius: "8px",
          fontSize: "14px",
          fontWeight: 500,
          cursor: "pointer",
          transition: "all 0.2s ease",
          boxShadow: "0 2px 8px rgba(109, 65, 215, 0.3)",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-1px)";
          e.currentTarget.style.boxShadow = "0 4px 12px rgba(109, 65, 215, 0.4)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.boxShadow = "0 2px 8px rgba(109, 65, 215, 0.3)";
        }}
      >
        <Upload style={{ width: "18px", height: "18px" }} />
        Choose File
      </button>
    </>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<CampaignSetting | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [adminPreview, setAdminPreview] = useState<string | null>(null);
  const adminFileName = useRef<string>("");

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const response = await fetch("/api/admin/settings", { credentials: "include" });
      if (response.ok) {
        const data = await response.json();
        setSettings(data.settings);
        if (data.settings?.adminLogoUrl) {
          setAdminPreview(data.settings.adminLogoUrl);
        }
      }
    } catch (error) {
      console.error("Failed to fetch settings:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "admin"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("Please select an image file");
      return;
    }
    downscaleToDataUrl(file)
      .then((dataUrl) => {
        setAdminPreview(dataUrl);
        adminFileName.current = file.name;
      })
      .catch((error) => {
        console.error("Image optimization failed:", error);
        alert("Could not process that image. Try a different file.");
      });
  };

  const handleSave = async () => {
    if (!settings) {
      alert("Settings not loaded yet. Please wait and try again.");
      return;
    }
    setIsSaving(true);
    try {
      console.log("Saving with id:", settings.id);
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: settings.id,
          adminLogoUrl: adminPreview || "",
        }),
        credentials: "include",
      });
      const data = await response.json();
      console.log("Save response:", response.status, data);
      if (response.ok) {
        setSettings(data.settings);
        alert("Saved!");
      } else {
        alert(data.error || "Failed to save settings");
      }
    } catch (error) {
      console.error("Failed to save settings:", error);
      alert("Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = (type: "admin") => {
    setAdminPreview(null);
    adminFileName.current = "";
  };

  if (isLoading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "384px",
        }}
      >
        <div
          className="spin"
          style={{
            width: "36px",
            height: "36px",
            borderRadius: "50%",
            border: "3px solid rgba(124, 65, 215, 0.22)",
            borderTopColor: "#7C4DF1",
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Atom style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Branding</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Wheel logo and admin panel logo</p>
          </div>
        </div>
      </div>

      <div
        style={{
          background: "#FFFFFF",
          borderRadius: "14px",
          border: "1px solid #EAEBF1",
          boxShadow: "0 1px 3px rgba(15,20,40,0.05)",
          padding: "24px",
        }}
      >
        <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
          {/* Admin Panel Logo */}
          <div style={{ flex: "1 1 260px", maxWidth: "600px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "10px",
                  background: "rgba(94, 95, 250, 0.06)",
                  border: "1px solid rgba(94, 95, 250, 0.16)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Atom style={{ width: 17, height: 17, color: "#5E5EFA" }} />
              </div>
              <div>
                <p style={{ fontSize: "14px", fontWeight: 650, color: "#1A1D27", lineHeight: 1.3 }}>Admin Panel Logo</p>
                <p style={{ fontSize: "11px", color: "#8A8FA3" }}>Admin sidebar</p>
              </div>
            </div>

            <div style={{ marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <UploadButton onChange={(e) => handleFileChange(e, "admin")} />
                {adminPreview && (
                  <span style={{ fontSize: "12.5px", color: "#10B981", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                    ✓ Image selected
                  </span>
                )}
              </div>
              <p style={{ fontSize: "11.5px", color: "#8A8FA3", marginTop: "10px" }}>
                PNG, JPG, or WebP — any size works. Images are auto-optimized to 512px before saving.
              </p>
            </div>

            {adminPreview && (
              <div>
                <div
                  style={{
                    width: "80px",
                    height: "80px",
                    borderRadius: "10px",
                    border: "3px solid #5E5EFA",
                    overflow: "hidden",
                    background: "#F5F6FA",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: "10px",
                  }}
                >
                  <img
                    src={adminPreview}
                    alt="Admin Logo preview"
                    style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    onError={() => setAdminPreview(null)}
                  />
                </div>
                <button
                  onClick={() => handleRemove("admin")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "7px 13px",
                    background: "transparent",
                    color: "#DC2626",
                    border: "1px solid #FDD9D9",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = "#FEF2F2"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                >
                  <X style={{ width: 13, height: 13 }} />
                  Remove Logo
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ borderTop: "1px solid #F1F2F6", marginTop: "24px", paddingTop: "20px", display: "flex", justifyContent: "flex-end" }}>
          <button
            onClick={handleSave}
            disabled={isSaving}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              width: "170px",
              height: "42px",
              borderRadius: "12px",
              color: "#FFFFFF",
              fontWeight: 600,
              fontSize: "14px",
              transition: "all 0.2s ease",
              background: isSaving
                ? "#A78BFA"
                : "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)",
              border: "none",
              cursor: isSaving ? "not-allowed" : "pointer",
              boxShadow: "0 6px 18px rgba(124, 77, 241, 0.28)",
            }}
            onMouseEnter={(e) => {
              if (!isSaving) {
                e.currentTarget.style.transform = "translateY(-1px)";
                e.currentTarget.style.boxShadow = "0 8px 22px rgba(124, 77, 241, 0.38)";
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.boxShadow = "0 6px 18px rgba(124, 77, 241, 0.28)";
            }}
          >
            {isSaving ? (
              <>
                <div
                  className="spin"
                  style={{
                    width: "16px",
                    height: "16px",
                    borderRadius: "50%",
                    border: "2px solid rgba(255,255,255,0.3)",
                    borderTopColor: "#FFFFFF",
                  }}
                />
                Saving...
              </>
            ) : (
              "Save Changes"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}