import { AdminLayoutClient } from "@/features/admin/AdminLayoutClient";
import { LanguageProvider } from "@/i18n/LanguageProvider";

// Runs before paint so a stored dark theme doesn't flash light on load.
const adminThemeScript =
  'try{if(localStorage.getItem("admin-theme")==="dark"){document.documentElement.classList.add("dark")}}catch(e){}';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: adminThemeScript }} />
      <LanguageProvider>
        <AdminLayoutClient>{children}</AdminLayoutClient>
      </LanguageProvider>
    </>
  );
}
