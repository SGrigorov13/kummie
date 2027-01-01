import { appIcon } from "@/lib/app-icon";

/** 180: the iPhone home screen. */
const SIZES: Record<string, number> = { "icon-180.png": 180, "icon-192.png": 192, "icon-512.png": 512 };

// Drawn once, during the build.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(SIZES).map((file) => ({ file }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return appIcon(SIZES[(await params).file] ?? 192);
}
