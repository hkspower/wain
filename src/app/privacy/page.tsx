import Link from "next/link";
import type { Metadata } from "next";
import { IconBack, IconCheck } from "@/components/icons";
import { IconLocate } from "@/components/icons-rare";
import { WAIN_AI_ANY_AGENT_ENABLED, WAIN_AI_COPY } from "@/lib/wain-ai";
import { TTS_BRIDGE_ON } from "@/lib/tts-bridge";
import PageTop from "@/components/PageTop";

export const metadata: Metadata = {
  title: "الخصوصية والكوكيز",
  description:
    "«وين» ما يستخدم كوكيز تتبّع ولا أدوات تحليلات. هذي التفاصيل الكاملة عن البيانات في الموقع.",
  alternates: { canonical: "/privacy/" },
};

/** Whether this build carries شوق's recorded lines (next.config.ts). */
const CLIPS_SHIPPED = process.env.NEXT_PUBLIC_WAIN_VOICE_CLIPS === "1";

const noCookies = [
  "ما نحط أي كوكيز على جهازك.",
  "ما نستخدم Google Analytics ولا أي أداة تتبّع.",
  "ما فيه بكسل إعلاني ولا أدوات تتبّع من شبكات التواصل.",
  "الخطوط من موقعنا نفسه، فما نطلبها من أحد.",
];

export default function PrivacyPage() {
  return (
    <>
    <PageTop />
    <div className="measure mx-auto max-w-3xl gutter py-2 sm:py-3">
      <h1 className="font-display text-3xl font-bold text-ink-900 sm:text-4xl">
        الخصوصية والكوكيز
      </h1>
      <p className="mt-3 text-lg leading-relaxed text-ink-600">
        {/* «وما يجمع عنك أي بيانات» was here, full stop, and it stopped being
            exactly true the day the endpoints under /api/ started keeping a
            technical log — a line per request, with the address reduced to a
            hash and the sentence left out entirely, described in «الاستضافة»
            below. Nobody would call that profiling, and that is not the point:
            a privacy page that overstates is the same defect as one that
            denies the database, which this file already had to fix once. */}
        {/* «الشي الوحيد اللي نسجّله» ended this line, meaning the endpoints'
            technical log. It stopped being the only thing on 1 October, when
            the agent's own settings were read: شوق's calls and سالم's typed
            chats are recorded and kept by ElevenLabs on our account, with no
            expiry. What a visitor sends us by hand is a third (23 December: it
            said «وبس» after the log line while orders, votes and registrations
            were rows in our own database), so the summary names it. The provider
            is named once on this page — in «المكالمة والمحادثة المكتوبة
            تنحفظ» below — and called «مزوّد خدمة الصوت» everywhere else, on
            request (2 October): the owner wanted the brand off every visible
            surface but the one sentence a privacy page owes a reader. */}
        {/* The page describes the build it ships in. Which sentences show is
            decided by the switches it reads (WAIN_AI_ANY_AGENT_ENABLED and
            TTS_BRIDGE_ON, wain-ai.ts and tts-bridge.ts), so a build with no
            agent id says nothing about a call that it does not have. Which
            build is live is build.json's business, not this comment's. */}
        باختصار: <strong className="text-ink-900">«وين» ما يستخدم كوكيز</strong>، وما
        يتتبّعك، وما عنده حساب لك. الصفحة هذي تشرح الوضع بالتفصيل — بما فيه
        اللي ينحفظ: سطر تقني بسيط عندنا، واللي ترسله لنا بنفسك — طلب، دور،
        تصويت، أو تسجيل محل
        {WAIN_AI_ANY_AGENT_ENABLED ? (
          <>
            ، و
            <a href="#wain-ai" className="font-semibold link">
              مكالمات شوق ومحادثات سالم
            </a>{" "}
            عند مزوّد خدمة الصوت.
          </>
        ) : (
          <>
            . أما{" "}
            <a href="#wain-ai" className="font-semibold link">
              مكالمات شوق ومحادثات سالم
            </a>{" "}
            فما تنحفظ عندنا ولا عند أحد ثاني.
          </>
        )}
      </p>

      {/* No cookies: the one big box, since it is the answer people come for. */}
      <section className="mt-10 rounded-3xl bg-sea-400 p-4 sm:p-5 text-ink-900">
        <h2 className="font-display text-xl font-semibold">
          ما نستخدم كوكيز — أبداً
        </h2>
        <ul role="list" className="mt-4 space-y-2.5">
          {noCookies.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed">
              <IconCheck className="mt-0.5 size-4 shrink-0" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm leading-relaxed">
          عشان جذي ما بتشوف نافذة «وافق على الكوكيز» في «وين» — ما فيه شي توافق
          عليه من الأساس.
        </p>
      </section>

      {/* Location */}
      <section className="mt-6 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink-900">
          <IconLocate className="size-5 text-ink-900" />
          موقعك
        </h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
          {/* A button asks, and nothing else does: «موقعي» on the full map
              (MapView, 23 December) and the two on the registration form. The
              first keeps the answer in the page's memory and sends it nowhere.
              What neither can hide is that the streets around it are then asked
              for from OpenStreetMap: the form's map comes to it the moment it is
              known, with nothing submitted. Whatever changes there changes this
              text. */}
          <p>
            «وين» ما يطلب موقعك إلا إذا ضغطت الزر بنفسك: على الخريطة، أو وأنت
            تسجّل مكانك.
          </p>
          <p>
            <strong className="text-ink-900">على الخريطة:</strong> نحطك عليها
            ونرتّب لك الأماكن من الأقرب. موقعك{" "}
            <strong className="text-ink-900">يبقى بجهازك</strong>: ما ينرسل لنا
            ولا ينحفظ، ويروح إذا سكّرت الصفحة. بس صورة الشوارع حولك تجي من
            OpenStreetMap، فيشوفون أي منطقة قاعد تشوف، وما يدرون إنها مكانك.
          </p>
          <p>
            <strong className="text-ink-900">وأنت تسجّل مكانك:</strong> يحط
            الدبّوس على مكانك بسرعة، وما ينرسل لنا إلا لما ترسل نموذج التسجيل
            نفسه. وصورة الشوارع حوله تجي من OpenStreetMap من أول ما يتحدد،
            فيشوفون المنطقة وما يدرون إنها مكانك.
          </p>
        </div>
      </section>

      {/* The basemap. This section exists because it is the only third party
          that loads without the visitor asking for it — شوق waits for a press,
          a business submission waits for a submit, and the map does not wait
          for anything. ("the submission webhook" is what this said, and it was
          wrong twice over: submissions go to wain's own /api/wain.php, and the n8n host it
          pointed at is in the CSP only as the NEXT_PUBLIC_WAIN_TTS_URL escape
          hatch. Nothing in the browser posts a submission to a webhook.)
          Leaving the map undisclosed was the page's one real
          omission: it made «ما يوصل شي لأي طرف ثاني» read as true site-wide
          when a place page had already sent an IP to openstreetmap.org. */}
      <section className="mt-6 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="font-display text-xl font-semibold text-ink-900">الخريطة</h2>
        {/* Rewritten 1 October to what ships. It described one map — the
            sandboxed embed on place pages, receiving «بس إحداثيات المكان» —
            when /search had drawn the same embed for the whole result set
            since August, and «حرّك الخريطة» had fetched tile images straight
            from tile.openstreetmap.org, outside any sandbox, since
            20 September. Checked before writing: both iframes carry
            sandbox="allow-scripts" and referrerPolicy="no-referrer"; Leaflet
            1.9.4 sets no referrer policy on its tiles, so the site's own
            strict-origin-when-cross-origin applies and they see the origin
            only. Whatever changes when a map loads changes this text in the
            same commit. */}
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
          <p>
            الخرائط في «وين» من{" "}
            <strong className="text-ink-900">OpenStreetMap</strong> — مشروع خرائط
            مفتوح، مو شركة إعلانات. متصفحك يطلبها منهم مباشرة، فيشوفون عنوان
            الـ IP حقك مثل أي موقع تفتحه، وتنطبق سياسة خصوصيتهم. وتوصلك بطريقتين:
          </p>
          <p>
            <strong className="text-ink-900">الخريطة الثابتة</strong> — اللي تطلع
            بصفحة المكان ويم القائمة ونتايج البحث: داخل إطار معزول (sandbox) بدون صلاحية
            same-origin، يعني{" "}
            <strong className="text-ink-900">المتصفح نفسه يمنعها</strong> إنها
            تحط كوكيز أو تقرا أي شي من الموقع — مو وعد منهم، قاعدة يفرضها
            متصفحك عليهم. وما يوصلهم عنوان الصفحة ولا كلمات بحثك: بس حدود
            المنطقة اللي تبين — حول المكان اللي فاتحه، أو المنطقة اللي فيها نتايج
            بحثك، أو اللي حول محلك وأنت تسجّله.
          </p>
          <p>
            <strong className="text-ink-900">الخريطة اللي تتحرك</strong> — بس إذا
            فتحت «الخريطة» من الشريط أو ضغطت «حرّك الخريطة»: متصفحك يطلب صور الخريطة منهم مباشرة، بدون
            الإطار المعزول. فيشوفون أي جزء من الخريطة قاعد تشوف وأنت تحرّكها
            وتقرّبها، وإن الطلب جاي من wainkw.com — اسم الموقع بس، مو الصفحة.
            ولا شي من هذا يوصلنا إحنا.
          </p>
        </div>
      </section>

      {/* lib/recent.ts keeps them, and the box itself empties them. The question
          is in the address on purpose, and an address is what a host logs. */}
      <section className="mt-6 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="font-display text-xl font-semibold text-ink-900">البحث</h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
          <p>
            اللي تكتبه بصندوق البحث ندوّر عليه داخل جهازك، بدليل وين. ويطلع
            بعنوان الصفحة عشان تقدر ترسل بحثك لغيرك، ومثل أي عنوان تفتحه، إذا
            انفتحت الصفحة منه يوصل العنوان لخادمنا.
          </p>
          <p>
            وآخر ٦ أشياء دوّرت عليها تنحفظ{" "}
            <strong className="text-ink-900">بمتصفحك بس</strong> (Local Storage)،
            عشان ترجع لها بضغطة. وتقدر تمسحها من «امسحها» تحت صندوق البحث.
          </p>
        </div>
      </section>

      {/* وين AI */}
      <section id="wain-ai" className="mt-6 scroll-mt-4 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="font-display text-xl font-semibold text-ink-900">
          مكالمة شوق ومحادثة سالم
        </h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
          <p>
            {WAIN_AI_COPY.name} ما تشتغل إلا إذا اتصلت فيها أنت — بالضغط على زر
            الاتصال، وتقدر تنهي المكالمة في أي وقت. قبل جذي ما يتحمّل شي منها
            ولا يصير أي اتصال خارجي، والمايك ما يشتغل إلا بعد ما تعطي الإذن.
          </p>
          {/* The recent calls on her call centre (lib/call-log.ts), in every
              build: they are the device's, whoever answered the call. */}
          <p>
            وآخر خمس مكالمات لك — كلّمت منو، ومتى، وشنو سألت — تنحفظ في{" "}
            <strong className="text-ink-900">متصفحك أنت بس</strong> (Local
            Storage) عشان تعيدها بضغطة من صفحة مركز الاتصال، وتمسحها من نفس
            المكان، وما ينرسل منها شي لأحد.
          </p>
{WAIN_AI_ANY_AGENT_ENABLED ? (
            <>
          {/* Read off the agent's settings, not assumed: record_voice on,
              retention_days -1, audio and transcripts not deleted, topic and
              sentiment analysis on (WAIN_AI_RECORDING in lib/wain-ai.ts says
              when this must be re-read). The owner chose to keep them and
              disclose them — so this paragraph says exactly that, including
              the part a reader would least expect: there is no expiry. */}
          <p>
            <strong className="text-ink-900">
              المكالمة والمحادثة المكتوبة تنحفظ.
            </strong>{" "}
            لمّا تكلّم شوق أو تكتب لسالم، خدمة{" "}
            <strong className="text-ink-900">ElevenLabs</strong> اللي يشتغلون
            عليها تسجّل صوت المكالمة وتحفظ نصها، وتحفظ الرسائل المكتوبة بعد،
            تحت حسابنا عندهم.{" "}
            <strong className="text-ink-900">وما لها مدة تنمسح بعدها تلقائياً</strong>{" "}
            — تبقى لين تنحذف. الخدمة تحللها تلقائياً (شنو المواضيع وشلون كان
            الانطباع)، وإحنا نقدر نقراها من حسابنا، ونستخدمها عشان نعرف وين تغلط
            شوق ونصلّحها — مو لإعلانات، وما نبيعها لأحد.
          </p>
          <p>
            فلا تقول بالمكالمة ولا تكتب شي ما تبيه ينحفظ — رقمك، عنوان بيتك، أو
            أي معلومة خاصة. وقبل ما تبدأ المكالمة تطلع لك شروط الخدمة توافق
            عليها بنفسك، وفوق خانة الكتابة عند سالم سطر يقول نفس الشي.
          </p>
          {/* report_gap (docs/agent-live/tools/report_gap.json) posts from
              ElevenLabs' servers to the owner's n8n webhook, which writes a
              row to a data table. It was not disclosed here until now. The
              masking of digits and addresses lives in wain-api.php's
              gap_report, which that path does not use, so nothing below says
              masked; retention in n8n is not stated anywhere in the repository. */}
          <p>
            وإذا شوق ما قدرت تجاوبك — مثلاً عن مكان ما عندنا — تسجّل سؤالك
            عند المالك عشان يزيد المكان. يروح السؤال وكل اللي قلته فيه لخدمة{" "}
            <strong className="text-ink-900">n8n</strong> اللي نستخدمها،
            ويتحفظ هناك في جدول. ولو قلت اسمك أو رقمك بالسؤال، ينسجل معه.
            ما نرسله لأي طرف ثاني.
          </p>
          <p>
            إذا ما كانت خدمة المحادثة مفعّلة، الزر يستخدم{" "}
            <strong className="text-ink-900">التعرف على الصوت في متصفحك</strong>:
            سؤالك الصوتي يتحوّل لنص، والبحث نفسه يصير داخل جهازك. في أغلب
            المتصفحات تحويل الصوت لنص يمرّ على خدمة الشركة المطوّرة للمتصفح
            (قوقل في كروم، آبل في سفاري) حسب سياساتهم — وما نرسل إحنا شي عنك
            لأي مكان.
          </p>
          {/* The fallback when the account is out of credits (lib/agent-health.ts).
              It runs on this build, the live one, and keeps two things on the
              device that this branch never mentioned — while the box's own
              notice pointed here (review of 7 October). */}
          <p>
            وإذا كانت خدمة الصوت مو متاحة — مثلاً خلص رصيدنا عندهم — سالم
            يجاوبك من دليل وين داخل الصفحة نفسها، ومكالمة شوق تشتغل بالتعرف على
            الصوت في متصفحك مثل اللي فوق، وما ينرسل شي من كلامك لخدمة الصوت.
            وقتها المحادثة المكتوبة تنحفظ في{" "}
            <strong className="text-ink-900">هالتبويب بس</strong> (Session
            Storage) عشان لو فتحت مكان ورجعت تلقاها، وتنمسح لما تسكّر التبويب.
            ومتصفحك يحفظ الوقت اللي رفضت فيه الخدمة (Local Storage){" "}
            <strong className="text-ink-900">ربع ساعة بس</strong>، عشان ما
            يجرّبها كل مرة على الفاضي — وقت وبس، ما فيه شي عنك.
          </p>
          {/* The job a visitor carries between the two (lib/agent-job.ts):
              kept in the tab, and told to the next agent the visitor opens —
              which makes it part of that conversation, kept as above. */}
          <p>
            ولمّا تنتقل من وحد للثاني — من مكالمة شوق أو جوابها لمحادثة سالم،
            أو العكس — سؤالك والأماكن اللي طلعت لك واللي اخترته ينحفظون في{" "}
            <strong className="text-ink-900">هالتبويب بس</strong> (Session
            Storage) <strong className="text-ink-900">نص ساعة</strong>، عشان
            اللي بعده ما يسألك من جديد. وإذا فتحت مكالمة أو محادثة مع الخدمة،
            ينقال لها هالشي في بدايتها، فيصير جزء من المحادثة المحفوظة.
            وإذا كتبت شي في خانة البحث، ينحفظ بنفس الطريقة ونفس المدة، وما
            ينرسل لمزوّد الصوت. وآخر ٦ بحوث تبقى بمتصفحك لين تمسحها (شوف
            «البحث» فوق).
          </p>
          <p>
            لمّا تفتحها في وضع المحادثة، يتصل متصفحك بمزوّد خدمة الصوت عشان
            يشتغل الصوت، ووقتها تنطبق سياسة الخصوصية الخاصة فيهم — وممكن يحفظ
            بيانات في متصفحك تخصّ المحادثة. المايك ما يشتغل إلا بعد ما تعطي الإذن.
          </p>
          <p>
            ووقت المحادثة تتحمّل صورة زخرفية صغيرة للكرة من مخزن مزوّد الصوت
            العام على قوقل (storage.googleapis.com)، فعنوانك يوصل لقوقل وقتها.
            وعلى بعض الأجهزة — آيفون على سماعات بلوتوث، أو سفاري أقدم من ١٨٫٦،
            أو فايرفوكس — يتحمّل وقتها بعد ملف واحد يحوّل الصوت من
            cdn.jsdelivr.net، فعنوانك يوصلهم بعد.
          </p>
          <p>إذا ما كلّمت شوق ولا فتحت محادثة سالم، ما يتصل متصفحك بمزوّد خدمة الصوت أبداً.</p>
            </>
          ) : (
            <>
          <p>
            <strong className="text-ink-900">المكالمة ما تنسجّل ولا تنحفظ.</strong>{" "}
            سؤالك الصوتي يتحوّل لنص عن طريق{" "}
            <strong className="text-ink-900">التعرف على الصوت في تلفونك أو متصفحك</strong>،
            والبحث نفسه يصير داخل جهازك بدليل وين، والجواب ينقرا{" "}
            {TTS_BRIDGE_ON
              ? "بصوت شوق أو سالم"
              : CLIPS_SHIPPED
                ? "من تسجيلات شوق في موقعنا، أو بصوت جهازك"
                : "بصوت جهازك"}{" "}
            (شوف «صوت وين»
            تحت) — وكلامك أنت ما ينرسل للنطق. تحويل
            الصوت لنص يمرّ على خدمة الشركة المطوّرة للمتصفح أو التلفون (قوقل في
            كروم وأندرويد، آبل في سفاري والآيفون) حسب سياساتهم — وما نرسل إحنا
            شي عنك لأي مكان.
          </p>
          <p>
            ومحادثة سالم المكتوبة نفس الشي: اللي تكتبه يبقى في جهازك، وندوّر عليه
            بدليل وين داخل الصفحة نفسها — ما ينرسل لأي خادم. المحادثة
            تنحفظ في{" "}
            <strong className="text-ink-900">هالتبويب بس</strong> (Session
            Storage) عشان لو فتحت مكان ورجعت تلقاها مثل ما خليتها، وتنمسح لما
            تسكّر التبويب. ولمّا تنتقل من شوق لسالم أو العكس، سؤالك والأماكن
            اللي طلعت لك واللي اخترته ينحفظون في نفس التبويب نص ساعة، عشان
            اللي بعده ما يسألك من جديد.
          </p>
            </>
          )}
        </div>
      </section>

      {/* صوت وين */}
      <section className="mt-6 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="font-display text-xl font-semibold text-ink-900">
          صوت وين — «اقرا لي الجواب»
        </h2>
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
          <p>
            إذا شغّلت «اقرا لي الجواب»{TTS_BRIDGE_ON ? " واخترت صوت شوق أو سالم" : ""}، اختيارك ينحفظ{" "}
            <strong className="text-ink-900">داخل متصفحك بس</strong> (Local
            Storage) عشان يبقى محفوظ لك على نفس المتصفح — ما ينرسل لأي خادم ولا
            يُستخدم للتتبّع.
          </p>
          {/* Rewritten 3 October, when read-aloud went to the bridge a sentence
              at a time in every build. It used to say «most clips are files
              inside the site» — none have ever been generated — and to describe
              the bridge as for «sentences built at runtime», when what it now
              receives is the fixed sentences about places. The visitor's own
              question is the one thing it never receives (voice.ts skips the
              echo), and that is the sentence worth stating. */}
          {/* Two builds, two truths (lib/tts-bridge.ts). The bridge was closed
              on 15 October and the live builds had it off from 7 October, while
              this page went on saying every sentence went to our server and the
              voice provider. */}
          {TTS_BRIDGE_ON ? (
            <>
          <p>
            الجواب اللي ينقرا جُمل ثابتة عن الأماكن — اسم المكان ووينه، وأحلى
            وقت له، وتنبيه الحر — وكل جملة منها تنرسل{" "}
            <strong className="text-ink-900">بنصّها بس</strong>، بدون اسمك ولا
            أي شي يعرّفك، لخادم وين وبعدها لمزوّد خدمة الصوت عشان ترجع صوتاً.
            الصوت ينحفظ عندنا، فنفس الجملة ما تنرسل مرة ثانية لأي أحد.{" "}
            <strong className="text-ink-900">سؤالك أنت ما ينرسل للنطق أبداً.</strong>
          </p>
          <p>
            و«اقرا لي الردود» في محادثة سالم نفس الشي: ردوده هي هالجُمل نفسها،
            بصوته — اللي تكتبه أنت ما ينرسل للنطق.
          </p>
          <p>
            وإذا النطق مو مشغّل على الخادم أو تعطّل، ينقرا الجواب بصوت جهازك
            العربي الداخلي وما يطلع شي.
          </p>
            </>
          ) : CLIPS_SHIPPED ? (
          <p>
            جواب شوق ينقرا{" "}
            <strong className="text-ink-900">من تسجيلات جاهزة بصوتها</strong>{" "}
            موجودة في موقعنا نفسه — ملفات صوت مثل الصور، فما ينرسل سؤالك ولا
            جوابك لأحد عشان تسمعه. والجملة اللي ما عندنا لها تسجيل، وردود سالم في
            «اقرا لي الردود»، تنقرا بصوت جهازك العربي الداخلي وما يطلع منها شي.
          </p>
          ) : (
          <p>
            الجواب، وردود سالم في «اقرا لي الردود»، ينقرون{" "}
            <strong className="text-ink-900">بصوت جهازك العربي الداخلي</strong>{" "}
            — داخل جهازك، وما ينرسل منهم شي لأي خادم ولا لمزوّد خدمة صوت.
          </p>
          )}
        </div>
      </section>

      {/* Hosting */}
      <section className="mt-6 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs">
        <h2 className="font-display text-xl font-semibold text-ink-900">الاستضافة</h2>
        {/* Was «ما فيه قاعدة بيانات» — no database — which stopped being true
            the day ordering shipped. The pages are still static files, but a
            placed order is a row in a database — on wainkw.com itself since
            4 October (`/api/wain.php`, docs/backend.md); it said «Supabase»
            before, which described a back end that was never configured — and
            a privacy page that denies the database is worse than one that
            never mentioned it. */}
        <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-600">
          {/* Was «ما فيه سيرفر يشغّل كود» — no server running code — which was
              true of the pages and never of the account: /api/ holds wain's own
              PHP, and has since the voice bridge was installed. The pages
              themselves really are static files, which is the part worth
              keeping; the sentence just claimed more than that. */}
          <p>
            صفحات «وين» ملفات جاهزة: ما فيه حسابات ولا تسجيل دخول للزوار، وتقدر
            تتصفّح الموقع كله وتدوّر وتقرا عن الأماكن بدون ما نطلب منك ولا معلومة.
          </p>
          <p>
            اللي عندنا هو اللي ترسله أنت: إذا طلبت طلب أو خذيت دور في الطابور أو
            سجّلت محلك، اللي تكتبه — اسمك ورقمك وطلبك — ينحفظ في قاعدة بيانات{" "}
            <strong className="text-ink-900">على خادمنا نفسه</strong> (على
            wainkw.com، مو عند طرف ثاني) عشان المحل يشوف طلبك ويجهّزه. وما يصير
            هذا إلا بضغطة منك، ونسختك من الطلب تبقى محفوظة داخل متصفحك. وسجلّ الطلبات عندنا يكتب نوع الطلب
            ونتيجته بس — لا اسم ولا رقم ولا ملاحظة.
          </p>
          {/* 7 October: a placed order is also emailed to the shop, from
              orders@wainkw.com, when the shop gave us an address. The shop
              already saw the same fields on its board; the email is the same
              information reaching it by a second road, and saying so is the
              point of this page. */}
          <p>
            وإذا المحل عطانا إيميل للطلبات، يوصله طلبك بإيميل من «وين» —
            اسمك ورقمك والأصناف ووقت الاستلام وملاحظتك إذا كتبت وحدة — نفس
            اللي يشوفه على لوحة الطلبات، عشان ما يفوته.
          </p>
          {/* Sent with the form and not before (AddBusinessClient), kept outside
              the docroot until the owner approves the shop (wain.php). */}
          <p>
            وصور محلك اللي ترفعها مع نموذج التسجيل تنحفظ على نفس الخادم، وما
            تطلع بالموقع إلا إذا راجعناها ووافقنا على المحل.
          </p>
          {/* 7 October: /pick counts a shortlist's votes on the same server. */}
          <p>
            وإذا صوّتت على قائمة «خلّهم يختارون»، ينحفظ صوتك على نفس الخادم عشان
            ربعك يشوفون العدّ: أي مكان اخترت، مع رقم عشوائي يحفظه متصفحك عشان
            لو غيّرت رأيك ينتقل صوتك بدل ما يزيد. لا اسم ولا رقم، والأصوات
            تنمسح بعد ٣٠ يوم.
          </p>
          <p>
            وخادم الموقع — مثل أي خادم على النت — يسجّل الصفحات اللي تنطلب
            منه: عنوانها ووقتها ونوع المتصفح، وممكن معها عنوان الـ IP. هذا
            للتشغيل والحماية بس.
          </p>
          {/* The sentence above said the host's log was «خارج عن تحكّمنا», true of
              the shared host until October. The site runs on the owner's own
              server now, so it is ours to describe. This one is the endpoints'.
              What it lists is what the two endpoints actually write — asserted
              line by line in test:tts and test:media, not merely promised. */}
          <p>
            أما خدمة الطلبات والتصويت والتسجيل، فتكتب بسجلّها سطر تقني لكل طلب يوصلها — الوقت، وش
            صار (نجح، انرفض، طلع من الذاكرة)، حجم الرد، وكم أخذ. ما ينكتب فيه{" "}
            <strong className="text-ink-900">
              لا نص الجملة، ولا اسم أي ملف ترفعه، ولا عنوان الـ IP حقك
            </strong>{" "}
            — العنوان ينختصر لبصمة ما ترجع لأصلها، بس عشان نعرف إن الطلبات من
            زائر واحد. الهدف واحد: إن خلل بالخدمة ما يبقى صامت شهر. والملف له
            سقف ثابت ويدوّر على نفسه، فما يكبر بلا نهاية، وما ينوصل له من أي
            رابط.
          </p>
        </div>
      </section>

      <div className="mt-10 text-center">
        <Link
          href="/explore"
          className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-ink-900 px-6 font-display text-lg font-semibold text-white transition hover:bg-ink-700 active:scale-[0.98]"
        >
          <IconBack className="size-5" />
          شوف كل الأماكن
        </Link>
      </div>
    </div>
    </>
  );
}
