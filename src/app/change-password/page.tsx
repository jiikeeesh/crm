import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { logoutAction } from "@/actions/auth";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { LogOut } from "lucide-react";

export default async function ChangePasswordPage() {
  const user = await requireUser();

  if (!user.mustChangePassword) {
    const target =
      user.groups.includes("DEVELOPER") ||
      user.groups.includes("OWNER") ||
      user.groups.includes("MANAGER")
        ? "/dashboard"
        : user.groups.includes("SALES_REP")
          ? "/leads"
          : user.groups.includes("DESIGN")
            ? "/websites-seo"
            : "/cleaner";
    redirect(target);
  }

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="bg-[#07222b] px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Squeaky Kleaners"
              className="w-11 h-11 rounded-xl object-contain shrink-0"
            />
            <div>
              <h1 className="text-base font-bold leading-tight">
                Set Your New Password
              </h1>
              <p className="text-xs text-slate-300">
                Squeaky Kleaners CRM &bull; First Login / Password Reset
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
            <div className="font-semibold">
              Welcome, {user.name} ({user.staffCode || user.email})
            </div>
            <p className="text-amber-800">
              You signed in with a temporary password. Please create your own
              personal password before accessing the CRM.
            </p>
          </div>

          <ChangePasswordForm />

          <form action={logoutAction} className="pt-2 border-t border-slate-100">
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out and switch account
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
