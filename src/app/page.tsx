import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (hasPermission(user, "dashboard:management")) {
    redirect("/dashboard");
  }
  if (user.groups.includes("SALES_REP")) {
    redirect("/sales");
  }
  if (hasPermission(user, "leads:read")) {
    redirect("/leads");
  }
  if (hasPermission(user, "websites_seo:manage")) {
    redirect("/designer");
  }
  redirect("/cleaner");
}
