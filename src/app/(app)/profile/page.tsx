import { Building2, KeyRound, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import { requireActor } from "@/server/auth/session";
import { db } from "@/server/db";
import { emailConfigured } from "@/server/email";
import { Badge, Card, CardHeader } from "@/components/ui";
import { PasswordForm, ProfileForm } from "@/components/settings-forms";
import { AvatarUploader } from "@/components/profile/avatar-uploader";
import { avatarUrl } from "@/lib/avatar";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "My profile" };

export default async function ProfilePage() {
  const actor = await requireActor();
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id }, include: { entities: { include: { entity: true } } } });
  const roles = [...new Set(actor.grants.map((g) => g.roleName))];

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div aria-hidden className="relative h-28 bg-black">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:28px_28px]" />
          <div className="absolute -top-20 right-10 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(220,38,38,0.45),transparent)]" />
          <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#dc2626]/60 to-transparent" />
        </div>
        <div className="flex flex-col gap-5 px-6 pb-6 sm:flex-row sm:items-end">
          <div className="-mt-14">
            <AvatarUploader userId={user.id} name={user.name} url={avatarUrl(user.id, user.avatarKey)} />
          </div>
          <div className="min-w-0 flex-1 sm:pb-8">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{user.name}</h1>
            <p className="text-sm text-slate-600">{[user.jobTitle, actor.departmentName].filter(Boolean).join(" · ") || "Add your job title below"}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {roles.map((r) => (
                <Badge key={r} tone="red">
                  {r}
                </Badge>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><UserRound className="h-4 w-4 text-brand-500" /> Personal details</span>} description="Your name and job title fill the Initiator section of new purchase requests. Requests already submitted keep the details they had." />
            <div className="p-5">
              <ProfileForm name={user.name} jobTitle={user.jobTitle ?? ""} phone={user.phone ?? ""} />
            </div>
          </Card>
          <Card id="password" className="scroll-mt-24">
            <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-brand-500" /> Password</span>} description={user.passwordChangedAt ? `Last changed ${fmtDate(user.passwordChangedAt)}` : undefined} />
            <div className="p-5">
              <PasswordForm />
            </div>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand-500" /> Account & access</span>} description="Managed by your administrator" />
          <dl className="space-y-4 p-5 text-sm">
            <div className="flex gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <div>
                <dt className="text-xs text-slate-500">Sign-in email</dt>
                <dd className="font-medium break-all text-slate-900">{user.email}</dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="font-medium text-slate-900">{user.phone ?? "—"}</dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <div>
                <dt className="text-xs text-slate-500">Department · Entities</dt>
                <dd className="font-medium text-slate-900">{actor.departmentName ?? "—"}</dd>
                <dd className="mt-1 flex flex-wrap gap-1">
                  {user.entities.map((e) => (
                    <Badge key={e.entityId}>{e.entity.name}</Badge>
                  ))}
                </dd>
              </div>
            </div>
            <div className="border-t border-slate-200 pt-4 text-xs text-slate-500">
              <p>Email notifications: {emailConfigured() ? "on" : "in-app only"}</p>
              <p className="mt-1">Last sign-in: {user.lastLoginAt ? fmtDate(user.lastLoginAt) : "—"}</p>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
