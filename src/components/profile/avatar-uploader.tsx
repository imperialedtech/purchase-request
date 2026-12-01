"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { cn, initials } from "@/lib/utils";

/** Large avatar with "change photo" and "remove" controls. Uploads go straight to the avatar API. */
export function AvatarUploader({ userId, name, url }: { userId: string; name: string; url: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState(url);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function upload(file: File) {
    setError(null);
    if (file.size > 2 * 1024 * 1024) return setError("The photo must be under 2 MB");
    start(async () => {
      const fd = new FormData();
      fd.set("file", file);
      const r = await fetch(`/api/users/${userId}/avatar`, { method: "POST", body: fd });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok) return setError(j.error ?? "Upload failed");
      setSrc(j.url ?? null);
      router.refresh();
    });
  }

  function remove() {
    setError(null);
    start(async () => {
      const r = await fetch(`/api/users/${userId}/avatar`, { method: "DELETE" });
      if (!r.ok) return setError("Could not remove the photo");
      setSrc(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-center gap-2 sm:items-start">
      <div className="group relative">
        <div className={cn("flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-brand-600 text-3xl font-semibold text-white ring-4 ring-surface", pending && "opacity-60")}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={name} className="h-full w-full object-cover" />
          ) : (
            initials(name)
          )}
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={pending}
          className="absolute right-0 bottom-0 flex h-9 w-9 items-center justify-center rounded-full bg-surface text-slate-800 shadow-lg ring-1 ring-slate-300 transition hover:bg-slate-100"
          aria-label="Change profile photo"
          title="Change photo"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f);
            e.target.value = "";
          }}
        />
      </div>
      <div className="flex gap-3 text-xs">
        <button type="button" onClick={() => input.current?.click()} disabled={pending} className="font-medium text-brand-700 hover:underline">
          {src ? "Change photo" : "Upload photo"}
        </button>
        {src && (
          <button type="button" onClick={remove} disabled={pending} className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600">
            <Trash2 className="h-3 w-3" /> Remove
          </button>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-[11px] text-slate-500">PNG, JPG or WebP · up to 2 MB</p>
    </div>
  );
}
