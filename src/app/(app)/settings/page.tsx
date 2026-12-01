import { redirect } from "next/navigation";

// Settings moved to "My profile"; keep old links working.
export default function SettingsPage() {
  redirect("/profile");
}
