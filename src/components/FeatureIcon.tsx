import SiteIcon from "@/components/SiteIcon";

// The website's feature cards draw their icon from the shared pack
// (src/lib/site-icons.ts) in the logo amber. The copy still carries the emoji
// it always did; the pack maps each one to its icon, so no copy changes.
export default function FeatureIcon({ emoji, className = "size-7" }: { emoji: string; className?: string }) {
  return <SiteIcon emoji={emoji} className={`${className} text-accent-400`} />;
}
