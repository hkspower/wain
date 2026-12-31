<?php
// سبورتا AI — brands, materials, and what people need (2026-12-22, owner: "make sporta ai about brands and metarials and
// cosumers req").
//
// Three kinds of question got four cards, or nothing:
//
//   A BRAND OR A LINE. "tell me about AHED" showed four jackets. It now says how many pieces the shop has of it, which kinds,
//   at what prices, what its lines are and what they are made of.
//
//   A MATERIAL. "cotton or polyester?", "is it cotton?", «شنو السباندكس»: a plain general fact about the material, and beside it
//   what OUR pieces are made of.
//
//   A NEED. "something for hot weather", «شي للبرد», "what goes with black leggings", «عندكم أطقم؟», "leggings with pockets":
//   pieces picked for what they are for, one of each kind, with the reason said.
//
// WHERE EACH WORD COMES FROM, because that is the line between help and invention:
//   * what a piece is made of, and what it has (a high waist, thumbhole cuffs), is said only when its product page says it: the
//     owner's Material field, or the line facts the AHED pages show (ahed-facts.php, generated with src/lib/ahed.js from the
//     same file). A piece with nothing written is said to have nothing written;
//   * how many, which colours, which sizes, what price: the shop's rows, as they are now;
//   * what cotton or elastane is like in general is common knowledge, and it is said about the material, never about a piece;
//   * where a brand is from, how a fabric behaves when worn, and anything medical are not said at all.
declare(strict_types=1);

const ASSISTANT_KNOW_CARDS = 4;

/** What to call each kind of garment: [English one, English many, Arabic one, Arabic many]. In the order a name is read. */
const ASSISTANT_KNOW_KINDS = [
    'sweat'   => ['sweatshirt', 'sweatshirts', 'سويت شيرت', 'سويت شيرت'],
    'jacket'  => ['jacket', 'jackets', 'جاكيت', 'جاكيتات'],
    'legging' => ['leggings', 'leggings', 'ليقنز', 'ليقنز'],
    'short'   => ['shorts', 'shorts', 'شورت', 'شورتات'],
    'pant'    => ['pants', 'pants', 'بنطال', 'بناطيل'],
    'bra'     => ['sports bra', 'sports bras', 'برا رياضية', 'برا رياضية'],
    'tank'    => ['tank', 'tanks', 'تانك', 'تانكات'],
    'tshirt'  => ['T-shirt', 'T-shirts', 'تيشيرت', 'تيشيرتات'],
    'top'     => ['top', 'tops', 'توب', 'توبات'],
    'cap'     => ['cap', 'caps', 'كاب', 'كابات'],
    'bag'     => ['bag', 'bags', 'شنطة', 'شنط'],
    'strap'   => ['phone strap', 'phone straps', 'حزام هاتف', 'أحزمة هاتف'],
];

/** Other ways a brand's name is typed. A slug the shop has no piece of is never matched. */
const ASSISTANT_KNOW_BRAND_WORDS = [
    'ahed'         => ['ahed', 'a h e d', 'أهيد', 'اهيد', '^اهد$', '^عهد$'],
    'vanquish'     => ['vanquish', 'vanqish', 'vanquich', 'vankish', 'vanquesh', 'فانكويش', 'فانكوش', 'فانكيش', 'فانكويتش'],
    'eyesportwear' => ['eyesportwear', 'eyesport', 'eye sport', 'eye sports', 'eyesports', 'اي سبورت', 'ايسبورت'],
    'nba'          => ['nba', 'n b a', 'ان بي اي', 'ان بي ايه'],
    'gymshark'     => ['gymshark', 'gym shark', 'جيمشارك', 'جيم شارك'],
];

/**
 * The materials people ask about: [words, what it is like, does it shrink, does it smell, is it hot], each sentence as
 * [English, Arabic] and about the material in general.
 */
const ASSISTANT_KNOW_MATERIALS = [
    'cotton' => [['cotton', 'cutton', 'قطن*'],
        ['Cotton is soft and lets the skin breathe, but it soaks up sweat and dries slowly, so it suits an easy day more than a hard session.',
         'القطن ناعم ويخلي الجلد يتنفس، بس يمتص العرق وينشف ببطء، فيناسب اليوم الهادي أكثر من التمرين القوي.'],
        ['Cotton can shrink in hot water or a dryer: wash it cold and let it dry in the air.', 'القطن ممكن ينكمش بالماء الحار أو المجفف: اغسله بماء بارد وخلّه ينشف بالهواء.'],
        ['Cotton holds less smell than polyester, but it stays wet for longer.', 'القطن يمسك الريحة أقل من البوليستر، بس يبقى مبلول وقت أطول.'],
        ['Cotton feels cool until it is wet with sweat; then it clings and dries slowly.', 'القطن بارد على الجلد لين يتبلل بالعرق، وبعدها يلصق وينشف ببطء.']],
    'polyester' => [['polyester', 'poliester', 'polyster', 'بوليستر', 'بولستر', 'بوليستير'],
        ['Polyester is light, keeps its shape and dries fast, which is why so much training wear is made of it.',
         'البوليستر خفيف ويحافظ على شكله وينشف بسرعة، ولهذا كثير من ملابس التمرين منه.'],
        ['Polyester hardly shrinks, but heat harms its stretch: wash it cold and skip the dryer.', 'البوليستر نادر ينكمش، بس الحرارة تضر مرونته: اغسله بماء بارد وبدون مجفف.'],
        ['Polyester can hold the smell of sweat more than cotton does: wash it soon after training, inside out.', 'البوليستر ممكن يمسك ريحة العرق أكثر من القطن: اغسله بسرعة بعد التمرين وهو مقلوب.'],
        ['A light polyester that dries fast is fine in the heat; a thick one feels warm.', 'البوليستر الخفيف اللي ينشف بسرعة زين في الحر، والسميك منه يدفّي.']],
    'nylon' => [['nylon', 'نايلون', 'نايلو'],
        ['Nylon is smooth and hard-wearing and dries fast; with some elastane it stretches well, so it is common in leggings.',
         'النايلون ناعم الملمس ومتين وينشف بسرعة، ومع الإيلاستان يتمدد زين، فتلقاه كثير في الليقنز.'],
        ['Nylon hardly shrinks, but heat harms its stretch: wash it cold and skip the dryer.', 'النايلون نادر ينكمش، بس الحرارة تضر مرونته: اغسله بماء بارد وبدون مجفف.'],
        ['Nylon can hold the smell of sweat if it is left damp: wash it soon after training, inside out.', 'النايلون ممكن يمسك ريحة العرق إذا انترك رطب: اغسله بسرعة بعد التمرين وهو مقلوب.'],
        ['Nylon is light and dries fast; a close-fitting piece feels warmer than a loose cotton shirt.', 'النايلون خفيف وينشف بسرعة، والقطعة الضيقة منه تدفّي أكثر من تيشيرت قطن واسع.']],
    'elastane' => [['elastane', 'elastin', 'elastan', 'spandex', 'lycra', 'ايلاستين', 'ايلاستان', 'الاستين', 'الاستان', 'سباندكس', 'سبانديكس', 'ليكرا', 'لايكرا'],
        ['Elastane, also called spandex or Lycra, is what gives a fabric its stretch: a small share lets the piece move with you and go back to its shape.',
         'الإيلاستان، ويسمونه سباندكس أو ليكرا، هو اللي يعطي القماش مرونته: نسبة بسيطة منه تخلي القطعة تتحرك معك وترجع لشكلها.'],
        ['Elastane loses its stretch with heat: wash the piece cold and skip the dryer and the iron.', 'الإيلاستان يفقد مرونته بالحرارة: اغسل القطعة بماء بارد وبدون مجفف وبدون كوي.'], null, null],
    'viscose' => [['viscose', 'rayon', 'فسكوز', 'فيسكوز', 'رايون'],
        ['Viscose, also called rayon, is soft and light and absorbs moisture; it creases easily and wants a gentle wash.',
         'الفسكوز، ويسمونه رايون، ناعم وخفيف ويمتص الرطوبة، بس يتجعد بسرعة ويحتاج غسيل لطيف.'],
        ['Viscose can shrink in hot water: wash it cold and gently.', 'الفسكوز ممكن ينكمش بالماء الحار: اغسله بماء بارد وبلطف.'], null, null],
    'modal' => [['modal', 'مودال'],
        ['Modal is a soft, smooth fibre that absorbs moisture and stays soft after washing; it is more common in everyday wear than in training wear.',
         'المودال ليّن وناعم ويمتص الرطوبة ويبقى ناعم بعد الغسيل، وتلقاه في الملابس اليومية أكثر من ملابس التمرين.'], null, null, null],
    'wool' => [['wool', '^صوف', '^الصوف'],
        ['Wool keeps you warm and lets moisture out; it needs a cool, gentle wash.', 'الصوف يدفّي ويخلي الرطوبة تطلع، ويحتاج غسيل بارد ولطيف.'],
        ['Wool shrinks in hot water: wash it cool and gently.', 'الصوف ينكمش بالماء الحار: اغسله بماء بارد وبلطف.'], null, null],
    'linen' => [['linen', '^كتان', '^الكتان'],
        ['Linen is airy and cool in the heat, and it creases easily.', 'الكتان يتنفس وبارد في الحر، بس يتجعد بسرعة.'], null, null, null],
    'bamboo' => [['bamboo', 'خيزران', 'بامبو'],
        ['Fabric sold as bamboo is usually a soft viscose made from it: light, smooth and absorbent.', 'القماش اللي يسمونه خيزران غالبًا فسكوز ناعم مصنوع منه: خفيف وناعم ويمتص الرطوبة.'], null, null, null],
    'fleece' => [['fleece', 'فليس'],
        ['Fleece is brushed on the inside, so it holds warmth: good for a cold evening, too warm for summer training.',
         'الفليس له وبر من الداخل يحفظ الدفا: زين لليالي الباردة، وحار على تمرين الصيف.'], null, null, null],
    'mesh' => [['mesh', '^شبك$', '^الشبك$', 'قماش شبك'],
        ['Mesh is an open knit that lets air through, so it suits the heat and hard sessions.', 'قماش الشبك فيه فتحات صغيرة يمر منها الهواء، فيناسب الحر والتمرين القوي.'], null, null, null],
    'dryfit' => [['dry fit', 'dri fit', 'dri-fit', 'dryfit', 'dry-fit', 'دراي فت', 'دراي فيت'],
        ['Dry-fit is not a fibre of its own: it is usually a light polyester made to move sweat off the skin and dry fast.',
         'الدراي فت مو خامة بحد ذاتها: غالبًا بوليستر خفيف يسحب العرق عن الجلد وينشف بسرعة.'], null, null, null],
];

/**
 * What a piece can have: [the words that ask for it, how its page says it (null: no page says it), its name [English, Arabic]].
 * `weak` ones ("soft", "light") are also how people describe what they are looking for, so a need in the same message wins.
 */
const ASSISTANT_KNOW_FEATURES = [
    'waist'    => [['high waist*', 'high-waist*', 'high rise', 'high-rise', 'highwaist*', 'خصر عالي', 'خصر عال', 'خصرها عالي', 'خصره عالي', 'هاي وست', 'هاي ويست'], '/high waist/i', ['a high waist', 'خصر عالي'], false],
    'pads'     => [['padded', 'padding', 'pads', 'removable pad*', 'chest pad*', 'حشوات', 'حشوه', '^حشو$', 'بحشوه', 'بحشوات'], '/pads/i', ['removable chest pads', 'حشوات صدر قابلة للإزالة'], false],
    'thumb'    => [['thumbhole*', 'thumb hole*', 'thumb-hole*', 'فتحه ابهام', 'فتحه الابهام', 'فتحه للابهام', 'فتحه اصبع', 'فتحه للاصبع'], '/thumbhole/i', ['thumbhole cuffs', 'أكمام بفتحة إبهام'], false],
    'zip'      => [['zip', 'zipper*', 'zipped', 'zip-up', 'سحاب', 'سوسته'], '/zip/i', ['a full-length zip', 'سحّاب كامل'], false],
    'wick'     => [['sweat wicking', 'sweat-wicking', 'moisture wicking', 'moisture-wicking', 'wicks sweat', 'wick sweat', 'wicking', 'quick dry', 'quick-dry', 'fast drying', 'dries fast', 'dry fast', 'dries quickly', 'يطرد العرق', 'تطرد العرق', 'طارد للعرق', 'ينشف بسرعه', 'تنشف بسرعه', 'سريع الجفاف'], '/sweat-wicking/i', ['sweat-wicking fabric', 'قماش يطرد العرق'], false],
    'breath'   => [['breathable', 'breathability', 'breathe', 'breathes', 'airy', 'يتنفس', 'تتنفس', 'تهويه', 'يدخل الهوا', 'يمرر الهوا'], '/breathable/i', ['breathable fabric', 'قماش يسمح بمرور الهواء'], false],
    'lift'     => [['lifting', 'push up legging*', 'push-up legging*', 'bum lift*', 'booty', 'يرفع الارداف', 'رافعه', '^رافع$', 'بوش اب'], '/lifting/i', ['lifting contour seams', 'خياطة رافعة تُبرز القوام'], false],
    'scrunch'  => [['scrunch', 'scrunched', 'ruched', 'ruching', 'كرمشه', 'مكرمش*'], '/ruched/i', ['a ruched back', 'كرمشة خفيفة من الخلف'], false],
    'shape'    => [['sculpting', 'shaping', 'tummy control', 'contour*', 'يحدد القوام', 'يبرز القوام', 'تبرز القوام', '^مشد$', 'يشد البطن'], '/sculpting|contour/i', ['a sculpting cut', 'قَصّة تُبرز القوام'], false],
    'seam'     => [['front seam', 'front-seam', 'camel toe', 'cameltoe', 'خياطه اماميه', 'خياطه من قدام'], '/front-seam/i', ['a discreet front seam', 'قَصّة أمامية محتشمة'], false],
    'collar'   => [['collar', 'neckline', 'high neck', 'ياقه', 'رقبه عاليه', 'رقبه طويله'], '/collar|neckline/i', ['a high neck', 'رقبة عالية'], true],
    'stretch'  => [['stretch', 'stretchy', 'stretches', 'flexible', '^مرن$', '^مرنه$', 'مرونه', 'مطاط', 'يتمدد', 'تتمدد', '^يمط'], '/stretch/i', ['high stretch', 'مرونة عالية'], true],
    'soft'     => [['soft', 'softest', 'buttery', 'silky', 'ناعم', 'ناعمه', 'نعومه', '^انعم'], '/soft/i', ['a soft feel', 'ملمس ناعم'], true],
    'light'    => [['lightweight', 'light weight', 'light-weight', 'not heavy', 'خفيف', 'خفيفه'], '/lightweight/i', ['a light, soft fabric', 'قماش خفيف وناعم'], true],
    // Asked for often, and on no page.
    'pockets'  => [['pocket*', '^جيب$', '^جيوب', '^بجيب', '^بجيوب', '^الجيوب', '^الجيب$', '^جيبه$', 'مخبا$', 'مخابي', 'مخباه'], null, ['pockets', 'جيوب'], false],
    'hood'     => [['a hood', 'hooded', 'with hood', 'have hood', 'has hood', 'غطا راس', 'غطا للراس', 'قبوع', 'قلنسوه'], null, ['a hood', 'غطاء رأس'], false],
    'water'    => [['waterproof', 'water proof', 'water-proof', 'water resistant', 'water-resistant', 'rainproof', 'rain proof', 'windproof', 'wind proof', 'ضد الماي', 'ضد الما', 'مقاوم للما', 'مقاوم للماي', 'ضد المطر', 'ضد الهوا'], null, ['waterproof fabric', 'قماش مقاوم للماء'], false],
    'seamless' => [['seamless', 'بدون خياطه', 'بدون خياطات', 'سيملس'], null, ['a seamless knit', 'قماش بدون خياطة'], false],
    'compress' => [['compression', 'ضاغط', 'ضاغطه'], null, ['compression fabric', 'قماش ضاغط'], false],
    'reflect'  => [['reflective', 'reflector*', 'عاكس', 'عاكسه'], null, ['reflective parts', 'أجزاء عاكسة'], false],
    'warm'     => [['warmest', 'warmer', 'how warm', 'warm enough', 'is it warm', 'are they warm', 'thicker', 'thickest', 'how thick', 'thick fabric', 'ادفي', 'ادفا', 'الادفي', 'الادفا', 'كم دافي', 'ثخين', 'ثخينه', 'سماكه', 'سماكته', 'سماكتها'], null, ['how warm it is', 'مدى دفئها'], false],
    'pill'     => [['pill', 'pills', 'pilling', 'pilled', 'bobble*', 'bobbling', 'fuzz', 'fuzzy', 'lint', 'يوبر', 'توبر', 'يوبرون', 'توبير', 'التوبير', 'يطلع وبر', 'تطلع وبر', 'يطلع كور', 'يطلع كرات', 'ينسل', 'تنسل'], null, ['whether the fabric pills', 'توبير القماش'], false],
    'sheer'    => [['squat proof', 'squat-proof', 'squatproof', 'see through', 'see-through', 'seethrough', 'transparent', 'sheer', 'opaque', '^يشف', '^تشف', 'شفاف', 'شفافه'], null, ['how sheer the fabric is', 'شفافية القماش'], false],
];

/**
 * What people come for: [words, the kinds of piece that suit it in the order they are shown, the features worth pointing out,
 * what is said [English, Arabic]]. The sentence names no garment: what follows it is read off the pieces that are shown, so a
 * man is not told about leggings over a page of shorts.
 */
const ASSISTANT_KNOW_NEEDS = [
    'swim' => [['swim', 'swimming', 'swimwear', 'swimsuit*', 'the beach', 'for beach', 'the pool', 'for pool', 'سباحه', 'السباحه', 'اسبح', 'مايوه', 'للبحر', 'للمسبح', 'للبركه', 'للشاليه'],
        ['short', 'tshirt', 'tank', 'top'], [],
        ['We do not sell swimwear. For the way there and back, something light', 'ما عندنا ملابس سباحة. وللطلعة نفسها، شي خفيف']],
    'cycle' => [['cycling', 'for a bike', 'biking', 'bike ride*', 'bicycle', 'spinning class', 'سيكل', 'للدراجه', 'الدراجه', 'سبينينج', 'سبيننق'],
        ['legging', 'tshirt', 'top', 'jacket', 'short'], ['wick', 'stretch'],
        ['We do not have padded cycling shorts. For a ride, pieces that sit close and stretch move best', 'ما عندنا شورت دراجات مبطّن. وللسيكل، القطع اللاصقة المرنة أريح شي للحركة']],
    'sweat' => [['hide sweat', 'hides sweat', 'hide the sweat', 'sweat mark*', 'sweat stain*', 'sweat patch*', 'show sweat', 'shows sweat', 'show the sweat', 'sweat a lot', 'i sweat', 'sweating', 'يبين العرق', 'تبين العرق', 'يبين عرق', 'يطلع العرق', 'اتعرق', 'تعرق', 'اعرق', 'بقع العرق', 'العرق'],
        ['legging', 'top', 'jacket', 'tshirt', 'tank', 'short'], ['wick', 'breath'],
        ['Dark colours show sweat the least, and a sweat-wicking fabric dries before it marks', 'الألوان الغامقة أقل شي يبين فيها العرق، والقماش اللي يطرد العرق ينشف قبل ما يبين']],
    'abaya' => [['abaya*', 'عبايه', 'العبايه', 'عباه', 'عبايتي', 'العبي', 'عبايات'],
        ['legging', 'top', 'tshirt'], ['light', 'soft', 'stretch'],
        ['We do not sell abayas. Under one, light pieces that move with you', 'ما نبيع عبايات. وتحت العباية، قطع خفيفة تتحرك معك']],
    'modest' => [['modest', 'modesty', 'hijab*', 'long sleeve', 'long sleeves', 'long-sleeve*', 'not revealing', 'covers everything', 'cover up', 'محتشم', 'محتشمه', 'ساتر', 'ساتره', 'حجاب', 'محجبه', 'محجبات', 'كم طويل', 'اكمام طويله', 'بكم طويل'],
        ['jacket', 'sweat', 'legging', 'pant'], ['thumb', 'seam'],
        ['For more cover: long sleeves above and full legs below. How long or how loose a piece sits is best seen in its photos', 'للستر أكثر: كم طويل من فوق وساق كاملة من تحت. وطول القطعة ووسعها تشوفه في صورها']],
    'yoga' => [['yoga', 'pilates', 'stretching', 'barre', 'يوغا', 'يوقا', 'يوجا', 'بيلاتس', 'بيلاتيس', 'تمارين تمدد', 'اطاله'],
        ['legging', 'top', 'bra', 'jacket', 'tank', 'short'], ['soft', 'stretch'],
        ['For yoga and Pilates, stretch and softness matter most', 'لليوغا والبيلاتس، أهم شي المرونة والنعومة']],
    'run' => [['for running', 'to run', 'for a run', 'running', 'runner*', 'jog', 'jogging', 'marathon', 'treadmill', 'للجري', '^جري$', '^الجري$', 'للركض', '^ركض$', '^الركض$', '^اركض', 'هروله', 'ماراثون'],
        ['legging', 'short', 'top', 'tshirt', 'tank', 'jacket'], ['wick', 'breath', 'light'],
        ['For running, keep it light and let it move with you', 'للجري خلّها خفيفة وتتحرك معك']],
    'ball' => [['football', 'soccer', 'basketball', 'volleyball', 'tennis', 'padel', 'handball', 'squash', 'badminton', 'cricket', 'golf', 'كوره', 'الكوره', 'كره القدم', 'كره السله', 'كره طايره', 'بادل', 'البادل', 'تنس', 'التنس', 'كريكيت', 'باسكت'],
        ['short', 'tshirt', 'legging', 'top', 'tank', 'jacket'], ['wick', 'breath', 'stretch'],
        ['We do not sell kit or shoes for one sport, but these are easy to play in', 'ما عندنا أطقم أو أحذية لرياضة بعينها، بس هذي مريحة للعب']],
    'walk' => [['walking', 'for a walk', 'for walks', 'daily walk', 'hiking', 'for a hike', 'trekking', 'للمشي', 'المشي', '^امشي', 'هايكنج', 'هايكينج'],
        ['legging', 'tshirt', 'jacket', 'short', 'top', 'sweat'], ['light', 'breath', 'stretch'],
        ['For walking, easy pieces and a light layer for when it cools down', 'للمشي، قطع مريحة وطبقة خفيفة إذا برد الجو']],
    'start' => [['beginner', 'beginners', 'just started', 'just starting', 'starting the gym', 'new to the gym', 'new to gym', 'first time at the gym', 'first day at the gym', 'start training', 'start working out', 'مبتدي', 'مبتديه', 'مبتدئ', 'توني بادي', 'توني بديت', 'توني ابدا', 'اول مره اروح', 'ابدا تمرين', 'ابدا اتمرن', 'بديت تمرين'],
        ['legging', 'tshirt', 'short', 'top', 'tank', 'jacket'], ['stretch', 'wick'],
        ['To start you need very little: one piece below and one above that you can move in', 'عشان تبدأ ما تحتاج كثير: قطعة من تحت وقطعة من فوق تتحرك فيهم براحة']],
    'cold' => [['winter', 'cold weather', 'cold day*', 'cold night*', 'cold evening*', 'the cold', 'for cold', 'something warm', 'keep me warm', 'keeps me warm', 'warm clothes', 'warm piece', 'chilly', 'camping', 'شتا', 'شتاء', 'شتوي', 'شتويه', 'دفا', 'دفء', 'للبرد', 'البرد', '^بالبرد', '^برد$', 'يدفي', 'تدفي', 'دافي', 'دافيه', '^للبر$', '^بالبر$', 'مخيم', 'كشته', 'للكشته'],
        ['sweat', 'jacket', 'pant', 'legging'], [],
        ['For a cold evening, a layer over your top. The training jackets are light, not winter coats', 'لليالي الباردة، طبقة فوق التوب. وجاكيتات التمرين خفيفة، مو معاطف شتوية']],
    'heat' => [['hot weather', 'the heat', 'in heat', 'summer', 'hot day*', 'hot climate', 'keep me cool', 'keeps me cool', 'stay cool', 'something light', 'light clothes', 'للصيف', '^الصيف', '^بالصيف', 'صيفي', 'صيفيه', '^للحر$', '^الحر$', '^بالحر$', '^حر$', 'الجو حار', 'شي خفيف', 'لبس خفيف', 'ملابس خفيفه'],
        ['short', 'top', 'tshirt', 'tank', 'bra', 'legging'], ['breath', 'light', 'wick'],
        ['For the heat, go light: short sleeves or none, and a fabric that dries fast', 'للحر خلّها خفيفة: كم قصير أو بدون كم، وقماش ينشف بسرعة']],
    'travel' => [['travel', 'travelling', 'traveling', 'a flight', 'for flight', 'long flight', 'on the plane', 'airport', 'a trip', 'سفر', 'للسفر', 'السفر', 'مسافر', 'مسافره', 'الطياره', 'للرحله'],
        ['legging', 'sweat', 'jacket', 'pant', 'tshirt', 'top'], ['soft', 'stretch'],
        ['For travelling, soft pieces that are easy to sit in for hours', 'للسفر، قطع ناعمة مريحة للجلسة الطويلة']],
    'home' => [['for home', 'at home', 'for the house', 'around the house', 'lounge', 'loungewear', 'lounging', 'casual', 'everyday', 'every day wear', 'for every day', 'day to day', 'daily wear', 'comfortable', 'comfy', 'comfiest', 'relaxing', 'للبيت', 'بالبيت', 'حق البيت', 'كاجوال', 'كجوال', '^يومي$', '^يوميه$', 'كل يوم', 'مريح', 'مريحه', 'لبس عادي'],
        ['sweat', 'legging', 'jacket', 'pant', 'tshirt', 'short', 'top'], ['soft', 'light'],
        ['For home and every day, soft and easy pieces', 'للبيت ولكل يوم، قطع ناعمة ومريحة']],
    'gym' => [['gym', 'the gym', 'workout*', 'work out', 'working out', 'training', 'to train', 'exercise', 'fitness', 'weight lifting', 'weightlifting', 'lifting weights', 'lift weights', 'lifts weights', 'who lifts', 'he lifts', 'she lifts', 'i lift', 'bodybuild*', 'crossfit', 'cross fit', 'hiit', 'zumba', 'boxing', 'cardio', 'aerobics', 'جيم', 'الجيم', 'للجيم', 'بالجيم', '^نادي$', '^النادي$', '^للنادي$', '^بالنادي$', 'تمرين', 'التمرين', 'تمارين', '^حديد$', '^الحديد$', 'كروس فت', 'كروسفت', 'كروس فيت', 'زومبا', 'بوكسينج', 'ملاكمه', 'كارديو', 'لياقه', 'اتمرن', 'نتمرن', 'يتمرن', 'تتمرن', 'كمال اجسام', 'يلعب حديد', 'تلعب حديد', 'العب حديد'],
        ['legging', 'top', 'short', 'tshirt', 'tank', 'jacket', 'bra'], ['wick', 'stretch', 'breath'],
        ['For the gym you want pieces that move with you and dry fast', 'للجيم تبي قطع تتحرك معك وتنشف بسرعة']],
];

// ------------------------------------------------------------------ matching words
//
// THE LISTS OF THIS FILE ARE MATCHED BY WHOLE WORDS IN ARABIC TOO. The router's own rule looks for an Arabic word anywhere inside
// another, which suits its long lists and not these short ones: «جيم» (the gym) is inside «جيمشارك» (a brand), «جيب» (a pocket)
// inside «تجيبون» (do you bring), «سله» (basketball) inside «السلة» (the bag). Here a word may only carry what Arabic writes onto
// its front: و ف, and one of ال لل بال ل ب. A list writes any other ending out, or ends in * for all of them.
function assistant_know_has(string $t, array $words): bool
{
    static $memo = [];
    foreach ($words as $raw) {
        if (!isset($memo[$raw])) {
            $n = assistant_normalise(trim($raw, '^$*'));
            $memo[$raw] = preg_match('/\p{Arabic}/u', $n) === 1
                ? '/(?<![\p{L}\p{N}])(?:و|ف)?(?:ال|لل|بال|ل|ب)?' . preg_quote($n, '/') . (str_ends_with($raw, '*') ? '' : '(?![\p{L}\p{N}])') . '/u'
                : '';
        }
        if ($memo[$raw] === '' ? assistant_has($t, [$raw]) : preg_match($memo[$raw], $t) === 1) return true;
    }
    return false;
}

/** Which kind of answer this file gave last ('brand', 'need:gym' …): for the suites, which otherwise could only compare sentences. */
function assistant_know_last(?string $set = null, bool $clear = false): ?string
{
    static $last = null;
    if ($clear) $last = null;
    if ($set !== null) $last = $set;
    return $last;
}

// ------------------------------------------------------------------ what the shop states about a piece

/** The AHED line facts, once per request. */
function assistant_know_ahed(): array
{
    static $f = null;
    if ($f === null) {
        if (!defined('SPORTA_AHED_FACTS')) define('SPORTA_AHED_FACTS', true);
        $path = __DIR__ . '/ahed-facts.php';
        $f = is_file($path) ? require $path : null;
        if (!is_array($f)) $f = ['lines' => [], 'slugs' => []];
    }
    return $f;
}

/**
 * What the product page of $p says: ['fabric' => [en, ar] | null, 'mix' => [material => percent | null], 'features' => [[en, ar], ...],
 * 'line' => id | null]. The owner's own Material field comes before the line's fabric, as it does on the page.
 */
function assistant_know_piece(array $p): array
{
    $ahed = assistant_know_ahed();
    [$line, $garment] = $ahed['slugs'][(string) $p['slug']] ?? [null, null];
    $facts = $line !== null ? ($ahed['lines'][$line] ?? null) : null;
    $out = ['fabric' => null, 'mix' => [], 'features' => $facts['features'][$garment] ?? [], 'line' => $facts ? $line : null];
    if (!function_exists('store_fabric_decode') && is_file(__DIR__ . '/fabric.php')) require_once __DIR__ . '/fabric.php';
    $own = function_exists('store_fabric_decode') && is_string($p['fabric'] ?? null) ? store_fabric_decode($p['fabric']) : null;
    if ($own) {
        foreach ($own as $x) $out['mix'][$x['material']] = $x['percent'];
        $out['fabric'] = [assistant_faq_fabric_text($own, false), assistant_faq_fabric_text($own, true)];
    } elseif ($facts) {
        foreach ($facts['mix'] as [$m, $n]) $out['mix'][$m] = $n;
        $out['fabric'] = [mb_strtolower(str_replace(' · ', ', ', $facts['fabric'][0])), str_replace(' · ', '، ', $facts['fabric'][1])];
    }
    return $out;
}

/** The fabric a card shows when the owner has not written one: the line's, as the product page does. */
function assistant_know_card_fabric(array $p, bool $ar): ?string
{
    return assistant_know_piece($p)['fabric'][$ar ? 1 : 0] ?? null;
}

/** What kind of garment a piece is, read from its English name. */
function assistant_know_kind(array $p): ?string
{
    $have = [];
    foreach (assistant_tokens((string) $p['name_en']) as $tok) {
        foreach (assistant_concepts_of($tok) as [$g, $k]) if ($g === 'type') $have[$k] = true;
    }
    if (!$have) $have = $p['_type'] ?? [];
    foreach (array_keys(ASSISTANT_KNOW_KINDS) as $k) if (isset($have[$k])) return $k;
    return null;
}

/** Whose section a piece belongs to when its own category is for everyone: the one all the rest of its brand is in. */
function assistant_know_leans(array $cat): array
{
    $of = [];
    foreach ($cat['rows'] as $p) if (($p['brand_slug'] ?? null) !== null && $p['_gender'] !== null) $of[$p['brand_slug']][$p['_gender']] = ($of[$p['brand_slug']][$p['_gender']] ?? 0) + 1;
    $out = [];
    foreach ($of as $brand => $n) if (count($n) === 1 && array_sum($n) >= 2) $out[$brand] = array_key_first($n);
    return $out;
}

// ------------------------------------------------------------------ words

function assistant_know_name(string $kind, bool $ar, bool $many): string
{
    return ASSISTANT_KNOW_KINDS[$kind][($ar ? 2 : 0) + ($many ? 1 : 0)];
}

/** "jackets, leggings and tops"; one piece of a kind is "a cap", or "shorts". */
function assistant_know_kinds_text(array $rows, bool $ar): string
{
    $n = [];
    foreach ($rows as $p) if (($k = assistant_know_kind($p)) !== null) $n[$k] = ($n[$k] ?? 0) + 1;
    arsort($n);
    $out = [];
    foreach ($n as $k => $c) {
        $name = assistant_know_name($k, $ar, $c > 1);
        $out[] = !$ar && $c === 1 && !str_ends_with($name, 's') ? 'a ' . $name : $name;
    }
    return assistant_faq_list($out, $ar);
}

/** "27 pieces" / «٢٧ قطعة», with Arabic's own counting. */
function assistant_know_pieces(int $n, bool $ar): string
{
    if (!$ar) return $n === 1 ? 'one piece' : $n . ' pieces';
    if ($n === 1) return 'قطعة واحدة';
    if ($n === 2) return 'قطعتين';
    return assistant_faq_digits((string) $n, true) . ($n <= 10 ? ' قطع' : ' قطعة');
}

/** "10 KWD", or "4.200 to 10 KWD" / «من ٤٫٢٠٠ إلى ١٠ د.ك». */
function assistant_know_range(array $rows, bool $ar): string
{
    $f = array_map(fn ($p) => (int) $p['_fils'], $rows);
    if (!$f) return '';
    $a = assistant_faq_kwd(min($f), $ar);
    $b = assistant_faq_kwd(max($f), $ar);
    if ($ar) return ($a === $b ? $a : 'من ' . $a . ' إلى ' . $b) . ' د.ك';
    return ($a === $b ? $a : $a . ' to ' . $b) . ' KWD';
}

/** "A, B or C", for a sentence that offers a choice. */
function assistant_know_or(array $items, bool $ar): string
{
    if ($ar) return implode(' أو ', $items);
    $last = array_pop($items);
    return $items ? implode(', ', $items) . ' or ' . $last : (string) $last;
}

function assistant_know_unique(array $xs): array
{
    return array_values(array_unique(array_filter($xs, fn ($x) => $x !== '')));
}

/** The first letter small, unless the word is a name in capitals. */
function assistant_know_small(string $s): string
{
    return preg_match('/^[A-Z][a-z]/', $s) === 1 ? lcfirst($s) : $s;
}

// ------------------------------------------------------------------ reading the question

/** Which materials a message names, in the order of the table. */
function assistant_know_materials(string $t): array
{
    $out = [];
    foreach (ASSISTANT_KNOW_MATERIALS as $k => $m) if (assistant_know_has($t, $m[0])) $out[] = $k;
    return $out;
}

/**
 * What a message comes for, or null. The first of the table that it names.
 *
 * "something for the gym" and "gym clothes" are about clothes for the gym; "gym membership", «علاقة مفتاح النادي» and "phone holder for
 * running" are about another thing, and only mention it. So a message that does not ask for something to wear counts only when it
 * names nothing else. $sure: the router has already read it as a question about a sport.
 */
function assistant_know_need(string $t, ?array $q = null, ?array $cat = null, bool $sure = false): ?string
{
    if (assistant_know_has($t, ['run out', 'ran out', 'running out', 'running late', 'warm up', 'warm-up', 'in the long run'])) return null;
    $f = assistant_prefold($t);
    // THE WEATHER BEATS THE ACTIVITY. «أمشي بالممشى بالحر» is a walk, and what decides the pieces is the heat: the walking answer
    // offered a jacket "for when it cools down". Only the words that name the season or the weather count here, not "something
    // light", which is said of a gym outfit as well.
    $weather = null;
    if (assistant_know_has($f, ASSISTANT_KNOW_WEATHER['heat'])) $weather = 'heat';
    elseif (assistant_know_has($f, ASSISTANT_KNOW_WEATHER['cold'])) $weather = 'cold';
    foreach (ASSISTANT_KNOW_NEEDS as $k => $n) {
        if (!assistant_know_has($f, $n[0])) continue;
        if ($weather !== null && in_array($k, ['run', 'ball', 'walk', 'start', 'gym', 'cycle', 'yoga', 'home', 'travel'], true)) $k = $weather;
        if ($sure) return $k;
        $q ??= assistant_query($t);
        $rest = array_values(array_filter(assistant_know_other_words($q, $n[0]), fn ($w) => !assistant_know_names_brand($w) && !isset($cat['brands'][$w])));
        // A word on a product's own card is that product ("phone strap for running").
        if ($rest && $cat !== null && array_filter($rest, fn ($w) => assistant_word_anywhere($cat, $w))) return null;
        return $rest && !assistant_know_has($t, ASSISTANT_KNOW_WEAR) ? null : $k;
    }
    return null;
}

/** The words that name the season or the weather itself (assistant_know_need). */
const ASSISTANT_KNOW_WEATHER = [
    'heat' => ['hot weather', 'the heat', 'in heat', 'summer', 'hot day*', 'hot climate', 'للصيف', '^الصيف', '^بالصيف', 'صيفي', 'صيفيه', '^للحر$', '^الحر$', '^بالحر$', '^حر$', 'الجو حار'],
    'cold' => ['winter', 'cold weather', 'cold day*', 'cold night*', 'cold evening*', 'the cold', 'for cold', 'chilly', 'شتا', 'شتاء', 'شتوي', 'شتويه', 'للبرد', 'البرد', '^بالبرد', '^برد$'],
];

/** Words that ask for something to wear, or for an idea of it. */
const ASSISTANT_KNOW_WEAR = ['something', 'anything', 'clothes', 'clothing', 'wear', 'wearing', 'outfit*', 'gear', 'apparel', 'dress for', 'recommend', 'suggest', 'ideas', 'pieces', 'stuff', 'good for', 'best for', 'suitable',
    'what do you have', 'what have you got', 'what you got', 'what do you sell', 'شنو عندكم', 'شنو عندك', 'وش عندكم', 'ايش عندكم', 'شو عندكم',
    'شي', 'شيء', 'لبس', 'ملابس', 'البس', 'نلبس', 'يلبس', 'تلبس', 'تنصح', 'تنصحني', 'تنصحوني', 'تنصحون', 'اقترح', 'اقتراح', 'قطعه', 'قطع', 'يناسب', 'تناسب', 'مناسب', 'مناسبه', 'طقم'];

/** The words of a message that no list explains: not a filler, a garment, a colour, or one of $known. */
function assistant_know_other_words(array $q, array $known): array
{
    static $filler = null;
    if ($filler === null) {
        $filler = [];
        foreach (['go', 'going', 'start', 'starting', 'class', 'classes', 'session', 'sessions', 'every', 'day', 'days', 'daily', 'week', 'evening', 'evenings', 'night', 'nights', 'morning', 'weather', 'long', 'hours', 'time', 'hard', 'heavy', 'keep',
                  'keeps', 'cool', 'hot', 'cold', 'warm', 'light', 'soft', 'house', 'home', 'outside', 'outdoor', 'indoor', 'wearing', 'dress', 'gear', 'ideas', 'idea', 'suitable', 'perfect', 'person', 'people', 'guy', 'play', 'playing', 'practice',
                  'practise', 'season', 'trip', 'who', 'love', 'loves', 'not', 'too', 'under', 'inside', 'during', 'into', 'ride', 'rides', 'don', 'doesn', 'hides', 'hide', 'marks', 'stains', 'that', 'my', 'me', 'she', 'her', 'him', 'his', 'wants',
                  'needs', 'comfortable', 'quick', 'breathable', 'people', 'usually', 'maybe', 'thinking', 'planning', 'soon', 'today', 'tomorrow', 'weekend', 'use', 'using', 'sort', 'kind', 'type', 'options', 'option', 'choice', 'choose',
                  'اروح', 'رايح', 'رايحه', 'بروح', 'نروح', 'ابدا', 'بديت', 'توني', 'حق', 'عشان', 'علشان', 'كل', 'يوم', 'يومي', 'ليل', 'الليل', 'الصبح', 'الجو', 'الطقس', 'خفيف', 'خفيفه', 'ناعم', 'ثقيل', 'مناسب', 'مناسبه', 'يناسب', 'تناسب', 'يصلح', 'تصلح',
                  'ينفع', 'تنفع', 'ينفعون', 'اقدر', 'البسه', 'البسها', 'البسهم', 'تكفي', 'زين', 'زينه', 'شنو', 'البس', 'لبس', 'نلبس', 'يلبس', 'العب', 'نلعب', 'امارس', 'اتمرن', 'تحت', 'فوق', 'بره', 'برا', 'داخل', 'وايد', 'شوي', 'واحد', 'وحده', 'شخص', 'اي', 'تنصحني', 'تنصحوني', 'اقترح', 'افضل', 'احسن', 'ما',
                  'يبين', 'تبين', 'هالايام', 'الموسم', 'موسم', 'وقت', 'ساعات', 'طويله', 'طويل'] as $w) {
            foreach (assistant_tokens($w) as $x) $filler[$x] = true;
        }
    }
    $mine = [];
    foreach ($known as $k) foreach (assistant_tokens(trim($k, '^$*')) as $x) $mine[$x] = true;
    return array_values(array_filter($q['free'], fn ($w) => !isset($filler[$w]) && !isset($mine[$w])
        && !array_filter(array_keys($mine), fn ($m) => mb_strlen($m) >= 4 && str_starts_with($w, $m))));
}

/** The features a message asks for: [strong ones, weak ones]. */
function assistant_know_asked(string $t, array $q): array
{
    $strong = $weak = [];
    foreach (ASSISTANT_KNOW_FEATURES as $k => $f) {
        // "light blue" is a colour.
        if ($k === 'light' && $q['colour'] && assistant_know_has($t, ['light'])) continue;
        if (!assistant_know_has($t, $f[0])) continue;
        if ($f[3]) $weak[] = $k; else $strong[] = $k;
    }
    return [$strong, $weak];
}

/**
 * What one part of a longer message asks this file, as a key; null when it asks nothing here, or only says something ("I go to
 * the gym every day" is why the next part is asked).
 */
function assistant_know_subject(string $clause, string $intent, ?string $topic): ?string
{
    if (!in_array($intent, ['search', 'info', 'recommend', 'chat', 'greeting'], true)) return null;
    $t = assistant_normalise($clause);
    if ($topic === 'brands') return 'brands';
    if ($topic === 'fabric' || ($topic === null && assistant_know_materials($t))) return 'fabric';
    $asks = assistant_know_has($t, ['do you have', 'do you sell', 'have you got', 'show', 'i want', 'i need', 'looking for', 'any', 'something', 'recommend', 'suggest', 'what should i', 'what do i', 'what can i', 'tell me about', 'what is',
        'is there', 'are there', 'عندكم', 'عندك', 'ابي', 'ابغي', 'ابغى', 'احتاج', 'وريني', 'ورني', 'ادور', 'فيه', 'تبيعون', 'تنصح', 'اقترح', '^شي', 'شنو البس', 'قول لي عن', 'شنو']);
    if (!$asks || $topic !== null && $topic !== 'sport_use' && $topic !== 'off_topic') return null;
    if (assistant_know_need($t) !== null) return 'need';
    if (assistant_know_has($t, ['matching set*', 'a set', 'sets', '^طقم', '^اطقم'])) return 'set';
    return assistant_know_names_brand($clause) ? 'brand' : null;
}

/** The brands a message names that the shop has pieces of: [slug => rows]. */
function assistant_know_brands_named(string $t, array $q, array $cat): array
{
    $by = [];
    foreach ($cat['rows'] as $p) if (($p['brand_slug'] ?? null) !== null && $p['brand_en'] !== null) $by[$p['brand_slug']][] = $p;
    [$named] = assistant_split_brands($q, $cat);
    foreach (ASSISTANT_KNOW_BRAND_WORDS as $slug => $words) if (isset($by[$slug]) && assistant_know_has($t, $words)) $named[$slug] = true;
    return array_intersect_key($by, $named);
}

/** Does a message carry the name of a brand or a line we know of, whatever the shop has of it today? */
function assistant_know_names_brand(string $message): bool
{
    $t = assistant_normalise($message);
    foreach (ASSISTANT_KNOW_BRAND_WORDS as $words) if (assistant_know_has($t, $words)) return true;
    foreach (assistant_know_ahed()['lines'] as $id => $l) if (assistant_know_has($t, $id === 'cloudsoft' ? $l['name'] : [$l['name'][1], 'the ' . $id, 'about ' . $id, 'is ' . $id])) return true;
    return false;
}

/** The lines a message names (Cloudsoft, Sculpt …): [id => rows]. "define" alone is a verb, so it needs company. */
function assistant_know_lines_named(string $t, array $q, array $cat): array
{
    $words = [];
    foreach (assistant_tokens(str_replace(['cloud soft', 'كلاود سوفت'], ['cloudsoft', 'كلاودسوفت'], $t)) as $w) {
        $words[$w] = true;
        if (mb_strlen($w) > 3 && str_starts_with($w, 'و')) $words[mb_substr($w, 1)] = true;
    }
    $out = [];
    foreach (assistant_know_ahed()['lines'] as $id => $l) {
        $hit = false;
        foreach (array_merge(assistant_tokens($l['name'][0]), assistant_tokens($l['name'][1])) as $w) if (isset($words[$w])) $hit = true;
        if (!$hit) continue;
        // "leggings that define my shape", "sculpt my body": the English names of two lines are verbs as well. The name counts beside a
        // garment or a colour, alone, or where only a name fits ("what is sculpt", "cloudsoft or sculpt").
        $en = assistant_tokens($l['name'][0])[0] ?? '';
        if ($id !== 'cloudsoft' && !isset($words[assistant_tokens($l['name'][1])[0] ?? '']) && !assistant_line_named($q, $en)
            && !assistant_know_has($t, ['ahed', $id . ' line', $id . ' collection', 'the ' . $id, 'what is ' . $id, "what's " . $id, 'about ' . $id, 'and ' . $id, 'or ' . $id, $id . ' or', $id . ' and', $id . ' vs', 'vs ' . $id, 'between ' . $id])) continue;
        $rows = array_values(array_filter($cat['rows'], fn ($p) => (assistant_know_piece($p)['line']) === $id));
        if ($rows) $out[$id] = $rows;
    }
    return $out;
}

/** The pieces a message is about, as [name without its colour => rows]. Its kind, line, brand and colour, when it names them. */
function assistant_know_groups(string $t, array $q, array $cat, bool $ar): array
{
    $lines = assistant_know_lines_named($t, $q, $cat);
    $brands = assistant_know_brands_named($t, $q, $cat);
    $words = [];
    foreach ($q['free'] as $w) if (isset($cat['lines'][$w])) $words[] = $w;
    if (!$q['type'] && !$lines && !$brands && !$words) return [];
    $of = [];
    foreach ($lines as $rows) foreach ($rows as $p) $of[$p['slug']] = true;
    $pick = function (bool $byName) use ($cat, $q, $of, $brands, $words, $lines, $ar): array {
        $out = [];
        foreach ($cat['rows'] as $p) {
            if ($q['type'] && !array_intersect_key($p['_type'], $q['type'])) continue;
            if ($lines && !isset($of[$p['slug']])) continue;
            if ($brands && !isset($brands[$p['brand_slug'] ?? ''])) continue;
            if ($byName && !$lines && $words && !array_filter($words, fn ($w) => in_array($w, $p['_tok'], true))) continue;
            $out[assistant_faq_base_name($p, $ar)][] = $p;
        }
        return $out;
    };
    $groups = $pick(true) ?: ($q['type'] ? $pick(false) : []);
    if ($q['colour']) {
        $some = [];
        foreach ($groups as $name => $rows) {
            $rows = array_values(array_filter($rows, fn ($p) => array_intersect_key($p['_colour'], $q['colour'])));
            if ($rows) $some[$name] = $rows;
        }
        if ($some) $groups = $some;
    }
    if ($q['gender']) {
        $some = array_filter($groups, fn ($rows) => (bool) array_filter($rows, fn ($p) => $p['_gender'] === null || isset($q['gender'][$p['_gender']])));
        if ($some) $groups = $some;
    }
    return $groups;
}

// ------------------------------------------------------------------ choosing pieces

/**
 * The pieces for a need, in the order they are shown: one of each kind first, then the next colour or line of each. $kinds is the
 * order of the kinds, $prefer the features that count. Sold-out pieces are left out.
 */
function assistant_know_pick(array $cat, array $kinds, array $prefer, array $q, bool $dark = false): array
{
    $leans = assistant_know_leans($cat);
    $only = $q['gender'] ? array_keys($q['gender']) : [];
    $fits = function (array $p) use ($q, $only, $leans): bool {
        if (!$p['_in_stock']) return false;
        if ($only) {
            if ($p['_gender'] !== null && !in_array($p['_gender'], $only, true)) return false;
            // A jacket of a line whose every other piece is in Women is not what a man asking for a jacket is shown.
            $lean = $p['_gender'] === null ? ($leans[$p['brand_slug'] ?? ''] ?? null) : null;
            if ($lean === 'women' && !in_array('women', $only, true)) return false;
            // …and the sweatshirt of a brand whose every other piece is in Men is not what is shown for her.
            if ($lean === 'men' && !in_array('men', $only, true)) return false;
        }
        if ($q['max'] !== null && $p['_fils'] > $q['max']) return false;
        if ($q['min'] !== null && $p['_fils'] < $q['min']) return false;
        if (!empty($q['brands']) && !in_array($p['brand_slug'] ?? '', $q['brands'], true)) return false;
        return true;
    };
    $pool = array_values(array_filter($cat['rows'], $fits));
    foreach (['size', 'colour'] as $by) {
        if ($by === 'size' ? $q['size'] === null : !$q['colour']) continue;
        $some = array_values(array_filter($pool, fn ($p) => $by === 'size'
            ? in_array($q['size'], $p['_sizes'], true) || (int) $p['nvar'] === 0
            : (bool) array_intersect_key($p['_colour'], $q['colour'])));
        if (array_filter($some, fn ($p) => in_array(assistant_know_kind($p), $kinds, true))) $pool = $some;
    }
    // "Not tight", «شي واسع»: the kinds that cling are left out when another kind suits the need.
    if (!empty($q['loose'])) {
        $easy = array_values(array_diff($kinds, ['legging', 'bra', 'top']));
        if (array_filter($pool, fn ($p) => in_array(assistant_know_kind($p), $easy, true))) $kinds = $easy;
    }
    $shelves = [];
    foreach ($pool as $p) {
        $k = assistant_know_kind($p);
        if ($k === null || !in_array($k, $kinds, true)) continue;
        $said = implode(' | ', array_column(assistant_know_piece($p)['features'], 0));
        $score = 0;
        foreach (array_values($prefer) as $i => $f) if ($said !== '' && preg_match(ASSISTANT_KNOW_FEATURES[$f][1], $said) === 1) $score += count($prefer) - $i + 1;
        if ($dark && array_intersect_key($p['_colour'], ['black' => 1, 'navy' => 1])) $score += 10;
        $shelves[$k][] = [$score, $p];
    }
    $lists = [];
    foreach ($kinds as $k) {
        if (!isset($shelves[$k])) continue;
        usort($shelves[$k], fn ($a, $b) => $q['cheap']
            ? [$a[1]['_fils'], $a[1]['name_en']] <=> [$b[1]['_fils'], $b[1]['name_en']]
            : [$b[0], (int) $b[1]['_sale'], (int) $b[1]['featured'], (int) $a[1]['featured_sort'], $a[1]['name_en']]
              <=> [$a[0], (int) $a[1]['_sale'], (int) $a[1]['featured'], (int) $b[1]['featured_sort'], $b[1]['name_en']]);
        // One of each name before the second colour of any.
        $names = [];
        foreach ($shelves[$k] as [, $p]) $names[assistant_faq_base_name($p, false)][] = $p;
        $line = [];
        for ($i = 0; $names && $i < 40; $i++) {
            $any = false;
            foreach ($names as $rows) if (isset($rows[$i])) { $line[] = $rows[$i]; $any = true; }
            if (!$any) break;
        }
        $lists[] = $line;
    }
    $out = [];
    for ($i = 0; $i < 60; $i++) {
        $any = false;
        foreach ($lists as $l) if (isset($l[$i])) { $out[] = $l[$i]; $any = true; }
        if (!$any) break;
    }
    return $out;
}

/** The cards for a list of pieces, from $skip on, with how many are left. Null when there are none. */
function assistant_know_cards(PDO $db, array $rows, bool $ar, int $skip = 0): ?array
{
    $page = array_slice($rows, $skip, ASSISTANT_KNOW_CARDS);
    if (!$page) return null;
    $data = assistant_products_payload($db, $page, $ar);
    $data['more'] = max(0, count($rows) - $skip - count($page));
    return $data;
}

/** What the pages of the pieces shown say that matters here: "Sculpt Leggings, sweat-wicking fabric; …". At most three. '' when nothing. */
function assistant_know_why(array $rows, array $prefer, bool $ar): string
{
    $out = [];
    foreach ($rows as $p) {
        $name = assistant_faq_base_name($p, $ar);
        if (isset($out[$name])) continue;
        foreach ($prefer as $f) {
            foreach (assistant_know_piece($p)['features'] as $line) {
                if (preg_match(ASSISTANT_KNOW_FEATURES[$f][1], $line[0]) === 1) { $out[$name] = $ar ? $line[1] : assistant_know_small($line[0]); break 2; }
            }
        }
        if (count($out) === 3) break;
    }
    if (!$out) return '';
    $said = [];
    foreach ($out as $name => $line) $said[] = '• ' . $name . ': ' . $line;
    return ($ar ? "\nمكتوب في صفحاتها:\n" : "\nFrom their pages:\n") . implode("\n", $said);
}

// ------------------------------------------------------------------ the answers

/** One group of pieces in a line: what it is made of, what it has, its price. */
function assistant_know_group_line(array $rows, bool $ar, int $features = 3): string
{
    $first = assistant_know_piece($rows[0]);
    foreach ($rows as $p) { $x = assistant_know_piece($p); if ($x['fabric'] !== null) { $first = $x; break; } }
    $bits = [];
    if ($first['fabric'] !== null) $bits[] = $first['fabric'][$ar ? 1 : 0];
    foreach (array_slice($first['features'], 0, $features) as $f) $bits[] = $ar ? $f[1] : assistant_know_small($f[0]);
    $bits[] = assistant_know_range($rows, $ar);
    return implode($ar ? '؛ ' : '; ', $bits);
}

/** Everything the shop can say of one piece in its colours. */
function assistant_know_about_group(string $name, array $rows, bool $ar): string
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $facts = assistant_know_piece($rows[0]);
    foreach ($rows as $p) { $x = assistant_know_piece($p); if ($x['fabric'] !== null) { $facts = $x; break; } }
    $out = [$name . ': ' . ($facts['fabric'] !== null ? $facts['fabric'][$ar ? 1 : 0]
        : $L('خامتها مو مكتوبة في صفحتها للحين', 'its fabric is not written on its page yet')) . '.'];
    // The owner's own words, when they say more than the name does.
    $desc = trim((string) ($ar ? ($rows[0]['desc_ar'] ?? '') : ($rows[0]['desc_en'] ?? '')));
    if (count($rows) === 1 && mb_strlen($desc) > mb_strlen($name) + 40) $out[] = $desc;
    if ($facts['features']) $out[] = '• ' . implode("\n• ", array_map(fn ($f) => $ar ? $f[1] : $f[0], $facts['features']));
    $colours = assistant_know_unique(array_map(fn ($p) => assistant_faq_colour_name($p, $ar), $rows));
    $line = $colours ? $L('الألوان: ', 'Colours: ') . implode($ar ? '، ' : ', ', $ar ? $colours : array_map('mb_strtolower', $colours)) . '. ' : '';
    $out[] = $line . $L('السعر: ', 'Price: ') . assistant_know_range($rows, $ar) . '.';
    if ($facts['line'] !== null) $out[] = $L('الغسيل: ماء بارد في الغسالة، بدون مجفف، وبدون كوي.', 'Care: cold machine wash, do not tumble dry, do not iron.');
    return implode("\n", $out);
}

/** A brand: how much of it there is, what, at what price, and its lines. */
function assistant_know_brand_text(array $rows, bool $ar): string
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $brand = (string) ($ar ? ($rows[0]['brand_ar'] ?: $rows[0]['brand_en']) : $rows[0]['brand_en']);
    $n = count($rows);
    if ($n === 1) {
        $p = $rows[0];
        $colour = assistant_faq_colour_name($p, $ar);
        return $L('عندنا من ' . $brand . ' قطعة واحدة الحين: ' . assistant_faq_base_name($p, true) . ($colour !== '' ? '، ' . $colour : '') . '، ' . assistant_know_range($rows, true) . '.',
                  'We have one piece from ' . $brand . ' right now: the ' . assistant_faq_base_name($p, false) . ($colour !== '' ? ' in ' . mb_strtolower($colour) : '') . ', ' . assistant_know_range($rows, false) . '.');
    }
    $text = $L('عندنا من ' . $brand . ' ' . assistant_know_pieces($n, true) . ' الحين: ' . assistant_know_kinds_text($rows, true) . '، ' . assistant_know_range($rows, true) . '.',
               'We have ' . assistant_know_pieces($n, false) . ' from ' . $brand . ' right now: ' . assistant_know_kinds_text($rows, false) . ', ' . assistant_know_range($rows, false) . '.');
    $lines = [];
    foreach (assistant_know_ahed()['lines'] as $id => $l) {
        $mine = array_values(array_filter($rows, fn ($p) => assistant_know_piece($p)['line'] === $id));
        if ($mine) $lines[] = '• ' . assistant_know_line_text($id, $mine, $ar);
    }
    if ($lines) $text .= $L("\nوخطوطها:\n", "\nIts lines:\n") . implode("\n", $lines);
    return $text;
}

/** A line of a brand: its fabric, what every piece of it has, and which pieces there are. */
function assistant_know_line_text(string $id, array $rows, bool $ar): string
{
    $l = assistant_know_ahed()['lines'][$id];
    $i = $ar ? 1 : 0;
    $fabric = assistant_know_piece($rows[0])['fabric'][$i] ?? '';
    // Only what is written for every garment of the line is said of the line.
    $sets = array_map(fn ($f) => array_column($f, 0), array_values($l['features']));
    $common = count($sets) > 1 ? array_values(array_intersect(...$sets)) : array_slice($sets[0] ?? [], 0, 2);
    $words = [];
    foreach (reset($l['features']) ?: [] as $f) if (in_array($f[0], $common, true)) $words[] = $ar ? $f[1] : assistant_know_small($f[0]);
    return $l['name'][$i] . ': ' . $fabric . ($words ? ($ar ? '؛ ' : '; ') . implode($ar ? '؛ ' : '; ', $words) : '') . ($ar ? '. ' : '. ')
        . ucfirst(assistant_know_kinds_text($rows, $ar)) . '.';
}

/** "Here: Cloudsoft (78% nylon, 22% spandex) and …": what of ours is made with any of these materials. '' when nothing is written. */
function assistant_know_ours(array $cat, array $materials, bool $ar): string
{
    $have = [];
    foreach ($cat['rows'] as $p) {
        $x = assistant_know_piece($p);
        if ($x['fabric'] === null || ($materials && !array_intersect(array_keys($x['mix']), $materials))) continue;
        $name = $x['line'] !== null ? assistant_know_ahed()['lines'][$x['line']]['name'][$ar ? 1 : 0] : assistant_faq_base_name($p, $ar);
        // A piece whose own fabric differs from its line's is named itself.
        if (isset($have[$name]) && $have[$name] !== $x['fabric'][$ar ? 1 : 0]) $name = assistant_faq_base_name($p, $ar);
        $have[$name] ??= $x['fabric'][$ar ? 1 : 0];
    }
    if (!$have) return '';
    $out = [];
    foreach (array_slice($have, 0, 5, true) as $name => $fabric) $out[] = '• ' . $name . ': ' . $fabric;
    return implode("\n", $out);
}

/** How many of the pieces have no fabric written, and what to do about it. '' when every one has. */
function assistant_know_unwritten(array $rows, bool $ar, string $ph): string
{
    $n = count(array_filter($rows, fn ($p) => assistant_know_piece($p)['fabric'] === null));
    if ($n === 0) return '';
    return $ar
        ? 'وخامة ' . assistant_know_pieces($n, true) . ' مو مكتوبة للحين: اسألنا عنها على واتساب ' . $ph . '.'
        : ($n === 1 ? 'The fabric of one piece' : 'The fabric of ' . $n . ' pieces') . ' is not written yet: ask us about ' . ($n === 1 ? 'it' : 'those') . ' on WhatsApp ' . $ph . '.';
}

/**
 * The answer about a brand, a line, a material, a feature or a need; null when the message is about none of them, and the rest of
 * the assistant answers it as before. ['reply', 'data', 'missed', 'intent', 'next'].
 *
 * $skip: pieces of the same answer already shown ("show me more").
 */
function assistant_know_answer(PDO $db, array $cfg, string $message, string $intent, ?string $topic, bool $ar, int $skip = 0): ?array
{
    assistant_know_last(null, true);
    $r = assistant_know_read($db, $cfg, $message, $intent, $topic, $ar, $skip);
    if ($r === null) assistant_know_last(null, true);
    return $r;
}

function assistant_know_read(PDO $db, array $cfg, string $message, string $intent, ?string $topic, bool $ar, int $skip): ?array
{
    // A brand the shop has listed before (Gymshark), named with no garment: the live router marks it search/brand_other
    // (2026-12-28) and this layer knows the same brand by name. This layer's answer is the fuller one (the brand named, the
    // brands on sale with their counts and cards), so it reads the message as it did before that mark existed. A brand this
    // layer does not know (Nike, Adidas) keeps the router's own brand_other answer.
    if ($intent === 'search' && $topic === 'brand_other' && assistant_know_names_brand($message)) $topic = null;
    // Only what is about the things on sale. An order, a return, money, a complaint and a person's job were settled before this.
    $open = ($intent === 'info' && in_array($topic, [null, 'brands', 'fabric', 'fabric_feel', 'care', 'sport_use', 'compare'], true))
        || ($intent === 'search' && $topic === null) || ($intent === 'recommend' && $topic === null) || ($intent === 'chat' && $topic === 'off_topic');
    if (!$open || assistant_find_track($message) !== null || assistant_find_phone($message) !== null || str_contains($message, 'removed]')) return null;
    $t = assistant_normalise($message);
    $q = assistant_query($message);
    if (!$q['gender']) {
        // Who it is for, said the way a gift is asked about: «حق مرتي», "for a guy who lifts", «لرفيجتي».
        if (assistant_know_has($t, ['for her', 'she', 'a girl', 'a lady', 'my girl', 'my daughter', 'my aunt', 'my niece', 'my grandmother', 'my grandma', 'حقها', '^لها$', 'لبنت', 'لبنتي', 'بنتي', 'لوالدتي', 'والدتي', 'لاختي',
            'مرتي', 'حرمتي', 'خالتي', 'عمتي', 'صديقتي', 'رفيجتي', 'ربيعتي', 'يدتي', 'جدتي', 'خطيبتي', 'حبيبتي'])) $q['gender'] = ['women' => true];
        elseif (assistant_know_has($t, ['for him', 'he', 'a guy', 'my guy', 'a boy', 'my man', 'my son', 'my uncle', 'my nephew', 'my grandfather', 'my grandpa', 'حقه', '^له$', 'لولدي', 'ولدي', 'لوالدي', 'والدي', 'لاخوي',
            'ريلي', 'رجلي', 'خالي', 'عمي', 'صديقي', 'رفيجي', 'ربيعي', 'يدي', 'جدي', 'خطيبي', 'حبيبي'])) $q['gender'] = ['men' => true];
    }
    $cat = assistant_catalogue($db);
    if (!$cat['rows']) return null;
    // «بنطلون وتوب» in a shop whose only trousers are leggings: the leggings are what there is, and the answer says so. Not for a
    // man: he is told there are no trousers (the search's own answer).
    $asLeggings = false;
    if (isset($q['type']['pant']) && !isset($q['gender']['men']) && !array_filter($cat['rows'], fn ($p) => isset($p['_type']['pant'])) && array_filter($cat['rows'], fn ($p) => isset($p['_type']['legging']))) {
        unset($q['type']['pant']);
        $q['type']['legging'] = true;
        $asLeggings = true;
    }
    // Something that broke is a person's job, whatever part of the piece it names.
    if (assistant_know_has($t, ['broke', 'broken', 'ripped', 'torn', 'tore', 'damaged', 'stuck', 'fell off', 'came off', 'خربان', 'خرب', 'خربت', 'انكسر', 'مكسور', 'انشق', 'مشقوق', 'مقطوع', 'انقطع', 'تلف'])) return null;
    // A sale, what is new, and a code are the shelf's questions.
    if (assistant_has($t, assistant_sale_words()) || assistant_know_has($t, ['code', 'coupon*', 'voucher*', 'كود', 'كوبون', 'new arrival*', 'newest', 'latest', 'الجديد', 'giftcard', 'gift card*'])) return null;

    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $phone = (string) ($cfg['assistant_phone'] ?? ASSISTANT_DEFAULT_PHONE);
    if (function_exists('assistant_faq_facts')) $phone = (string) (assistant_faq_facts($db, $cfg, 'fabric')['phone'] ?? $phone);
    $ph = $ar ? "\u{200E}" . $phone : $phone;
    // The subject the router settled stays the subject. "not our subject" becomes a recommendation, and a search answered in words is no
    // failed search (that is mailed to the shop).
    $say = fn (string $reply, ?array $data = null, array $more = []): array => $more + ['reply' => ($asLeggings && $skip === 0 ? $L('ما عندنا بناطيل الحين، فهذي بالليقنز. ', 'We have no trousers right now, so this is with leggings. ') : '') . $reply, 'data' => $data, 'missed' => false,
        'intent' => $intent === 'chat' ? 'recommend' : ($intent === 'search' && !$data ? 'info' : $intent), 'next' => null];
    $moreLine = (string) assistant_canned($cfg, 'found_more', $ar);
    $endLine = (string) assistant_canned($cfg, 'no_more', $ar);
    $refined = $q['colour'] || $q['gender'] || $q['size'] !== null || $q['max'] !== null || $q['min'] !== null || $q['cheap'];

    $materials = assistant_know_materials($t);
    $asksFabric = assistant_know_has($t, ['fabric*', 'material*', 'made of', 'made from', 'made out of', 'composition', 'خامه', 'خامته', 'خامتها', 'خامتهم', 'خامات', 'قماش', 'مصنوع من', 'مصنوعه من', 'مصنع من', 'مصنعه من', 'قماشه', 'قماشها', 'قماشكم', 'خامتكم', 'اقمشه', 'الاقمشه']);
    $need = assistant_know_need($t, $q, $cat, $topic === 'sport_use');
    [$strong, $weak] = assistant_know_asked($t, $q);
    $brands = assistant_know_brands_named($t, $q, $cat);
    $lines = assistant_know_lines_named($t, $q, $cat);
    // "is it only the tank from Vanquish, or anything else?", «بس تانك ولا في غيرها»: everything there is from the brand, whatever
    // piece was named beside it.
    if ($q['type'] && count($brands) === 1 && !$lines
        && assistant_know_has($t, ['or others', 'or other', 'or anything else', 'or something else', 'anything else', 'something else', 'or more', 'ولا في غيرها', 'ولا في غيره', 'ولا فيه غيرها', 'ولا فيه غيره',
                                   'ولا عندكم غيرها', 'ولا عندكم غيره', 'غيرها', 'غيره', 'شي ثاني'])) {
        $q['type'] = [];
    }
    $about = assistant_know_has($t, ['tell me about', 'about', 'what is', 'what are', "what's", 'whats', 'describe', 'description', 'details', 'detail', 'features', 'specs', 'specification*', 'info', 'information', 'explain',
        'more on', 'why', 'worth', 'any good', 'is it good', 'are they good', 'شنو', 'شنهو', 'وش', 'ايش', 'ما هو', 'ما هي', 'كلمني عن', 'خبرني عن', 'قول لي عن', 'قولي عن', 'عرفني', 'احكي لي', 'معلومات', 'تفاصيل', 'مميزات', 'مواصفات', 'وصف', 'نبذه', 'شرايك', 'شرايكم', 'وش رايك', 'رايك', 'يستاهل', 'تستاهل', 'اسال عن', 'استفسر عن', 'سوال عن', 'استفسار عن']);

    // ---------------------------------------------------------- 1. sets, and what goes with a piece
    $with = assistant_know_has($t, ['goes with', 'go with', 'going with', 'goes well with', 'wear with', 'wear it with', 'match with', 'matches with', 'pair with', 'pairs with', 'pair it with', 'style with', 'style it',
        'combine with', 'يمشي مع*', 'تمشي مع*', 'يليق مع*', 'تليق مع*', 'يليق علي', 'يناسب مع*', 'تناسب مع*', 'يطلع حلو مع*', 'البس مع*', 'البسه مع*', 'البسها مع*', 'نلبس مع*', 'يركب مع*', 'تركب مع*', 'يتماشي مع*', 'انسق*', 'ينسق*', 'تنسيق*', 'مع شنو', 'اطقمه', 'اطقمها', 'يطقم*']);
    $set = (assistant_know_has($t, ['matching set*', 'matching outfit*', 'matching', 'a set', 'sets', 'co-ord*', 'co ord*', 'coord*', 'full outfit', 'complete outfit', 'whole outfit', 'طقم', 'اطقم', 'طقوم', 'سيتات', 'متناسق', 'متناسقه', 'متطابق', 'متطابقه'])
            || (assistant_know_has($t, ['set', 'سيت']) && ($q['type'] || $q['colour'] || $need !== null || $brands || $lines || count(assistant_mind_words($message)) <= 4)))
        && !assistant_know_has($t, ['the set', 'this set', 'my set', 'missing', 'set up', 'set of', 'dumbbell*', 'weights', 'bedding', 'gift set', 'settings', 'set my', 'set a', 'ناقص*', 'ناقصه']);
    if (!$q['unstocked'] && $with) assistant_know_last('with');
    if (!$q['unstocked'] && $with) return assistant_know_with($db, $cat, $t, $q, $ar, $skip, $say, $L, $moreLine, $endLine);
    if (!$q['unstocked'] && $set) {
        $sets = assistant_know_sets($cat, $q, $need);
        if ($sets) assistant_know_last('set');
        if ($sets) return assistant_know_sets_answer($db, $sets, $q, $ar, $skip, $say, $L, $moreLine, $endLine);
    }

    // ---------------------------------------------------------- 2. materials
    // «الخامة تشف؟», "does the fabric pill", "el 5ama breathable?": the word "fabric" beside something a piece HAS is a question about
    // that thing (below, 3), not "which fabric do you mean".
    $ofFabric = $strong && !$materials && !$q['type'] && !$lines && !$brands;
    if (($materials || $asksFabric) && !$ofFabric) {
        assistant_know_last('material');
        // ("what material is best for the heat": the material is the thing asked about, so what it is for needs no other word.)
        $r = assistant_know_material_answer($db, $cfg, $cat, $t, $q, $materials, $asksFabric, $need ?? assistant_know_need($t, $q, $cat, true), $ar, $skip, $ph, $say, $L, $refined, $intent, $topic, $brands, $lines);
        if ($r !== null) return $r;
        if ($materials) return null;
    }
    // How to wash a piece whose page carries a care line.
    if ($topic === 'care' && !$ofFabric) {
        $groups = assistant_know_groups($t, $q, $cat, $ar);
        $have = array_filter($groups, fn ($rows) => assistant_know_piece($rows[0])['line'] !== null);
        if (!$have || count($have) !== count($groups)) return null;
        assistant_know_last('care');
        return $say($L('الغسيل مكتوب في صفحتها: غسالة بماء بارد، بدون مجفف، وبدون كوي. اقلبها قبل الغسيل وابعد عن منعّم الأقمشة، لأنه يضعف المرونة.',
                       'Its page says: cold machine wash, do not tumble dry, do not iron. Turn it inside out first, and leave out fabric softener: it weakens the stretch.'),
                    assistant_know_cards($db, array_merge(...array_values($have)), $ar, $skip));
    }

    // ---------------------------------------------------------- 3. what a piece has
    $asked = $strong ?: ($need === null ? $weak : []);
    $loose = $asked && !$q['type'] && !$lines && !$brands;
    if ($asked && (!$loose || ($ofFabric && $asksFabric) || assistant_know_has($t, ASSISTANT_KNOW_WEAR) || !assistant_know_other_words($q, array_merge(...array_map(fn ($k) => ASSISTANT_KNOW_FEATURES[$k][0], $asked))))) {
        assistant_know_last('feature:' . $asked[0]);
        $r = assistant_know_feature_answer($db, $cat, $t, $q, $asked, $need, $ar, $skip, $ph, $say, $L, $moreLine, $endLine);
        if ($r !== null) return $r;
    }

    // ---------------------------------------------------------- 4. brands and lines
    assistant_know_last(null, true);
    if (!$refined && !$q['unstocked']) {
        assistant_know_last('brand');
        // Two of them: side by side.
        if (count($lines) >= 2 && !$q['type']) {
            $out = [];
            $rows = [];
            foreach ($lines as $id => $mine) { $out[] = '• ' . assistant_know_line_text($id, $mine, $ar) . ' ' . $L('السعر: ', 'Price: ') . assistant_know_range($mine, $ar) . '.'; $rows[] = $mine; }
            return $say($L("الفرق بينهم مثل ما هو مكتوب في صفحاتهم:\n", "How they differ, from their pages:\n") . implode("\n", $out), assistant_know_cards($db, assistant_know_mixed($rows), $ar, $skip));
        }
        if (count($brands) >= 2 && !$q['type'] && !$lines) {
            $out = [];
            foreach ($brands as $rows) $out[] = '• ' . assistant_know_brand_short($rows, $ar);
            return $say($L("هذا اللي عندنا من كل وحدة:\n", "What we have of each:\n") . implode("\n", $out), assistant_know_cards($db, assistant_know_mixed(array_values($brands)), $ar, $skip));
        }
        // One line, or pieces of it: everything its pages say.
        if ($lines || ($q['type'] && $about && !$need)) {
            $groups = assistant_know_groups($t, $q, $cat, $ar);
            if ($groups && $about && $q['type'] && count($groups) === 1) {
                $name = array_key_first($groups);
                if ($skip === 0) return $say(assistant_know_about_group((string) $name, $groups[$name], $ar), assistant_know_cards($db, $groups[$name], $ar));
            } elseif ($groups && $about && $q['type'] && count($groups) <= 5) {
                $out = [];
                foreach ($groups as $name => $rows) $out[] = '• ' . $name . ': ' . assistant_know_group_line($rows, $ar);
                if ($skip === 0) return $say($L("هذا اللي عندنا:\n", "This is what we have:\n") . implode("\n", $out), assistant_know_cards($db, assistant_know_mixed(array_values($groups)), $ar));
            } elseif ($lines && !$q['type'] && $about) {
                $id = array_key_first($lines);
                $brand = (string) ($ar ? ($lines[$id][0]['brand_ar'] ?? '') : ($lines[$id][0]['brand_en'] ?? ''));
                return $say(($brand !== '' ? $L('خط من ' . $brand . '. ', 'A line by ' . $brand . '. ') : '') . assistant_know_line_text($id, $lines[$id], $ar)
                            . ' ' . $L('السعر: ', 'Price: ') . assistant_know_range($lines[$id], $ar) . '.', assistant_know_cards($db, assistant_know_by_kind($lines[$id]), $ar, $skip));
            }
        }
        if (count($brands) === 1 && !$q['type'] && !$lines && !$need) {
            $rows = reset($brands);
            if ($skip > 0) { $c = assistant_know_cards($db, assistant_know_by_kind($rows), $ar, $skip); return $say($c ? $moreLine : $endLine, $c); }
            $from = assistant_know_has($t, ['from where', 'where is', 'where are', 'which country', 'what country', 'origin', 'kuwaiti', 'local brand', 'american', 'british', 'italian', 'chinese', 'turkish', 'من وين', 'من اي بلد', 'اي دوله', 'بلدها', 'اصلها', 'كويتي', 'كويتيه', 'محليه', 'امريكي', 'امريكيه', 'صيني', 'صينيه', 'تركي', 'تركيه']);
            return $say(($from ? $L('من وين الماركة مو مكتوب في موقعنا، فما أقدر أقوله لك من هني. ', 'Where the brand is from is not written on our site, so I cannot say from here. ') : '')
                        . assistant_know_brand_text($rows, $ar), assistant_know_cards($db, assistant_know_by_kind($rows), $ar),
                        ['next' => assistant_know_brand_next($cat, $rows, $ar)]);
        }
        // A brand people ask us for that has no piece here today: said, with the ones there are.
        $asked = null;
        if (!$brands && !$lines && !$q['type'] && $topic === null) {
            foreach (ASSISTANT_KNOW_BRAND_WORDS as $slug => $words) if (assistant_know_has($t, $words)) { $asked = $slug; break; }
        }
        if (($topic === 'brands' && !$brands) || $asked !== null) {
            assistant_know_last('brands');
            $by = [];
            foreach ($cat['rows'] as $p) if (($p['brand_slug'] ?? null) !== null && $p['brand_en'] !== null) $by[$p['brand_slug']][] = $p;
            if (!$by) return null;
            uasort($by, fn ($a, $b) => count($b) <=> count($a) ?: strcmp((string) $a[0]['brand_en'], (string) $b[0]['brand_en']));
            $out = [];
            foreach (array_slice($by, 0, 8, true) as $rows) $out[] = '• ' . assistant_know_brand_short($rows, $ar);
            $top = reset($by)[0];
            $best = assistant_know_has($t, ['best brand', 'better brand', 'brand is best', 'brand is better', 'good brand', 'احسن ماركه', 'افضل ماركه', 'احسن براند', 'افضل براند', 'الاحسن', 'الافضل']);
            $names = ['ahed' => 'AHED', 'vanquish' => 'Vanquish', 'eyesportwear' => 'Eyesportwear', 'nba' => 'NBA', 'gymshark' => 'Gymshark'];
            return $say(($asked !== null ? $L('ما عندنا قطع من ' . $names[$asked] . ' الحين. ', 'We have nothing from ' . $names[$asked] . ' right now. ') : '')
                        . ($best ? $L('ما أقدر أقول وحدة أحسن من الثانية، يعتمد على اللي تبيه. ', 'I cannot call one better than another; it depends on what you need. ') : '')
                        . $L("الماركات الموجودة عندنا الحين:\n", "The brands we carry right now:\n") . implode("\n", $out)
                        . $L("\nاسألني عن أي وحدة منها.", "\nAsk me about any of them."),
                        assistant_know_cards($db, assistant_know_mixed(array_map(fn ($rows) => assistant_know_by_kind($rows), array_values($by))), $ar, $skip),
                        ['missed' => $asked !== null, 'next' => [$L('كلمني عن ' . ($top['brand_ar'] ?: $top['brand_en']), 'Tell me about ' . $top['brand_en']), $L('عندكم أطقم؟', 'Do you have matching sets?')]]);
        }
    }

    // "vanquish leggings": we have Vanquish, and we have leggings, and not that. Both halves are said.
    $of = $lines ?: $brands;
    if ($q['type'] && count($of) === 1 && !$q['unstocked']) {
        $mine = reset($of);
        $here = array_filter($cat['rows'], fn ($p) => (bool) array_intersect_key($p['_type'], $q['type']));
        if ($here && !array_filter($mine, fn ($p) => (bool) array_intersect_key($p['_type'], $q['type']))) {
            assistant_know_last('not_of');
            $kind = (string) array_key_first(array_intersect_key(ASSISTANT_KNOW_KINDS, $q['type']));
            $who = $lines ? assistant_know_ahed()['lines'][array_key_first($lines)]['name'][$ar ? 1 : 0] : (string) ($ar ? ($mine[0]['brand_ar'] ?: $mine[0]['brand_en']) : $mine[0]['brand_en']);
            $show = assistant_know_pick($cat, array_keys(array_intersect_key(ASSISTANT_KNOW_KINDS, $q['type'])), [], ['type' => []] + $q) ?: array_values($here);
            if ($skip > 0) { $c = assistant_know_cards($db, $show, $ar, $skip); return $say($c ? $moreLine : $endLine, $c); }
            return $say($L('ما عندنا ' . assistant_know_name($kind, true, true) . ' من ' . $who . '. عندنا منها: ' . assistant_know_kinds_text($mine, true) . '. وهذي ' . assistant_know_name($kind, true, true) . ' من ماركات وخطوط ثانية:',
                           'We have no ' . $who . ' ' . assistant_know_name($kind, false, true) . '. From ' . $who . ' we have ' . assistant_know_kinds_text($mine, false) . '. These are the ' . assistant_know_name($kind, false, true) . ' we do have:'),
                        assistant_know_cards($db, $show, $ar), ['missed' => true]);
        }
    }

    // ---------------------------------------------------------- 5. what it is for
    $gift = assistant_know_has($t, ['gift', 'gifts', 'present', 'a surprise for', 'هديه', 'هدايا', 'اهدي', 'اهديها', 'اهديه', 'هديتها', 'هديته'])
        && !assistant_know_has($t, ['wrap*', 'receipt', 'free gift*', 'gift box*', 'gift bag*', 'gift with', 'birthday gift', 'تغليف', 'تغلفون', 'مجانيه', 'هديه مجاني*', 'بوكس', 'كرت', 'مع الطلب', 'هديه من سبورتا']);
    $again = !empty($cfg['_again']);
    if ($brands) $q['brands'] = array_keys($brands);
    // A gift "for my sister who loves yoga": what she does is what the gift is for, whatever other words the message holds.
    if ($gift && $need === null) $need = assistant_know_need($t, $q, $cat, true);
    if ($gift && !$q['type'] && !$q['unstocked']) assistant_know_last('gift');
    elseif ($need !== null) assistant_know_last('need:' . $need);
    if ($gift && !$q['type'] && !$q['unstocked']) return assistant_know_gift($db, $cfg, $cat, $q, $need, $ar, $skip, $again, $say, $L, $moreLine, $endLine);
    if ($need !== null && !$q['type'] && !$q['unstocked']) return assistant_know_need_answer($db, $cat, $need, $q, $ar, $skip, $again, $say, $L, $moreLine, $endLine);
    if ($need === 'swim') return assistant_know_need_answer($db, $cat, 'swim', $q, $ar, $skip, $again, $say, $L, $moreLine, $endLine);
    // "Leggings for the gym": the leggings, and what their pages say that suits it. Nothing on a page that suits it: the search has them.
    if ($need !== null && !$q['unstocked'] && !$lines) {
        [, $suits, $prefer, $text] = ASSISTANT_KNOW_NEEDS[$need];
        $kinds = array_values(array_intersect(array_keys(array_intersect_key(ASSISTANT_KNOW_KINDS, $q['type'])), $suits));
        $rows = $kinds ? assistant_know_pick($cat, $kinds, $prefer, ['type' => []] + $q, $need === 'sweat') : [];
        $why = assistant_know_why(array_slice($rows, 0, ASSISTANT_KNOW_CARDS), $prefer, $ar);
        if ($why !== '') {
            $data = assistant_know_cards($db, $rows, $ar, $skip);
            if ($skip > 0) return $say($data ? $moreLine : $endLine, $data);
            return $say($text[$ar ? 1 : 0] . '.' . $why, $data);
        }
        assistant_know_last(null, true);
    }
    return null;
}

/** A second answer to the same need ("for women", "in black", "cheaper"): the advice was given, so only what fits is said. */
function assistant_know_again(array $page, bool $ar): string
{
    return ($ar ? 'هذي على اللي قلته: ' : 'These fit what you said: ') . assistant_know_kinds_text($page, $ar) . '.';
}

/** One list from several: the first of each, then the second of each. */
function assistant_know_mixed(array $lists): array
{
    $out = [];
    for ($i = 0; $i < 60; $i++) {
        $any = false;
        foreach ($lists as $l) if (isset($l[$i])) { $out[] = $l[$i]; $any = true; }
        if (!$any) break;
    }
    return $out;
}

/** Pieces, in stock first, one of each name before the second colour of any. */
function assistant_know_by_kind(array $rows): array
{
    $by = [];
    usort($rows, fn ($a, $b) => (int) $b['_in_stock'] <=> (int) $a['_in_stock']);
    foreach ($rows as $p) $by[assistant_faq_base_name($p, false)][] = $p;
    return assistant_know_mixed(array_values($by));
}

/** "AHED: 27 pieces (jackets, leggings and tops), 4.200 to 10 KWD". */
function assistant_know_brand_short(array $rows, bool $ar): string
{
    $brand = (string) ($ar ? ($rows[0]['brand_ar'] ?: $rows[0]['brand_en']) : $rows[0]['brand_en']);
    if (count($rows) === 1) return $brand . ': ' . assistant_know_kinds_text($rows, $ar) . ($ar ? '، ' : ', ') . assistant_know_range($rows, $ar);
    return $brand . ': ' . assistant_know_pieces(count($rows), $ar) . ' (' . assistant_know_kinds_text($rows, $ar) . ')' . ($ar ? '، ' : ', ') . assistant_know_range($rows, $ar);
}

function assistant_know_brand_next(array $cat, array $rows, bool $ar): array
{
    $out = [];
    $sets = array_filter(assistant_know_sets($cat, assistant_query(''), null), fn ($s) => $s['rows'][0]['brand_slug'] === $rows[0]['brand_slug']);
    if ($sets) $out[] = $ar ? 'عندكم أطقم؟' : 'Do you have matching sets?';
    if (count($rows) > ASSISTANT_KNOW_CARDS) $out[] = $ar ? 'عرض المزيد' : 'Show me more';
    $out[] = $ar ? 'شنو الماركات الثانية؟' : 'What other brands do you have?';
    return array_slice($out, 0, 3);
}

// ------------------------------------------------------------------ materials

function assistant_know_material_answer(PDO $db, array $cfg, array $cat, string $t, array $q, array $materials, bool $asksFabric, ?string $need, bool $ar, int $skip,
    string $ph, callable $say, callable $L, bool $refined, string $intent, ?string $topic, array $brands, array $lines): ?array
{
    $i = $ar ? 1 : 0;
    $shrink = assistant_know_has($t, ['shrink*', 'shrunk', 'ينكمش', 'تنكمش', 'ينكمشون', '^يكش$', '^يصغر$', 'يقصر']);
    $smell = assistant_know_has($t, ['smell*', 'stink*', 'odour', 'odor', 'ريحه', 'ريحته', 'روايح', 'رايحه', 'يخيس']);
    $hot = assistant_know_has($t, ['hot', 'heat', 'warm', 'summer', 'cool', 'sweat', 'sweaty', 'breathable', 'breathe', '^حار$', '^حاره$', '^يحر', '^تحر', '^الحر$', '^للحر$', '^بالحر$', 'صيف', 'يعرق', 'العرق', 'يتنفس', 'بارد']);
    $wash = assistant_know_has($t, ['wash*', 'clean', 'care', 'iron', 'dryer', 'tumble', 'غسيل', 'اغسل', 'ينغسل', 'يغسل', 'كوي', 'مجفف', 'نشافه']);
    $best = assistant_know_has($t, ['best', 'better', 'recommend', 'good for', 'should i', 'which', 'احسن', 'افضل', 'انسب', 'تنصح', 'ايهم', 'اي خامه', 'اي قماش', 'شنو احسن', 'زينه حق', 'زين حق', '^ولا$', ' or ']);

    // A piece, a kind, a line or a brand is named: what THOSE are made of.
    if ($q['type'] || $lines || $brands) {
        $groups = assistant_know_groups($t, $q, $cat, $ar);
        if (!$groups || count($groups) > 8) return null;
        [$text, $yes] = assistant_know_fabric_text($groups, $materials, $ar, $ph, $intent === 'search');
        return $say($text, assistant_know_cards($db, assistant_know_mixed(array_values($yes ? array_intersect_key($groups, $yes) : $groups)), $ar, $skip));
    }
    if ($q['unstocked'] || ($refined && ($materials || $need === null))) return null;

    // WITHOUT IT. "Polyester gives me a rash, what do you have without it" was shown the three polyester jackets. The pieces whose
    // page names a fabric with none of it are the answer; the ones with nothing written are said to be unknown, never free of it.
    // (Nothing is said about skin: that is not ours to say.)
    $real = array_values(array_diff($materials, ['dryfit', 'fleece', 'mesh']));
    if ($real && assistant_know_has($t, ['without', 'free of', 'free from', 'allergic', 'allergy', 'rash', 'rashes', 'irritat*', 'itch', 'itchy', 'itches', 'avoid', 'not made of', 'no polyester', 'no nylon', 'no cotton',
                                         'no elastane', 'no spandex', 'non polyester', 'بدون', 'بلا', 'حساسيه', 'يحسسني', 'تحسسني', 'يحكني', 'تحكني', 'ما ابي', 'مابي', 'ما ابغي'])) {
        $free = $with = [];
        foreach ($cat['rows'] as $p) {
            $x = assistant_know_piece($p);
            if ($x['fabric'] === null) continue;
            if (array_intersect(array_keys($x['mix']), $real)) $with[assistant_faq_base_name($p, $ar)] = true;
            else $free[assistant_faq_base_name($p, $ar)][] = $p;
        }
        $mname = assistant_know_or(array_map(fn ($m) => assistant_know_material_name($m, $ar), $real), $ar);
        $un = assistant_know_unwritten($cat['rows'], $ar, $ph);
        if (!$free) {
            return $say($L('ما فيه قطعة عندنا مكتوب في صفحتها خامة بدون ' . $mname . '.', 'None of our pieces has a fabric without ' . $mname . ' written on its page.') . ($un !== '' ? ' ' . $un : ''), null, ['next' => assistant_know_material_next($ar)]);
        }
        $out = [];
        foreach (array_slice($free, 0, 6, true) as $name => $rows) $out[] = '• ' . $name . ': ' . assistant_know_piece($rows[0])['fabric'][$i];
        $rows = assistant_know_by_kind(array_values(array_filter(array_merge(...array_values($free)), fn ($p) => $p['_in_stock'])));
        return $say($L('بدون ' . $mname . "، حسب المكتوب في صفحاتها:\n", 'Without ' . $mname . ", by what their pages say:\n") . implode("\n", $out)
                    . ($with ? "\n" . $L('وفيها ' . $mname . ': ' . assistant_faq_list(array_keys($with), true) . '.', 'With ' . $mname . ': ' . assistant_faq_list(array_keys($with), false) . '.') : '')
                    . ($un !== '' ? "\n" . $un : ''),
                    $rows ? assistant_know_cards($db, $rows, $ar, $skip) : null);
    }
    // Something about the material itself: does it shrink, smell, feel hot.
    if ($materials) {
        $out = [];
        $col = $shrink ? 2 : ($smell ? 3 : ($hot && !$best ? 4 : 1));
        foreach (array_slice($materials, 0, 3) as $m) {
            $x = ASSISTANT_KNOW_MATERIALS[$m];
            $out[] = ($wash && $col === 1 && $x[2] !== null) ? $x[2][$i] : ($x[$col] ?? $x[1])[$i];
        }
        $reply = implode($ar ? "\n" : "\n", $out);
        if (count($materials) >= 2 && $col === 1 && !$wash) {
            $reply .= "\n" . $L('للتمرين: بوليستر أو نايلون مع شوية إيلاستان. ولليوم العادي: القطن.', 'For training: polyester or nylon with some elastane. For an easy day: cotton.');
        }
        if ($col !== 1 || $wash) return $say($reply, null, ['next' => assistant_know_material_next($ar)]);
        // What of ours has it, or that nothing written does.
        $ours = $real ? assistant_know_ours($cat, $real, $ar) : '';
        if ($ours !== '') $reply .= $L("\nوعندنا منها:\n", "\nOur pieces with it:\n") . $ours;
        // …and the ones nothing of ours is written to have.
        $none = array_values(array_filter($real, fn ($m) => assistant_know_ours($cat, [$m], $ar) === ''));
        if ($none) {
            $names = assistant_know_or(array_map(fn ($m) => assistant_know_material_name($m, $ar), $none), $ar);
            $un = assistant_know_unwritten($cat['rows'], $ar, $ph);
            $reply .= "\n" . $L('ما فيه عندنا قطعة مكتوب في صفحتها ' . $names . ' الحين.', 'None of our pieces has ' . $names . ' written on its page right now.') . ($un !== '' ? ' ' . $un : '');
        }
        // Cards only when it was a question about what is on sale.
        $rows = [];
        if ($real && assistant_know_has($t, ['do you have', 'do you sell', 'have you got', 'show', 'any', 'looking for', 'i want', 'i need', 'عندكم', 'عندك', 'تبيعون', 'ابي', 'ابغي', 'ابغى', 'ورني', 'وريني', 'فيه'])) {
            $rows = assistant_know_by_kind(array_values(array_filter($cat['rows'], fn ($p) => (bool) array_intersect(array_keys(assistant_know_piece($p)['mix']), $real))));
        }
        return $say($reply, $rows ? assistant_know_cards($db, $rows, $ar, $skip) : null, ['next' => assistant_know_material_next($ar)]);
    }

    // "what material is best for the gym", «شنو احسن خامه للحر».
    if ($best || $need !== null) {
        $for = $need ?? 'gym';
        $advice = match ($for) {
            'heat', 'sweat', 'swim' => $L('للحر والعرق: بوليستر أو نايلون خفيف ينشف بسرعة، ومع إيلاستان للحركة. القطن يمسك العرق.', 'For heat and sweat: a light polyester or nylon that dries fast, with some elastane to move in. Cotton holds the sweat.'),
            'cold' => $L('للبرد: قماش له وبر من الداخل (فليس) أو سويت شيرت، وفوقه جاكيت.', 'For the cold: a fabric brushed on the inside (fleece) or a sweatshirt, with a jacket over it.'),
            'yoga' => $L('لليوغا: نايلون مع نسبة زينة من الإيلاستان، لأن المرونة أهم شي.', 'For yoga: nylon with a good share of elastane, because stretch matters most.'),
            'home', 'travel', 'abaya', 'modest' => $L('للراحة: القطن ناعم ويتنفس، والنايلون مع الإيلاستان ناعم ويتحرك معك.', 'For comfort: cotton is soft and breathes; nylon with elastane is smooth and moves with you.'),
            default => $L('للتمرين: بوليستر أو نايلون مع شوية إيلاستان. ينشفون بسرعة، والإيلاستان يعطي المرونة. القطن يمسك العرق وينشف ببطء.', 'For training: polyester or nylon with some elastane. Both dry fast, and the elastane gives the stretch. Cotton holds sweat and dries slowly.'),
        };
        $ours = assistant_know_ours($cat, ['polyester', 'nylon', 'elastane'], $ar);
        $n = ASSISTANT_KNOW_NEEDS[$for];
        return $say($advice . ($ours !== '' && $for !== 'cold' ? $L("\nوعندنا:\n", "\nOurs:\n") . $ours : ''), assistant_know_cards($db, assistant_know_pick($cat, $n[1], $n[2], $q, $for === 'sweat'), $ar, $skip));
    }

    // "what is it made of", with nothing named: every line we can speak for, and which piece do you mean.
    $ours = assistant_know_ours($cat, [], $ar);
    if ($ours === '') return null;
    $un = assistant_know_unwritten($cat['rows'], $ar, $ph);
    return $say($L("أي قطعة تقصد؟ هذي الخامات المكتوبة عندنا:\n", "Which piece do you mean? These are the fabrics we have written down:\n") . $ours . ($un !== '' ? "\n" . $un : ''),
                null, ['next' => assistant_know_material_next($ar)]);
}

/**
 * What the pieces of $groups ([name => rows]) are made of, in words, and which of them have the material asked about: [text, [name => true]].
 * Yes and no are said only from what a page says; a piece with nothing written is said to have nothing written.
 */
function assistant_know_fabric_text(array $groups, array $materials, bool $ar, string $ph, bool $looking = false): array
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $i = $ar ? 1 : 0;
    $known = $unknown = $yes = [];
    foreach ($groups as $name => $rows) {
        $x = null;
        foreach ($rows as $p) { $f = assistant_know_piece($p); if ($f['fabric'] !== null) { $x = $f; break; } }
        if ($x === null) { $unknown[] = (string) $name; continue; }
        $known[$name] = $x;
        if ($materials && array_intersect($materials, array_keys($x['mix']))) $yes[$name] = $x;
    }
    $mname = $materials ? assistant_know_material_name($materials[0], $ar) : '';
    $list = fn (array $xs): string => implode("\n", array_map(fn ($n, $x) => '• ' . $n . ': ' . $x['fabric'][$i], array_keys($xs), $xs));
    $not = $unknown ? $L('خامة ' . assistant_faq_list($unknown, true) . ' مو مكتوبة في ' . (count($unknown) > 1 ? 'صفحاتها' : 'صفحتها') . ' للحين. اسألنا على واتساب ' . $ph . ' ونتأكد لك.',
        'The fabric of the ' . assistant_faq_list($unknown, false) . ' is not written on ' . (count($unknown) > 1 ? 'their pages' : 'its page') . ' yet. Ask us on WhatsApp ' . $ph . ' and we will check it for you.') : '';
    if (count($materials) === 1) {
        if ($yes) {
            return [count($yes) === 1
                ? $L('نعم، ', 'Yes, the ') . array_key_first($yes) . ': ' . reset($yes)['fabric'][$i] . '.'
                : $L('نعم، هذي فيها ' . $mname . ":\n", 'Yes, these have ' . $mname . ":\n") . $list($yes), array_fill_keys(array_keys($yes), true)];
        }
        if ($known) {
            $one = (string) array_key_first($known);
            return [(count($known) === 1
                ? $L('لا، ' . $one . ' مو ' . $mname . ': ' . reset($known)['fabric'][1] . '.', 'No, the ' . $one . ' ' . (str_ends_with($one, 's') ? 'are' : 'is') . ' not ' . $mname . ': ' . reset($known)['fabric'][0] . '.')
                : $L('لا، هذي مو ' . $mname . ":\n", 'No, these are not ' . $mname . ":\n") . $list($known)) . ($not !== '' ? "\n" . $not : ''), []];
        }
        // Asked for in a fabric nobody has written: the piece is shown, and that is said.
        return [($looking ? $L('هذا اللي عندنا. ', 'This is what we have. ') : '') . $not, []];
    }
    if (!$known) return [$not, []];
    // The full description when it is one piece, else each one's fabric.
    if (count($known) === 1 && !$unknown) return [assistant_know_about_group((string) array_key_first($known), $groups[array_key_first($known)], $ar), []];
    return [$L("هذي خاماتها:\n", "What they are made of:\n") . $list($known) . ($not !== '' ? "\n" . $not : ''), []];
}

/**
 * An answer about the pieces on the shopper's screen ("is it cotton?", "how do I wash it?", "does it have pockets?", "tell me more"),
 * from their slugs. '' when there is nothing to say. $ask: 'fabric', 'care', 'feature', 'for' or 'about'.
 */
function assistant_know_say(PDO $db, array $cfg, string $ask, array $slugs, string $message, bool $ar): string
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $rows = [];
    foreach (assistant_catalogue($db)['rows'] as $p) if (in_array($p['slug'], $slugs, true)) $rows[$p['slug']] = $p;
    $groups = [];
    foreach ($slugs as $s) if (isset($rows[$s])) $groups[assistant_faq_base_name($rows[$s], $ar)][] = $rows[$s];
    if (!$groups) return '';
    $t = assistant_normalise($message);
    $phone = (string) (assistant_faq_facts($db, $cfg, 'fabric')['phone'] ?? ASSISTANT_DEFAULT_PHONE);
    $ph = $ar ? "\u{200E}" . $phone : $phone;
    if ($ask === 'fabric') return assistant_know_fabric_text($groups, assistant_know_materials($t), $ar, $ph)[0];
    if ($ask === 'about') {
        if (count($groups) === 1) return assistant_know_about_group((string) array_key_first($groups), reset($groups), $ar);
        $out = [];
        foreach ($groups as $name => $g) $out[] = '• ' . $name . ': ' . assistant_know_group_line($g, $ar);
        return $L("هذا المكتوب عنها:\n", "What we have written about them:\n") . implode("\n", $out);
    }
    if ($ask === 'care') {
        $yes = array_keys(array_filter($groups, fn ($g) => assistant_know_piece($g[0])['line'] !== null));
        $no = array_values(array_diff(array_keys($groups), $yes));
        $said = $yes ? $L(assistant_faq_list($yes, true) . ': غسالة بماء بارد، بدون مجفف، وبدون كوي.', assistant_faq_list($yes, false) . ': cold machine wash, do not tumble dry, do not iron.')
            . $L(' اقلبها قبل الغسيل، وابعد عن منعّم الأقمشة لأنه يضعف المرونة.', ' Turn it inside out first, and leave out fabric softener: it weakens the stretch.') : '';
        if ($no) $said = trim($said . "\n" . $L('طريقة غسيل ' . assistant_faq_list($no, true) . ' مو مكتوبة في صفحتها للحين. اسألنا على واتساب ' . $ph . '.', 'How to wash the ' . assistant_faq_list($no, false) . ' is not written on its page yet. Ask us on WhatsApp ' . $ph . '.'));
        return $said;
    }
    if ($ask === 'for') {
        // "can I wear it for running?": what its page says that matters there, and whether it is the kind of piece people wear for it.
        $need = assistant_know_need($t);
        if ($need === null) return '';
        [, $kinds, $prefer] = ASSISTANT_KNOW_NEEDS[$need];
        $out = [];
        foreach (array_slice($groups, 0, 4, true) as $name => $g) {
            $fits = in_array(assistant_know_kind($g[0]), $kinds, true);
            $line = null;
            foreach ($prefer as $f) {
                foreach (assistant_know_piece($g[0])['features'] as $x) if (preg_match(ASSISTANT_KNOW_FEATURES[$f][1], $x[0]) === 1) { $line = $x; break 2; }
            }
            $out[] = $name . ': ' . (!$fits ? $L('مو أول اختيار لهالشي.', 'not the first choice for that.')
                : ($line ? $L('نعم، ومكتوب في صفحتها: ' . $line[1] . '.', 'yes, and the page says: ' . assistant_know_small($line[0]) . '.')
                         : $L('نعم، هالنوع يناسب، بس صفحتها ما فيها تفاصيل أكثر.', 'yes, that kind of piece works, but its page gives no more detail.')));
        }
        return count($out) === 1 ? $out[0] : '• ' . implode("\n• ", $out);
    }
    if ($ask === 'feature') {
        [$strong, $weak] = assistant_know_asked($t, assistant_query($message));
        $asked = $strong ?: $weak;
        if (!$asked) return '';
        [, $pattern, $label] = ASSISTANT_KNOW_FEATURES[$asked[0]];
        $what = $label[$ar ? 1 : 0];
        if ($asked[0] === 'sheer') {
            return $L('ما هو مكتوب في صفحتها إذا القماش يشف عند الانحناء، فما أقدر أوعدك. الألوان الغامقة، والمقاس اللي مو مشدود على الجسم، أقلها شفافية.',
                      'Whether the fabric shows through when you bend is not written on the page, so I cannot promise it. Dark colours, and a size that is not stretched tight, show the least.');
        }
        $has = $not = [];
        foreach ($groups as $name => $g) {
            $hit = null;
            if ($pattern !== null) foreach (assistant_know_piece($g[0])['features'] as $line) if (preg_match($pattern, $line[0]) === 1) { $hit = $line; break; }
            if ($hit) $has[$name] = $hit; else $not[] = (string) $name;
        }
        $check = $L('اسألنا على واتساب ' . $ph . ' ونتأكد لك من القطعة.', 'Ask us on WhatsApp ' . $ph . ' and we will check the piece for you.');
        if (!$has) {
            return (count($not) === 1 ? $L('صفحة ' . $not[0] . ' ما تذكر ' . $what . '، فما أقدر أوعدك. ', 'The page of the ' . $not[0] . ' does not mention ' . $what . ', so I cannot promise that. ')
                : $L('ما فيه صفحة من صفحاتها تذكر ' . $what . '، فما أقدر أوعدك. ', 'None of their pages mentions ' . $what . ', so I cannot promise that. ')) . $check;
        }
        $out = [];
        foreach ($has as $name => $line) $out[] = $name . ': ' . ($ar ? $line[1] : assistant_know_small($line[0]));
        $said = count($out) === 1 ? $L('نعم، ', 'Yes, the ') . $out[0] . '.' : $L("نعم، من صفحاتها:\n• ", "Yes, from their pages:\n• ") . implode("\n• ", $out);
        return $said . ($not ? (count($out) === 1 ? ' ' : "\n") . $L('وصفحة ' . assistant_faq_list($not, true) . ' ما تذكره.', (count($not) > 1 ? 'The pages of the ' : 'The page of the ') . assistant_faq_list($not, false) . (count($not) > 1 ? ' do' : ' does') . ' not mention it.') : '');
    }
    return '';
}

function assistant_know_material_name(string $m, bool $ar): string
{
    static $n = ['cotton' => ['cotton', 'قطن'], 'polyester' => ['polyester', 'بوليستر'], 'nylon' => ['nylon', 'نايلون'], 'elastane' => ['elastane', 'إيلاستان'], 'viscose' => ['viscose', 'فسكوز'], 'modal' => ['modal', 'مودال'],
                 'wool' => ['wool', 'صوف'], 'linen' => ['linen', 'كتان'], 'bamboo' => ['bamboo', 'خيزران'], 'fleece' => ['fleece', 'فليس'], 'mesh' => ['mesh', 'شبك'], 'dryfit' => ['dry-fit', 'دراي فت']];
    return $n[$m][$ar ? 1 : 0];
}

function assistant_know_material_next(bool $ar): array
{
    return $ar ? ['شنو أحسن خامة للتمرين؟', 'ورني شي للجيم'] : ['What material is best for training?', 'Show me something for the gym'];
}

// ------------------------------------------------------------------ features

function assistant_know_feature_answer(PDO $db, array $cat, string $t, array $q, array $asked, ?string $need, bool $ar, int $skip, string $ph, callable $say, callable $L, string $moreLine, string $endLine): ?array
{
    $i = $ar ? 1 : 0;
    $groups = assistant_know_groups($t, $q, $cat, $ar);
    $named = (bool) $groups;
    // "does it have pockets": nothing on the screen and nothing named. The question that finds the piece is asked back.
    $points = assistant_know_has($t, ['it', 'they', 'this', 'that', 'these', 'those', '^هو$', '^هي$', '^هذا$', '^هذي$', 'فيها', 'فيه', '^هل$']);
    if (!$named) {
        foreach ($cat['rows'] as $p) $groups[assistant_faq_base_name($p, $ar)][] = $p;
        if ($q['gender']) $groups = array_filter($groups, fn ($rows) => $rows[0]['_gender'] === null || isset($q['gender'][$rows[0]['_gender']]));
    }
    $f = $asked[0];
    [, $pattern, $label] = ASSISTANT_KNOW_FEATURES[$f];
    $what = $label[$i];
    if ($f === 'pill') {
        // Asked often, and no page says it. What is general about washing is said as general.
        $data = $named ? assistant_know_cards($db, assistant_know_mixed(array_values($groups)), $ar, $skip) : null;
        return $say($L('ما عندنا صفحة تذكر إذا القماش يوبّر مع الغسيل، فما أقدر أوعدك. وبشكل عام: الغسيل بماء بارد والقطعة مقلوبة وبدون منعّم يحافظ على سطح القماش.',
                       'None of our pages says whether a fabric pills after washing, so I cannot promise it. As a general rule, a cold wash, inside out and without fabric softener, keeps the surface of a fabric smooth.'), $data);
    }
    if ($f === 'sheer') {
        $data = $named ? assistant_know_cards($db, assistant_know_mixed(array_values($groups)), $ar, $skip) : null;
        return $say($L('ما عندنا صفحة تذكر إذا القماش يشف عند الانحناء، فما أقدر أوعدك. الألوان الغامقة، والمقاس اللي مو مشدود على الجسم، أقلها شفافية.',
                       'None of our pages says whether a fabric shows through when you bend, so I cannot promise it. Dark colours, and a size that is not stretched tight, show the least.'), $data);
    }
    $has = [];
    if ($pattern !== null) {
        foreach ($groups as $name => $rows) {
            foreach ($rows as $p) {
                foreach (assistant_know_piece($p)['features'] as $line) if (preg_match($pattern, $line[0]) === 1) { $has[$name] = $line; break 2; }
            }
        }
    }
    if ($has) {
        // Every feature asked for, when more than one is: the pieces that have them all come first.
        $rest = array_slice($asked, 1);
        if ($rest) {
            $all = array_filter($has, fn ($line, $name) => !array_filter($rest, fn ($g) => ASSISTANT_KNOW_FEATURES[$g][1] === null
                || !array_filter(assistant_know_piece($groups[$name][0])['features'], fn ($l) => preg_match(ASSISTANT_KNOW_FEATURES[$g][1], $l[0]) === 1)), ARRAY_FILTER_USE_BOTH);
            if ($all) $has = $all;
        }
        $lists = array_map(fn ($rows) => array_values(array_filter($rows, fn ($p) => $p['_in_stock'])) ?: $rows, array_values(array_intersect_key($groups, $has)));
        $data = assistant_know_cards($db, assistant_know_mixed($lists), $ar, $skip);
        if ($skip > 0) return $say($data ? $moreLine : $endLine, $data);
        $yes = $named && assistant_know_has($t, ['is', 'are', 'does', 'do the', 'do they', 'has', 'have', '^هل$', 'فيه', 'فيها', '^ولا$', '^يتنفس', '^تتنفس']) && !assistant_know_has($t, ['do you have', 'have you got', 'عندكم', 'عندك']);
        $out = [];
        foreach ($has as $name => $line) $out[] = '• ' . $name . ': ' . ($ar ? $line[1] : assistant_know_small($line[0]));
        if (count($has) === 1) {
            $name = (string) array_key_first($has);
            $line = $ar ? reset($has)[1] : assistant_know_small(reset($has)[0]);
            return $say($yes ? $L('نعم، مكتوب في صفحة ' . $name . ': ' . $line . '.', 'Yes. The page of the ' . $name . ' says: ' . $line . '.')
                             : $L($name . '، مكتوب في صفحتها: ' . $line . '.', 'The ' . $name . (str_ends_with($name, 's') ? ' have it on their page: ' : ' has it on its page: ') . $line . '.'), $data);
        }
        return $say(($yes ? $L("نعم، هذا المكتوب في صفحاتها:\n", "Yes, from their pages:\n") : $L("هذي اللي مكتوب في صفحاتها:\n", "These have it on their pages:\n")) . implode("\n", array_slice($out, 0, 6)), $data);
    }
    // Written nowhere for the pieces asked about: said, with the pieces, and who can check.
    if (!$named && $points && $pattern === null) {
        return $say($L('أي قطعة تقصد؟ ما فيه صفحة عندنا تذكر ' . $what . '، فاسألنا على واتساب ' . $ph . ' ونتأكد لك من القطعة.',
                       'Which piece do you mean? None of our pages mentions ' . $what . ', so ask us on WhatsApp ' . $ph . ' and we will check the piece for you.'));
    }
    if (!$named && $pattern !== null) return null;
    $data = $named ? assistant_know_cards($db, assistant_know_mixed(array_values($groups)), $ar, $skip) : null;
    if ($skip > 0) return $say($data ? $moreLine : $endLine, $data);
    $names = array_keys($groups);
    $reply = $named && count($names) === 1
        ? $L('صفحة ' . $names[0] . ' ما تذكر ' . $what . '، فما أقدر أوعدك. ', 'The page of the ' . $names[0] . ' does not mention ' . $what . ', so I cannot promise that. ')
        : $L('ما فيه صفحة من صفحاتها تذكر ' . $what . '، فما أقدر أوعدك. ', 'None of their pages mentions ' . $what . ', so I cannot promise that. ');
    if (!$named) $reply = $L('ما فيه قطعة عندنا مكتوب في صفحتها ' . $what . '. ', 'None of our pieces mentions ' . $what . ' on its page. ');
    // Another kind of piece does have it: named, so the question still ends somewhere.
    $else = [];
    if ($named && $pattern !== null) {
        foreach ($cat['rows'] as $p) {
            if (!$p['_in_stock'] || ($q['gender'] && $p['_gender'] !== null && !isset($q['gender'][$p['_gender']]))) continue;
            foreach (assistant_know_piece($p)['features'] as $line) if (preg_match($pattern, $line[0]) === 1) { $else[assistant_faq_base_name($p, $ar)] = true; break; }
        }
    }
    if ($else) $reply .= $L('القطع اللي صفحتها تذكره: ' . assistant_faq_list(array_slice(array_keys($else), 0, 4), true) . '. ', 'These do: ' . assistant_faq_list(array_slice(array_keys($else), 0, 4), false) . '. ');
    return $say($reply . $L('اسألنا على واتساب ' . $ph . ' ونتأكد لك من القطعة.', 'Ask us on WhatsApp ' . $ph . ' and we will check the piece for you.'), $data);
}

// ------------------------------------------------------------------ sets, and what goes with what

/** Pieces of one line in one colour, two or more kinds of them in stock: [['line', 'colour', 'rows'], ...], the fullest first. */
function assistant_know_sets(array $cat, array $q, ?string $need): array
{
    $by = [];
    foreach ($cat['rows'] as $p) {
        if (!$p['_in_stock']) continue;
        if ($q['colour'] && !array_intersect_key($p['_colour'], $q['colour'])) continue;
        if ($q['size'] !== null && !in_array($q['size'], $p['_sizes'], true)) continue;
        if ($q['gender'] && $p['_gender'] !== null && !isset($q['gender'][$p['_gender']])) continue;
        if (($kind = assistant_know_kind($p)) === null) continue;
        $line = assistant_know_piece($p)['line'];
        if ($line === null) {
            // Any other line: the name without its garment ("Naples Leggings" and "Naples Sports Bra" are Naples).
            $line = trim((string) preg_replace('/\b(?:sweatshirt|hoodie|jacket|leggings?|shorts?|pants|sports bra|bra|tank|vest|t-?shirt|top|cap|backpack|bag|phone strap|strap)\b/i', '', assistant_faq_base_name($p, false)));
            if ($line === '') continue;
        }
        $colour = mb_strtolower(assistant_faq_colour_name($p, false));
        if ($colour === '') continue;
        $by[$line . '|' . $colour][$kind] ??= $p;
    }
    $sets = [];
    foreach ($by as $key => $kinds) {
        if (count($kinds) < 2) continue;
        if ($q['type'] && count(array_intersect_key($kinds, $q['type'])) < min(2, count($q['type']))) continue;
        uksort($kinds, fn ($a, $b) => array_search($a, ['top', 'bra', 'tshirt', 'tank', 'legging', 'short', 'pant', 'jacket', 'sweat'], true) <=> array_search($b, ['top', 'bra', 'tshirt', 'tank', 'legging', 'short', 'pant', 'jacket', 'sweat'], true));
        $rows = array_values($kinds);
        $sum = array_sum(array_column($rows, '_fils'));
        if (($q['max'] !== null && $sum > $q['max']) || ($q['min'] !== null && $sum < $q['min'])) continue;
        [$line] = explode('|', $key);
        $sets[] = ['line' => assistant_know_ahed()['lines'][$line]['name'] ?? [$line, trim(explode(' ', $line)[0])], 'colour' => [assistant_faq_colour_name($rows[0], false), assistant_faq_colour_name($rows[0], true)], 'rows' => $rows];
    }
    $sum = fn (array $s): int => (int) array_sum(array_column($s['rows'], '_fils'));
    usort($sets, fn ($a, $b) => $q['cheap'] ? $sum($a) <=> $sum($b) : [count($b['rows']), $sum($a)] <=> [count($a['rows']), $sum($b)]);
    return $sets;
}

function assistant_know_sets_answer(PDO $db, array $sets, array $q, bool $ar, int $skip, callable $say, callable $L, string $moreLine, string $endLine): array
{
    $rows = array_merge(...array_column($sets, 'rows'));
    // A page of cards ends with a set, never in the middle of one.
    $data = null;
    $at = 0;
    foreach ($sets as $n => $s) {
        if ($at >= $skip) {
            $page = $s['rows'];
            if (isset($sets[$n + 1]) && count($page) + count($sets[$n + 1]['rows']) <= ASSISTANT_KNOW_CARDS) $page = array_merge($page, $sets[$n + 1]['rows']);
            $page = array_slice($page, 0, ASSISTANT_KNOW_CARDS);
            $data = assistant_products_payload($db, $page, $ar);
            $data['more'] = max(0, count($rows) - $at - count($page));
            break;
        }
        $at += count($s['rows']);
    }
    if ($skip > 0) return $say($data ? $moreLine : $endLine, $data);
    $i = $ar ? 1 : 0;
    $out = [];
    foreach (array_slice($sets, 0, 5) as $s) {
        $kinds = assistant_faq_list(array_map(fn ($p) => assistant_know_name((string) assistant_know_kind($p), $ar, false), $s['rows']), $ar);
        $sum = assistant_faq_kwd(array_sum(array_column($s['rows'], '_fils')), $ar) . ($ar ? ' د.ك' : ' KWD');
        $out[] = '• ' . $s['line'][$i] . ($ar ? '، ' : ', ') . ($ar ? $s['colour'][1] : mb_strtolower($s['colour'][0])) . ': ' . $kinds . $L('، مجموعها ', ', ') . $sum . $L('', ' together');
    }
    $rest = count($sets) - count($out);
    return $say($L("نفس الخط ونفس اللون، فتطلع طقم:\n", "One line in one colour, so they make a set:\n") . implode("\n", $out)
        . ($rest > 0 ? $L("\nوغيرها " . assistant_faq_digits((string) $rest, true) . '.', "\nAnd " . $rest . ' more.') : '')
        . $L("\nكل قطعة تنباع بروحها، فتقدر تاخذ مقاس مختلف لكل وحدة.", "\nEach piece is sold on its own, so you can take a different size in each."), $data);
}

/** What to wear with a piece, or with a colour. */
function assistant_know_with(PDO $db, array $cat, string $t, array $q, bool $ar, int $skip, callable $say, callable $L, string $moreLine, string $endLine): ?array
{
    static $goes = ['black' => ['grey', 'red', 'white', 'green'], 'navy' => ['grey', 'black', 'white', 'brown'], 'grey' => ['black', 'navy', 'purple', 'red'], 'green' => ['black', 'brown', 'grey'], 'brown' => ['black', 'green', 'grey'],
                    'red' => ['black', 'grey', 'navy'], 'purple' => ['black', 'grey'], 'white' => ['navy', 'black', 'grey'], 'blue' => ['grey', 'black', 'white'], 'pink' => ['black', 'grey', 'white'], 'beige' => ['black', 'navy', 'brown']];
    static $names = ['black' => ['black', 'الأسود'], 'navy' => ['navy', 'الكحلي'], 'grey' => ['grey', 'الرمادي'], 'green' => ['army green', 'الأخضر العسكري'], 'brown' => ['brown', 'البني'], 'red' => ['cherry red', 'الأحمر الكرزي'],
                     'purple' => ['purple', 'البنفسجي'], 'white' => ['white', 'الأبيض'], 'blue' => ['blue', 'الأزرق'], 'pink' => ['pink', 'الوردي'], 'beige' => ['beige', 'البيج']];
    static $pairs = ['legging' => ['top', 'jacket', 'bra', 'tshirt', 'sweat', 'tank'], 'short' => ['tshirt', 'tank', 'top', 'sweat', 'jacket'], 'pant' => ['tshirt', 'top', 'sweat', 'jacket', 'tank'], 'top' => ['legging', 'jacket', 'short', 'pant'],
                     'bra' => ['legging', 'jacket', 'short'], 'tshirt' => ['short', 'legging', 'pant', 'sweat', 'jacket', 'cap'], 'tank' => ['short', 'pant', 'legging', 'sweat', 'jacket', 'cap'], 'jacket' => ['legging', 'top', 'tshirt', 'short', 'pant'],
                     'sweat' => ['short', 'legging', 'pant', 'tshirt', 'cap'], 'cap' => ['tshirt', 'tank', 'short', 'sweat']];
    $colour = $q['colour'] ? (string) array_key_first($q['colour']) : null;
    $groups = $q['type'] || assistant_know_lines_named($t, $q, $cat) ? assistant_know_groups($t, $q, $cat, $ar) : [];
    if (!$groups && $colour === null) return null;                 // "what goes with it": which piece is asked back by the old rule
    $mine = $groups ? array_merge(...array_values($groups)) : [];
    $kinds = assistant_know_unique(array_map(fn ($p) => (string) assistant_know_kind($p), $mine));
    $women = $mine && !array_filter($mine, fn ($p) => $p['_gender'] === 'men') && array_filter($mine, fn ($p) => $p['_gender'] === 'women');
    $men = $mine && !array_filter($mine, fn ($p) => $p['_gender'] === 'women') && array_filter($mine, fn ($p) => $p['_gender'] === 'men');
    $want = $kinds ? array_values(array_diff($pairs[$kinds[0]] ?? ['top', 'legging', 'tshirt', 'short', 'jacket'], $kinds)) : ['legging', 'top', 'jacket', 'tshirt', 'short', 'sweat'];
    $leans = assistant_know_leans($cat);
    $line = $mine ? assistant_know_piece($mine[0])['line'] : null;
    $nice = $colour !== null ? ($goes[$colour] ?? []) : [];
    $score = function (array $p) use ($colour, $nice, $line): int {
        $s = 0;
        if ($colour !== null && isset($p['_colour'][$colour])) $s += 10;
        elseif ($nice && array_intersect_key($p['_colour'], array_flip($nice))) $s += 6 - (int) array_search(array_key_first(array_intersect_key(array_flip($nice), $p['_colour'])), $nice, true);
        if ($line !== null && assistant_know_piece($p)['line'] === $line) $s += 4;
        return $s;
    };
    $lists = [];
    foreach ($want as $k) {
        $rows = array_values(array_filter($cat['rows'], function ($p) use ($k, $women, $men, $leans, $q) {
            if (!$p['_in_stock'] || assistant_know_kind($p) !== $k) return false;
            if ($q['size'] !== null && $p['_sizes'] && !in_array($q['size'], $p['_sizes'], true)) return false;
            $g = $p['_gender'] ?? ($leans[$p['brand_slug'] ?? ''] ?? null);
            return !(($women && $g === 'men') || ($men && $g === 'women'));
        }));
        usort($rows, fn ($a, $b) => [$score($b), $a['name_en']] <=> [$score($a), $b['name_en']]);
        if ($rows) $lists[] = $rows;
    }
    // With a colour alone, only pieces in it or in one that goes with it.
    $rows = array_values(array_filter(assistant_know_mixed($lists), fn ($p) => $colour === null || $score($p) >= 4));
    if (!$rows) $rows = assistant_know_mixed($lists);
    $data = assistant_know_cards($db, $rows, $ar, $skip);
    if (!$data) return $skip > 0 ? $say($endLine) : null;
    if ($skip > 0) return $say($moreLine, $data);
    $i = $ar ? 1 : 0;
    $in = [];
    foreach ($rows as $p) foreach (array_keys($p['_colour']) as $c) $in[$c] = true;
    $also = array_slice(array_values(array_filter($nice, fn ($c) => isset($in[$c]) && isset($names[$c]))), 0, 2);
    $and = $also ? assistant_know_or(array_map(fn ($c) => $names[$c][$i], $also), $ar) : '';
    if ($kinds) {
        $what = assistant_know_name($kinds[0], $ar, true);
        $a = fn (string $n): string => $ar || str_ends_with($n, 's') ? $n : 'a ' . $n;
        $with = assistant_know_or(array_map(fn ($k) => $a(assistant_know_name($k, $ar, false)), array_slice(array_values(array_unique(array_map(fn ($p) => (string) assistant_know_kind($p), $rows))), 0, 3)), $ar);
        $same = $colour !== null && array_filter(array_slice($rows, 0, ASSISTANT_KNOW_CARDS), fn ($p) => isset($p['_colour'][$colour]));
        $reply = $L('مع ' . ($colour !== null && isset($names[$colour]) ? 'ال' . $what . ' ' . $names[$colour][1] : 'ال' . $what) . ': ' . $with . '. ',
                    'With ' . ($colour !== null && isset($names[$colour]) ? $names[$colour][0] . ' ' : 'the ') . $what . ': ' . $with . '. ');
        if ($same) $reply .= $L('نفس اللون يطلع طقم' . ($and !== '' ? '، و' . $and . ' يعطي تباين حلو' : '') . '.', 'The same colour makes a set' . ($and !== '' ? ', and ' . $and . ' is an easy contrast' : '') . '.');
        elseif ($and !== '') $reply .= $L('ومن الألوان ' . $and . '.', 'For the colour, ' . $and . ' is an easy match.');
        return $say(trim($reply), $data);
    }
    return $say($L('مع ' . ($names[$colour][1] ?? 'هاللون') . ' يمشي ' . ($and !== '' ? $and : 'الأسود أو الرمادي') . '، وأسهل شي نفس اللون من فوق وتحت:',
                   ($names[$colour] ?? null ? ucfirst($names[$colour][0]) : 'That colour') . ' goes well with ' . ($and !== '' ? $and : 'black or grey') . ', and the easiest match is the same colour from top to bottom:'), $data);
}

// ------------------------------------------------------------------ needs and gifts

function assistant_know_need_answer(PDO $db, array $cat, string $need, array $q, bool $ar, int $skip, bool $again, callable $say, callable $L, string $moreLine, string $endLine): ?array
{
    [, $kinds, $prefer, $text] = ASSISTANT_KNOW_NEEDS[$need];
    $rows = assistant_know_pick($cat, $kinds, $prefer, $q, $need === 'sweat');
    $data = assistant_know_cards($db, $rows, $ar, $skip);
    if ($skip > 0) return $say($data ? $moreLine : $endLine, $data);
    $line = $text[$ar ? 1 : 0];
    if (!$data) return in_array($need, ['swim', 'cycle', 'abaya'], true) ? $say(preg_replace('/(?<=\.).*$/su', '', $line) ?? $line) : null;
    $page = array_slice($rows, 0, ASSISTANT_KNOW_CARDS);
    if ($again) return $say(assistant_know_again($page, $ar) . assistant_know_why($page, $prefer, $ar), $data);
    if ($need === 'swim') return $say($line . $L('. هني: ', '. Here: ') . assistant_know_kinds_text($page, $ar) . '.', $data, ['missed' => true]);
    // Asked for loose pieces: how loose one sits is on no page, and that is said rather than promised.
    $fit = !empty($q['loose']) && $need !== 'modest' ? $L(' وسع كل قطعة تشوفه في صورها، لأنه مو مكتوب في صفحتها.', ' How loose each one sits is best seen in its photos: it is not written on its page.') : '';
    return $say($line . $L('. هني: ', '. Here: ') . assistant_know_kinds_text($page, $ar) . '.' . $fit . assistant_know_why($page, $prefer, $ar), $data);
}

function assistant_know_gift(PDO $db, array $cfg, array $cat, array $q, ?string $need, bool $ar, int $skip, bool $again, callable $say, callable $L, string $moreLine, string $endLine): ?array
{
    $kinds = $need !== null ? ASSISTANT_KNOW_NEEDS[$need][1] : ['jacket', 'sweat', 'tshirt', 'legging', 'top', 'cap', 'short', 'tank'];
    // For him: what a man can wear, and the cap, which has no size to guess.
    if (isset($q['gender']['men']) && !isset($q['gender']['women'])) $kinds = ['sweat', 'tshirt', 'cap', 'tank', 'short', 'jacket'];
    $rows = assistant_know_pick($cat, $kinds, ['soft'], $q);
    $data = assistant_know_cards($db, $rows, $ar, $skip);
    if ($skip > 0) return $say($data ? $moreLine : $endLine, $data);
    if (!$data) return null;
    if ($again) return $say(assistant_know_again(array_slice($rows, 0, ASSISTANT_KNOW_CARDS), $ar), $data);
    $one = array_values(array_filter($rows, fn ($p) => (int) $p['nvar'] === 0 || $p['_sizes'] === ['ONE']));
    $one = array_values(array_filter($one, fn ($p) => in_array(assistant_know_kind($p), ['cap', 'bag', 'strap'], true)));
    $r = is_array($cfg['_returns'] ?? null) ? $cfg['_returns'] : [];
    $days = (int) ($r['window_days'] ?? 0);
    $exchange = ($r['allow_exchange'] ?? null) === true;
    $reply = $L('للهدية: ' . (isset($q['gender']['women']) ? 'جاكيت أو طقم من نفس اللون يعجب كثير' : 'قطعة يلبسها كل يوم أسهل اختيار') . '.',
                'For a gift: ' . (isset($q['gender']['women']) ? 'a jacket, or a set in one colour, is an easy choice' : 'a piece that can be worn every day is an easy choice') . '.');
    if ($need !== null && !in_array($need, ['swim', 'cycle', 'abaya', 'sweat', 'modest'], true)) $reply .= ' ' . ASSISTANT_KNOW_NEEDS[$need][3][$ar ? 1 : 0] . '.';
    if ($one) $reply .= $L(' وإذا ما تعرف المقاس، ' . assistant_faq_base_name($one[0], true) . ' مقاسه واحد.', ' If you do not know the size, the ' . assistant_faq_base_name($one[0], false) . ' is one size.');
    if ($exchange && $days > 0) $reply .= $L(' وإذا المقاس ما ناسب، تقدر تطلب استبدال القطعة خلال ' . assistant_faq_days($days, true) . ' من الاستلام، وهي غير ملبوسة وبطاقاتها عليها.',
                                             ' If the size is wrong, you can ask to exchange the piece within ' . assistant_faq_days($days, false) . ' of delivery, unworn and with its tags.');
    return $say($reply, $data);
}

/**
 * A PIECE NAMED BESIDE ANOTHER QUESTION: [reply, cards], or null when the message names none.
 *
 * «ابي جاكيت ديفاين بس خايف ما اقدر ارجعه» got the returns rule and no jacket; "do the Sculpt leggings run small?" got the fit
 * advice and no leggings; «مقاس الكاب واحد ولا في مقاسات؟» got the size-guide sentence while the cap's own row says ONE. The
 * answer that was given stands. Under it come the pieces that were named, and for a question about size: which of their sizes
 * are in stock, and what their page says about how they sit.
 *
 * A piece is named by its line, its brand or a word of its own name; a kind alone ("can I return a jacket?") names one only
 * when the shop has a single piece of that kind (the cap, the sweatshirt).
 */
function assistant_know_beside(PDO $db, array $cfg, string $message, string $intent, ?string $topic, string $reply, bool $ar): ?array
{
    if (!in_array($intent, ['returns', 'delivery', 'payment', 'sizes'], true)
        && !($intent === 'info' && in_array($topic, ['authentic', 'warranty', 'quality', 'colour_photo', 'gift_wrap', 'is_new'], true))) return null;
    if (in_array($topic, ['size_kids', 'size_range', 'size_labels', 'size_which', 'ship_abroad', 'refund_info', 'secret_typed', 'guard'], true)) return null;
    if (assistant_find_track($message) !== null || assistant_find_phone($message) !== null || str_contains($message, 'removed]')) return null;
    $t = assistant_normalise($message);
    $q = assistant_query($message);
    if ($q['unstocked']) return null;
    $cat = assistant_catalogue($db);
    if (!$cat['rows']) return null;
    $lines = assistant_know_lines_named($t, $q, $cat);
    $brands = assistant_know_brands_named($t, $q, $cat);
    // "define "free delivery" for me", "sculpt my body": the English names of two lines are verbs as well. Where
    // assistant_know_lines_named() did not take the word for the line, it names no piece here either.
    if (!$lines) $q['free'] = array_values(array_diff($q['free'], ['define', 'sculpt']));
    $words = array_filter($q['free'], fn ($w) => isset($cat['lines'][$w]));
    if (!$q['type'] && !$lines && !$brands && !$words) return null;
    $groups = assistant_know_groups($t, $q, $cat, $ar);
    if (!$groups || count($groups) > 3) return null;
    if (!$lines && !$brands && !$words && count($groups) !== 1) return null;
    $rows = assistant_know_by_kind(array_merge(...array_values($groups)));
    $data = assistant_know_cards($db, $rows, $ar);
    if (!$data) return null;
    // A piece that has no sizes to choose (the cap): that is the whole answer to a question about its size.
    $one = array_filter($data['items'], fn ($p) => $p['in_stock'] && (!$p['has_sizes'] || $p['sizes'] === ['ONE']));
    if ($intent === 'sizes' && $topic === null && count($groups) === 1 && count($one) === count($data['items'])) {
        $name = assistant_faq_base_name($rows[0], $ar);
        return [$ar ? $name . ' مقاسه واحد (ONE)، ومتوفر الحين.' : 'The ' . $name . ' comes in one size (ONE), and it is in stock.', $data];
    }
    if ($intent === 'sizes' && count($groups) === 1 && $topic !== 'size_length') {
        $said = [];
        foreach (assistant_know_piece($rows[0])['features'] as $line) {
            if (preg_match('/second-skin|sculpting cut|high waist|contour|loose|relaxed|oversize|slim/i', $line[0]) === 1) $said[] = $ar ? $line[1] : assistant_know_small($line[0]);
        }
        if ($said) $reply .= "\n\n" . ($ar ? 'مكتوب في صفحتها: ' : 'Its page says: ') . implode($ar ? '؛ ' : '; ', $said) . '.';
        $sizes = function_exists('assistant_mind_say') ? assistant_mind_say('sizes', $data['items'], $ar) : '';
        if ($sizes !== '') $reply .= "\n\n" . $sizes;
    }
    return [$reply, $data];
}

/** A kind of garment the shop has none of right now: said, with what there is. Null when that is not the case. */
function assistant_know_none_of(PDO $db, string $message, bool $ar): ?array
{
    $q = assistant_query($message);
    if (!$q['type'] || $q['unstocked']) return null;
    $cat = assistant_catalogue($db);
    foreach ($cat['rows'] as $p) if (array_intersect_key($p['_type'], $q['type'])) return null;
    $kind = array_key_first(array_intersect_key(ASSISTANT_KNOW_KINDS, $q['type']));
    if ($kind === null || !$cat['rows']) return null;
    $name = assistant_know_name($kind, $ar, true);
    $have = assistant_know_kinds_text($cat['rows'], $ar);
    $t = assistant_normalise($message);
    $need = assistant_know_need($t);
    $rows = $need !== null ? assistant_know_pick($cat, ASSISTANT_KNOW_NEEDS[$need][1], ASSISTANT_KNOW_NEEDS[$need][2], ['type' => []] + $q) : [];
    assistant_know_last('none_of');
    return [$ar ? 'ما عندنا ' . $name . ' الحين. الموجود: ' . $have . '.' . ($rows ? ' وهذي أقرب شي للي تبيه:' : '')
                : 'We have no ' . $name . ' right now. What we have: ' . $have . '.' . ($rows ? ' These come closest to what you are after:' : ''),
            $rows ? assistant_know_cards($db, $rows, $ar) : null];
}
