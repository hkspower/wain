import type { Metadata } from "next";
import OrderTracker from "@/components/OrderTracker";
import PageTop from "@/components/PageTop";

export const metadata: Metadata = {
  title: "طلباتي",
  description: "تابع طلباتك المسبقة — وين وصل كل طلب، ومتى يصير جاهز للاستلام.",
  // Nothing here is content: the page is empty until a device that has placed
  // an order opens it. Keeping it out of search also keeps it out of previews.
  robots: { index: false, follow: false, nocache: true },
  // No canonical: the layout's «/» beside «noindex» said «do not index me,
  // I am the home page».
  alternates: { canonical: null },
};

export default function OrdersPage() {
  return (
    <>
    <PageTop />
    <div className="mx-auto max-w-3xl gutter py-2 sm:py-3">
      <h1 className="font-display text-3xl font-bold text-ink-900 sm:text-4xl">طلباتي</h1>
      <p className="mt-2 text-pretty text-ink-600">
        الطلبات اللي أرسلتها من هالمتصفح. الدفع دايماً عند الاستلام.
      </p>
      <div className="mt-8">
        <OrderTracker />
      </div>
    </div>
    </>
  );
}
