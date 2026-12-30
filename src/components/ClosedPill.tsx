import { IconClosed } from "@/components/icons-rare";

/** «مسكّر»: a place found by its name that nobody can go to. */
export default function ClosedPill({ className = "px-2 py-0.5 text-xs" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-ink-900 font-semibold text-white ${className}`}>
      <IconClosed className="size-3.5" />
      مسكّر
    </span>
  );
}
