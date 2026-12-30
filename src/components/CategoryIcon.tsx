import {
  IconBags,
  IconBurger,
  IconCutlery,
  IconDallah,
  IconFamily,
  IconGrid,
  IconMasks,
  IconPalm,
  IconTower,
} from "@/components/icons-category";

/** Maps a category's `icon` key to its drawing. */
export default function CategoryIcon({
  name,
  className = "size-7",
}: {
  name: string;
  className?: string;
}) {
  switch (name) {
    case "all":
      return <IconGrid className={className} />;
    case "tower":
      return <IconTower className={className} />;
    case "cutlery":
      return <IconCutlery className={className} />;
    case "burger":
      return <IconBurger className={className} />;
    case "coffee":
      return <IconDallah className={className} />;
    case "palm":
      return <IconPalm className={className} />;
    case "bag":
      return <IconBags className={className} />;
    case "masks":
      return <IconMasks className={className} />;
    // The key is older than the drawing: it was a Ferris wheel.
    case "ferris":
      return <IconFamily className={className} />;
    default:
      return <IconGrid className={className} />;
  }
}
