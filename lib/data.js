// Static reference data: the 58 wilayas and the trade categories we match on.

export const WILAYAS = [
  ["01","أدرار"],["02","الشلف"],["03","الأغواط"],["04","أم البواقي"],["05","باتنة"],
  ["06","بجاية"],["07","بسكرة"],["08","بشار"],["09","البليدة"],["10","البويرة"],
  ["11","تمنراست"],["12","تبسة"],["13","تلمسان"],["14","تيارت"],["15","تيزي وزو"],
  ["16","الجزائر العاصمة"],["17","الجلفة"],["18","جيجل"],["19","سطيف"],["20","سعيدة"],
  ["21","سكيكدة"],["22","سيدي بلعباس"],["23","عنابة"],["24","قالمة"],["25","قسنطينة"],
  ["26","المدية"],["27","مستغانم"],["28","المسيلة"],["29","معسكر"],["30","ورقلة"],
  ["31","وهران"],["32","البيض"],["33","إليزي"],["34","برج بوعريريج"],["35","بومرداس"],
  ["36","الطارف"],["37","تندوف"],["38","تيسمسيلت"],["39","الوادي"],["40","خنشلة"],
  ["41","سوق أهراس"],["42","تيبازة"],["43","ميلة"],["44","عين الدفلى"],["45","النعامة"],
  ["46","عين تموشنت"],["47","غرداية"],["48","غليزان"],["49","تيميمون"],["50","برج باجي مختار"],
  ["51","أولاد جلال"],["52","بني عباس"],["53","عين صالح"],["54","عين قزام"],["55","تقرت"],
  ["56","جانت"],["57","المغير"],["58","المنيعة"]
].map(([code, ar]) => ({ code, ar }));

// Latin / French spellings used by job boards, mapped to the wilaya code.
export const WILAYA_ALIASES = {
  "16": ["alger","algiers","الجزائر"],
  "31": ["oran","وهران"],
  "25": ["constantine","قسنطينة"],
  "23": ["annaba","عنابة"],
  "19": ["setif","سطيف"],
  "05": ["batna","باتنة"],
  "06": ["bejaia","بجاية"],
  "15": ["tizi ouzou","تيزي وزو"],
  "09": ["blida","البليدة"],
  "35": ["boumerdes","بومرداس"],
  "13": ["tlemcen","تلمسان"],
  "27": ["mostaganem","مستغانم"],
  "30": ["ouargla","ورقلة"],
  "47": ["ghardaia","غرداية"],
  "07": ["biskra","بسكرة"],
  "17": ["djelfa","الجلفة"],
  "28": ["m'sila","msila","المسيلة"],
  "22": ["sidi bel abbes","سيدي بلعباس"],
  "21": ["skikda","سكيكدة"],
  "18": ["jijel","جيجل"],
  "24": ["guelma","قالمة"],
  "12": ["tebessa","تبسة"],
  "04": ["oum el bouaghi","أم البواقي"],
  "34": ["bordj bou arreridj","برج بوعريريج"],
  "44": ["ain defla","عين الدفلى"],
  "48": ["relizane","غليزان"],
  "14": ["tiaret","تيارت"],
  "29": ["mascara","معسكر"],
  "20": ["saida","سعيدة"],
  "39": ["el oued","الوادي"],
  "32": ["el bayadh","البيض"],
  "03": ["laghouat","الأغواط"],
  "02": ["chlef","الشلف"],
  "26": ["medea","المدية"],
  "42": ["tipaza","تيبازة"],
  "43": ["mila","ميلة"],
  "41": ["souk ahras","سوق أهراس"],
  "40": ["khenchela","خنشلة"],
  "36": ["el tarf","الطارف"],
  "38": ["tissemsilt","تيسمسيلت"],
  "45": ["naama","النعامة"],
  "46": ["ain temouchent","عين تموشنت"],
  "11": ["tamanrasset","تمنراست"],
  "08": ["bechar","بشار"],
  "37": ["tindouf","تندوف"],
  "33": ["illizi","إليزي"],
  "10": ["bouira","البويرة"],
  "01": ["adrar","أدرار"],
  "55": ["touggourt","تقرت"],
  "58": ["el meniaa","المنيعة"],
  "51": ["ouled djellal","أولاد جلال"],
  "52": ["beni abbes","بني عباس"],
  "53": ["in salah","عين صالح"],
  "49": ["timimoun","تيميمون"]
};

export const SPECIALTIES = [
  { id: "all", ar: "كل التخصصات", icon: "🎯", keys: [] },
  { id: "admin", ar: "إدارة وسكرتارية", icon: "🗂️", keys: ["سكرتير","سكرتارية","ادارة","إدارة","استقبال","secrétaire","secretaire","assistant administratif","administration","عون اداري","كاتب"] },
  { id: "accounting", ar: "محاسبة ومالية", icon: "🧮", keys: ["محاسب","محاسبة","مالية","comptable","comptabilité","comptabilite","finance","financier","أمين صندوق","caisse"] },
  { id: "it", ar: "إعلام آلي وتقنية", icon: "💻", keys: ["اعلام الي","إعلام آلي","معلوماتية","informatique","développeur","developpeur","web","réseau","reseau","technicien informatique","programmeur","data","helpdesk","logiciel"] },
  { id: "teaching", ar: "تعليم وتدريس", icon: "📚", keys: ["استاذ","أستاذ","معلم","تعليم","enseignant","professeur","formateur","تدريس","استاذة","معلمة"] },
  { id: "health", ar: "صحة وطب", icon: "🩺", keys: ["ممرض","ممرضة","طبيب","طبيبة","صيدلي","صيدلية","infirmier","infirmière","infirmiere","médecin","medecin","pharmacien","aide-soignant","santé","sante","مخبري"] },
  { id: "construction", ar: "بناء وأشغال", icon: "🧱", keys: ["بناء","عامل بناء","حديد","خرسانة","maçon","macon","chantier","btp","construction","ciment","بناية","مقاول"] },
  { id: "electricity", ar: "كهرباء وسباكة", icon: "🔧", keys: ["كهربائي","كهرباء","سباك","سباكة","électricien","electricien","plombier","اليكترو","صيانة صناعية"] },
  { id: "driving", ar: "سياقة ونقل", icon: "🚚", keys: ["سائق","سياقة","شوفور","chauffeur","conducteur","livreur","توصيل","camion","شاحنة"] },
  { id: "security", ar: "أمن وحراسة", icon: "🛡️", keys: ["حارس","حراسة","امن","أمن","sécurité","securite","agent de sécurité","gardien","مراقب"] },
  { id: "sales", ar: "بيع وتجارة", icon: "🛒", keys: ["بائع","بياعة","بيع","vendeur","vendeuse","commercial","caissier","كاشير","ممثل تجاري","تجارة"] },
  { id: "cooking", ar: "طبخ ومطاعم", icon: "👨‍🍳", keys: ["طباخ","طبخ","cuisinier","cuisine","restaurant","مطعم","حلويات","pâtissier","patissier","غسيل اواني","مقهى"] },
  { id: "farming", ar: "فلاحة وتربية", icon: "🌾", keys: ["فلاح","فلاحة","زراعة","agriculture","agricole","تربية","دواجن","بيطري","بستان"] },
  { id: "cleaning", ar: "نظافة وصيانة", icon: "🧹", keys: ["نظافة","عامل نظافة","femme de ménage","nettoyage","entretien","صيانة","حدائق"] },
  { id: "engineering", ar: "هندسة وتقني سامي", icon: "📐", keys: ["مهندس","هندسة","ingénieur","ingenieur","تقني سامي","technicien supérieur","technicien superieur","معماري"] },
  { id: "law", ar: "قانون ومحاماة", icon: "⚖️", keys: ["محامي","محاماة","قانون","avocat","juriste","notaire","موثق"] },
  { id: "hr", ar: "موارد بشرية", icon: "🤝", keys: ["موارد بشرية","توظيف","recrutement","ressources humaines","rh","gestion des ressources"] },
  { id: "other", ar: "تخصص آخر", icon: "✨", keys: [] }
];

export const LEVELS = [
  { id: "none", ar: "ما يهمش المستوى" },
  { id: "primary", ar: "ابتدائي" },
  { id: "middle", ar: "متوسط" },
  { id: "secondary", ar: "ثانوي / بكالوريا" },
  { id: "vocational", ar: "تكوين مهني" },
  { id: "university", ar: "جامعي (ليسانس)" },
  { id: "postgrad", ar: "دراسات عليا (ماستر/دكتوراه)" }
];

export const LEVEL_RANK = { none: 0, primary: 1, middle: 2, secondary: 3, vocational: 3, university: 4, postgrad: 5 };

export const LEVEL_HINTS = [
  { level: "middle", words: ["شهادة التعليم المتوسط","bem","التعليم المتوسط"] },
  { level: "secondary", words: ["بكالوريا","baccalauréat","baccalaureat","bac "] },
  { level: "vocational", words: ["تكوين مهني","formation professionnelle","cap ","bts"] },
  { level: "university", words: ["ليسانس","licence","جامعي","جامعة","شهادة جامعية"] },
  { level: "postgrad", words: ["ماستر","master","دكتوراه","doctorat","magister"] }
];

export function wilayaByCode(code) {
  return WILAYAS.find(w => w.code === code) || null;
}
