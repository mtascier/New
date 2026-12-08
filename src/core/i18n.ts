export type Lang = 'tr' | 'en';

const tr: Record<string, string> = {
  'need.water': 'Su',
  'need.food': 'Yemek',
  'need.warmth': 'Sıcaklık',
  'need.health': 'Sağlık',

  'item.water': 'Temiz su',
  'item.dirty_water': 'Kirli su',
  'item.canned': 'Konserve',
  'item.snack': 'Atıştırmalık',
  'item.medkit': 'İlk yardım',
  'item.pills': 'İlaç',
  'item.wood': 'Odun',
  'item.cloth': 'Kumaş',
  'item.scrap': 'Hurda',

  'build.campfire': 'Kamp ateşi',
  'build.collector': 'Yağmur toplayıcı',
  'build.shelter': 'Barınak',

  'loot.house': 'Ev',
  'loot.shop': 'Market',
  'loot.pharmacy': 'Eczane',
  'loot.garage': 'Garaj',
  'loot.clinic': 'Sağlık ocağı',
  'loot.car': 'Araba',
  'loot.dumpster': 'Çöp konteyneri',
  'loot.crate': 'Sandık',
  'loot.tree': 'Ağaç',

  'prof.nurse': 'Hemşire',
  'prof.mechanic': 'Tamirci',
  'prof.cook': 'Aşçı',
  'prof.courier': 'Kurye',

  'country.tr': 'Türkiye',
  'country.de': 'Almanya',
  'country.br': 'Brezilya',
  'country.ca': 'Kanada',
  'country.es': 'İspanya',
  'country.jp': 'Japonya',
  'country.mx': 'Meksika',
  'country.gb': 'Birleşik Krallık',

  'weather.clear': 'Açık',
  'weather.cloudy': 'Bulutlu',
  'weather.rain': 'Yağmur',

  'ui.day': 'Gün {n}',
  'ui.inventory': 'Çanta',
  'ui.build': 'İnşa',
  'ui.menu': 'Menü',
  'ui.close': 'Kapat',
  'ui.empty': 'Çanta boş.',
  'ui.language': 'Language: English',
  'ui.newWorld': 'Yeni dünya',
  'ui.confirmReset': 'Bu dünya tamamen silinecek. Emin misin?',
  'ui.soundOn': 'Ses: açık',
  'ui.soundOff': 'Ses: kapalı',
  'ui.loading': 'Dünya kuruluyor…',
  'ui.yes': 'Evet',
  'ui.no': 'Vazgeç',
  'ui.continue': 'Devam',
  'ui.start': 'Başla',
  'ui.age': '{n} yaş',

  'act.search': 'Aranıyor…',
  'act.chop': 'Odun kesiliyor…',
  'act.fill': 'Su dolduruluyor…',
  'act.boil': 'Kaynatılıyor…',
  'act.rest': 'Dinleniyor…',
  'act.boilOpt': 'Suyu kaynat',
  'act.refuelOpt': 'Odun ekle',
  'act.lightOpt': 'Ateşi yak',
  'act.collectOpt': 'Suyu al',
  'act.restOpt': '4 saat dinlen',

  'toast.nothing': 'İşe yarar bir şey yok.',
  'toast.factory': 'Keskin bir kimyasal koku. Şimdilik yaklaşma.',
  'toast.checkpoint': 'Asker: "Geri dön. Karantina."',
  'toast.sick': 'Midem bulanıyor.',
  'toast.cured': 'Daha iyiyim.',
  'toast.noRoom': 'Burada yer yok.',
  'toast.built': '{name} kuruldu.',
  'toast.fireOut': 'Ateş söndü.',
  'toast.collectorEmpty': 'Henüz su birikmedi.',
  'toast.cannotReach': 'Oraya gidemem.',
  'toast.missing': 'Malzeme yetmiyor.',
  'toast.nothingToDo': 'Şu an yapacak bir şey yok.',
  'toast.newDay': 'Gün {n}',
  'toast.cold': 'Üşüyorum.',
  'toast.thirsty': 'Susadım.',
  'toast.hungry': 'Acıktım.',

  'intro.crisis': 'Fabrikada patlama oldu. {town} karantinada, yollar kapalı.',
  'intro.hint': 'Dokun: yürü / ara · Sürükle: kamerayı çevir · İki parmak: yakınlaş',

  'offline.title': 'Sen yokken',
  'offline.hours': '{n} saat geçti',

  'death.title': 'Hikâyen burada bitti.',
  'death.days': '{n} gün dayandın.',
};

const en: Record<string, string> = {
  'need.water': 'Water',
  'need.food': 'Food',
  'need.warmth': 'Warmth',
  'need.health': 'Health',

  'item.water': 'Clean water',
  'item.dirty_water': 'Dirty water',
  'item.canned': 'Canned food',
  'item.snack': 'Snack',
  'item.medkit': 'First aid kit',
  'item.pills': 'Pills',
  'item.wood': 'Wood',
  'item.cloth': 'Cloth',
  'item.scrap': 'Scrap',

  'build.campfire': 'Campfire',
  'build.collector': 'Rain collector',
  'build.shelter': 'Shelter',

  'loot.house': 'House',
  'loot.shop': 'Grocery',
  'loot.pharmacy': 'Pharmacy',
  'loot.garage': 'Garage',
  'loot.clinic': 'Clinic',
  'loot.car': 'Car',
  'loot.dumpster': 'Dumpster',
  'loot.crate': 'Crate',
  'loot.tree': 'Tree',

  'prof.nurse': 'Nurse',
  'prof.mechanic': 'Mechanic',
  'prof.cook': 'Cook',
  'prof.courier': 'Courier',

  'country.tr': 'Türkiye',
  'country.de': 'Germany',
  'country.br': 'Brazil',
  'country.ca': 'Canada',
  'country.es': 'Spain',
  'country.jp': 'Japan',
  'country.mx': 'Mexico',
  'country.gb': 'United Kingdom',

  'weather.clear': 'Clear',
  'weather.cloudy': 'Cloudy',
  'weather.rain': 'Rain',

  'ui.day': 'Day {n}',
  'ui.inventory': 'Bag',
  'ui.build': 'Build',
  'ui.menu': 'Menu',
  'ui.close': 'Close',
  'ui.empty': 'Your bag is empty.',
  'ui.language': 'Dil: Türkçe',
  'ui.newWorld': 'New world',
  'ui.confirmReset': 'This world will be erased for good. Are you sure?',
  'ui.soundOn': 'Sound: on',
  'ui.soundOff': 'Sound: off',
  'ui.loading': 'Building the world…',
  'ui.yes': 'Yes',
  'ui.no': 'Cancel',
  'ui.continue': 'Continue',
  'ui.start': 'Begin',
  'ui.age': 'age {n}',

  'act.search': 'Searching…',
  'act.chop': 'Chopping wood…',
  'act.fill': 'Filling water…',
  'act.boil': 'Boiling…',
  'act.rest': 'Resting…',
  'act.boilOpt': 'Boil water',
  'act.refuelOpt': 'Add wood',
  'act.lightOpt': 'Light the fire',
  'act.collectOpt': 'Take water',
  'act.restOpt': 'Rest 4 hours',

  'toast.nothing': 'Nothing useful.',
  'toast.factory': 'A sharp chemical smell. Not yet.',
  'toast.checkpoint': 'Soldier: "Turn back. Quarantine."',
  'toast.sick': 'My stomach turns.',
  'toast.cured': 'I feel better.',
  'toast.noRoom': 'No room here.',
  'toast.built': '{name} built.',
  'toast.fireOut': 'The fire went out.',
  'toast.collectorEmpty': 'No water collected yet.',
  'toast.cannotReach': "I can't get there.",
  'toast.missing': 'Not enough materials.',
  'toast.nothingToDo': 'Nothing to do here right now.',
  'toast.newDay': 'Day {n}',
  'toast.cold': "I'm freezing.",
  'toast.thirsty': "I'm thirsty.",
  'toast.hungry': "I'm hungry.",

  'intro.crisis': 'An explosion at the plant. {town} is under quarantine, roads are sealed.',
  'intro.hint': 'Tap: walk / search · Drag: turn camera · Pinch or wheel: zoom · WASD on desktop',

  'offline.title': 'While you were away',
  'offline.hours': '{n} hours passed',

  'death.title': 'Your story ends here.',
  'death.days': 'You lasted {n} days.',
};

const DICTS: Record<Lang, Record<string, string>> = { tr, en };

let current: Lang = 'tr';

export function setLang(lang: Lang): void {
  current = lang;
  document.documentElement.lang = lang;
}

export function getLang(): Lang {
  return current;
}

export function detectLang(): Lang {
  return navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

export function t(key: string, params?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? DICTS.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

/** Exposed for tests: every key must exist in both languages. */
export function dictKeys(lang: Lang): string[] {
  return Object.keys(DICTS[lang]);
}
