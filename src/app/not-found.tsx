import Link from "next/link";
import { RootShell } from "@/app/root-shell";

// The 404 for any address outside both language trees.
export default function RootNotFound() {
  return (
    <RootShell lang="en" dir="ltr">
      <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-28 text-center">
        <p className="text-6xl">🧭</p>
        <h1 className="site-h mt-6 text-3xl font-bold text-white">Wrong turn on the Gulf Road.</h1>
        <p className="mt-3 text-white/60">This page doesn&apos;t exist.</p>
        <Link href="/" className="mt-8 rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-md transition hover:bg-brand-700">
          Back to the start →
        </Link>
      </div>
    </RootShell>
  );
}
