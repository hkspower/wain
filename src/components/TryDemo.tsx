import Link from "next/link";

/**
 * "Try the demo": a link to the sample race in the visitor's language. It has
 * no state and no script, so a page can place it anywhere without loading the
 * game. Arabic goes to /demo/ar and English to /demo.
 */
export default function TryDemo({
  lang = "en",
  className = "",
}: Readonly<{ lang?: "en" | "ar"; className?: string }>) {
  const ar = lang === "ar";
  return (
    <Link
      href={ar ? "/demo/ar" : "/demo"}
      lang={ar ? "ar" : "en"}
      className={`grn-btn grn-btn-primary tap inline-flex items-center justify-center px-6 py-3 text-base ${className}`}
    >
      {ar ? "جرّب النسخة التجريبية" : "Try the demo"}
    </Link>
  );
}
