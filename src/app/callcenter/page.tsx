import type { Metadata } from "next";
import PageTop from "@/components/PageTop";
import ShouqCenter from "@/components/ShouqCenter";

export const metadata: Metadata = {
  title: "مركز الاتصال",
  description: "كلّم شوق، أو اكتب لسالم، أو اختار رقم — ويدلّونك على أحسن مكان بالكويت.",
  alternates: { canonical: "/callcenter" },
};

export default function CallCenterPage() {
  return (
    <>
      <PageTop />
      <ShouqCenter />
    </>
  );
}
