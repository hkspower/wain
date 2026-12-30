import type { Metadata } from "next";
import PageTop from "@/components/PageTop";
import ShouqCenter from "@/components/ShouqCenter";

/**
 * Her call centre again, at the address every «كلّم شوق» link has used since
 * September. One screen at two addresses, so it names the other as its own
 * (canonical), and the sitemap lists that one.
 *
 * The one difference is what a call from here rings over: /search, where its
 * answers land, pushed on the tap. A call from /callcenter/ comes back to the
 * page it was placed from when nothing was asked on it.
 */
export const metadata: Metadata = {
  title: "مركز الاتصال",
  description: "كلّم شوق، أو اكتب لسالم، أو اختار رقم — ويدلّونك على أحسن مكان بالكويت.",
  alternates: { canonical: "/callcenter" },
};

export default function FindPage() {
  return (
    <>
      <PageTop />
      <ShouqCenter onCall="search" />
    </>
  );
}
