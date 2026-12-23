import { useLang } from '../i18n/LanguageContext'

// THE SETUP SCREENS, in their own chunk (ADMIN UX 1223). They are read once in the life of a shop, when the server is
// not installed yet, and their two languages of instructions were a sixth of the admin shell that every visit
// downloads. The shell keeps only the question "is this a setup problem?" (isSetup in AdminApp.jsx) and asks for this
// file when the answer is yes. A static file is served even while /api is missing, so it always arrives.
const tx = (copy, lang) => copy?.[lang] ?? copy?.en ?? ''
const BRAND = { ar: 'إدارة سبورتا', en: 'Sporta Backends' }
const COPY = {
  checkAgain: { ar: 'تحقق مرة أخرى', en: 'Check again' },
  goLive: { ar: 'يشرح ملف GO-LIVE.md كل هذه الخطوات بالترتيب.', en: 'GO-LIVE.md walks through all of this in order.' },
}

// The three ways the backends screen can be unreachable that are NOT a wrong
// password. Each names the one file or action that fixes it, because "check
// your configuration" is what you say when you do not know which part is
// wrong — and here the server has already told us.
//
// The store's config is NOT in the web root on the VPS (config-path.php): it is
// /docker/sporta/private/api-config.php, and the gateways read
// /docker/sporta/private/config/knet-config.php and pay-config.php.
export function setupReason(status, data) {
  const token = data?.error ?? ''
  // 404 = the api/ folder never arrived. Only a 404 means "not installed". A
  // request that never completed is a dropped connection and has its own message.
  if (status === 404) {
    return {
      title: { ar: 'واجهة البرمجة غير موجودة على الخادم', en: 'The backend is not on the server' },
      lead: {
        ar: 'لا يوجد ما يستجيب على المسار /api. لم يُنشر مجلد api/ مع الموقع.',
        en: 'Nothing is answering at /api. The API was not deployed with the site.',
      },
      steps: [
        {
          ar: 'انشر مجلد api/ على الخادم (scripts/vps-deploy.mjs مع --only api، راجع GO-LIVE.md، قسم "Deploying to the VPS").',
          en: 'Deploy the api/ folder to the VPS (scripts/vps-deploy.mjs with --only api; see GO-LIVE.md, "Deploying to the VPS").',
        },
        {
          ar: 'يقرأ المتجر إعداداته من الملف /docker/sporta/private/api-config.php على الخادم. هذا الملف خارج مجلد الموقع العام ولا يُرفع إلى المستودع أبدًا.',
          en: 'The store reads its config from /docker/sporta/private/api-config.php on the VPS. It is outside the web root and is never committed.',
        },
      ],
      note: {
        ar: 'طالما أن /api غير موجود، لا يعرض المتجر أي كتالوج، ويرفض كل عملية شراء، وليس لوحة الإدارة وحدها.',
        en: 'While /api is missing the shop shows no catalogue and refuses every checkout, not just the admin.',
      },
    }
  }
  if (token === 'not_configured') {
    return {
      title: { ar: 'الواجهة الخلفية غير مُهيّأة بعد', en: 'The backend is not configured yet' },
      lead: {
        ar: 'الموقع موجود على الخادم، لكن لم يُحدَّد له بعد أي قاعدة بيانات يستخدم.',
        en: 'The site is on the server, but nothing has told it which database to use.',
      },
      steps: [
        {
          ar: 'أنشئ قاعدة بيانات MySQL ومستخدمًا لها، وامنح هذا المستخدم كل الصلاحيات (ALL PRIVILEGES) عليها.',
          en: 'Create a MySQL database and a database user, and give that user ALL PRIVILEGES on it.',
        },
        {
          ar: 'اضبط db_host و db_name و db_user و db_pass في الملف /docker/sporta/private/api-config.php، ثم اجعل الملف قابلًا للقراءة من الخادم فقط (chmod 600).',
          en: 'Set db_host, db_name, db_user and db_pass in /docker/sporta/private/api-config.php, then make that file readable by the server only (chmod 600).',
        },
      ],
      note: {
        ar: 'ملفا الإعدادات knet-config.php و pay-config.php في المجلد /docker/sporta/private/config/ يحتاجان القيم الأربع نفسها، بالأسماء mysql_host و mysql_name و mysql_user و mysql_pass. حتى يكتمل ذلك، ترفض كل عملية دفع بالبطاقة.',
        en: 'The gateway configs in /docker/sporta/private/config/ (knet-config.php and pay-config.php) need the SAME four values, spelled mysql_host / mysql_name / mysql_user / mysql_pass. Until they have them, every card payment is refused.',
      },
    }
  }
  if (token === 'no_table') {
    return {
      title: { ar: 'قاعدة البيانات فارغة', en: 'The database is empty' },
      lead: {
        ar: 'إعدادات المتجر تعمل والخادم متصل، لكن الجداول غير موجودة بعد.',
        en: 'The store config is working and the server connected — the tables just are not there yet.',
      },
      steps: [
        {
          ar: 'شغّل ملف api/install.mysql.sql مرة واحدة على قاعدة البيانات المذكورة في الإعدادات. هذا هو التثبيت الكامل في ملف واحد: كل الجداول والأعمدة والفهارس والبيانات الأولية، بالترتيب الصحيح.',
          en: 'Run api/install.mysql.sql once against the database named in the config. It is the one complete install: every table, column, index and seed, in dependency order.',
        },
      ],
      note: {
        ar: 'الملف آمن لإعادة التشغيل: ينشئ ما هو ناقص، ولا يحذف الطلبات الموجودة ولا يكتب فوقها. لا تشغّل أجزاءه واحدًا تلو الآخر.',
        en: 'The file is safe to re-run: it creates what is missing and does not delete or overwrite existing orders. Do not run its parts one by one.',
      },
    }
  }
  if (token === 'db_unreachable') {
    const cause = data?.cause
    return {
      title: { ar: 'قاعدة البيانات ترفض الاتصال', en: 'The database is refusing the connection' },
      lead: {
        ar: `إعدادات المتجر على الخادم، لكن MySQL لا يقبل ما فيها — ${cause ?? 'إحدى القيم الأربع'} غير صحيحة.`,
        en: `The store config is on the server, but MySQL will not accept what is in it — ${cause ?? 'one of the four values'} is wrong.`,
      },
      steps: [
        {
          ar: 'تحقق من اسم قاعدة البيانات واسم المستخدم كما هما على خادم قاعدة البيانات، حرفًا بحرف.',
          en: 'Check the database name and the user name exactly as the database server has them, character for character.',
        },
        {
          ar: 'اضبط كلمة مرور جديدة لهذا المستخدم، وضعها نفسها في الملف /docker/sporta/private/api-config.php باسم db_pass.',
          en: 'Set a fresh password on that user, and put the same one in /docker/sporta/private/api-config.php as db_pass.',
        },
        {
          ar: 'تأكد أن المستخدم يملك ALL PRIVILEGES على قاعدة البيانات تلك.',
          en: 'Make sure the user has ALL PRIVILEGES on that database.',
        },
        {
          ar: 'قيمة db_host هي المضيف الذي يتصل به الواجهة البرمجية: localhost عندما تعمل قاعدة البيانات على الخادم نفسه.',
          en: 'db_host is the host the API connects to: localhost when the database runs on the same server.',
        },
      ],
      note: {
        ar: 'ملفا الإعدادات في المجلد /docker/sporta/private/config/ يحملان القيم الأربع نفسها بالأسماء mysql_host و mysql_name و mysql_user و mysql_pass. إذا كانت هذه خاطئة فغالبًا تلك خاطئة أيضًا، وحتى تُصحَّح ترفض كل عملية دفع بالبطاقة.',
        en: 'The gateway configs in /docker/sporta/private/config/ carry the same four values under mysql_host / mysql_name / mysql_user / mysql_pass. If this one is wrong they usually are too, and until they are fixed every card payment is refused.',
      },
    }
  }
  if (token === 'no_admin_account') {
    return {
      title: { ar: 'لم يُنشأ تسجيل دخول بعد', en: 'No sign-in has been created yet' },
      lead: {
        ar: 'قاعدة البيانات جاهزة، لكن لا يوجد حساب لتسجيل الدخول به، لذلك لا توجد كلمة مرور يمكن أن تكون صحيحة.',
        en: 'The database is set up. There is simply nobody to sign in as — so no password can be correct.',
      },
      steps: [
        {
          ar: 'افتح الرابط https://www.sporta.com.kw/api/setup-admin.php',
          en: 'Open https://www.sporta.com.kw/api/setup-admin.php',
        },
        {
          ar: 'يطلب الصفحة المفتاح cron_key من إعدادات المتجر، ثم بريدك الإلكتروني وكلمة مرور من 12 حرفًا على الأقل.',
          en: 'It asks for the cron_key from the store config, then your email and a password of at least 12 characters.',
        },
        {
          ar: 'احذف api/setup-admin.php من الخادم بعد ذلك.',
          en: 'Delete api/setup-admin.php from the server afterwards.',
        },
      ],
      note: {
        ar: 'يعمل فقط طالما لا يوجد أي حساب، لذلك ينشئ الحساب الأول، ولا يمكنه إنشاء ثانٍ أبدًا.',
        en: 'It only works while no account exists, so it can create the first one and never a second.',
      },
    }
  }
  return null
}

// Deliberately plain: this screen is read on a phone, in hPanel, by someone who
// is mid-task and stuck.
function SetupNeeded({ title, lead, steps, note }) {
  const { lang } = useLang()
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-12">
      <div className="w-full max-w-xl rounded-2xl border border-slate-300 bg-white p-8">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white">S</div>
          <span className="font-bold text-slate-800">{tx(BRAND, lang)}</span>
        </div>
        <h1 className="text-lg font-bold text-slate-900">{tx(title, lang)}</h1>
        <p className="mt-1.5 text-sm text-slate-600">{tx(lead, lang)}</p>
        <ol className="mt-5 space-y-3">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-sm text-slate-700">
              <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700">
                {i + 1}
              </span>
              <span>{tx(s, lang)}</span>
            </li>
          ))}
        </ol>
        {note && (
          <p className="mt-5 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{tx(note, lang)}</p>
        )}
        <button
          onClick={() => window.location.reload()}
          className="mt-6 w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
        >
          {tx(COPY.checkAgain, lang)}
        </button>
        <p className="mt-3 text-center text-sm text-slate-500">
          {tx(COPY.goLive, lang)}
        </p>
      </div>
    </div>
  )
}

export default function Setup({ status, data }) {
  const reason = setupReason(status, data)
  return reason ? <SetupNeeded {...reason} /> : null
}
