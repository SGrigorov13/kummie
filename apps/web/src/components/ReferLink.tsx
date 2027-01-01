"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useDemoStore } from "@/lib/demo-store";
import { useLocale } from "@/lib/locale";
import { href } from "@/lib/paths";

/**
 * To Профил → Доведи приятел for members, to sign-up for guests (D-114). Never placed on Teen routes.
 */
export function ReferLink({ className, children }: { className: string; children: ReactNode }) {
  const locale = useLocale();
  const { inAccount } = useDemoStore();
  return (
    <Link className={className} href={href(locale, inAccount ? "/account#referral" : "/signup")}>
      {children}
    </Link>
  );
}
