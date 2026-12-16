import Link from "next/link";
import SiteIcon from "@/components/SiteIcon";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-28 text-center">
      <p className="flex justify-center text-accent-400">
        <SiteIcon name="compass" className="size-16" />
      </p>
      <h1 className="site-h mt-6 text-3xl font-bold text-white">
        Wrong turn on the Gulf Road.
      </h1>
      <p className="mt-3 text-white/75">
        This page doesn&apos;t exist — but plenty of great places do.
      </p>
      <Link
        href="/en/explore"
        className="mt-8 rounded-xl bg-accent-600 px-6 py-3 font-semibold text-accent-950 shadow-md transition hover:bg-accent-500"
      >
        Find a real place →
      </Link>
    </div>
  );
}
