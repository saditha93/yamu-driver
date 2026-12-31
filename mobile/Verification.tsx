import { localized as screenText, languages, useLanguage } from './Language';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { SvgXml } from 'react-native-svg';
import { Icon, Reveal } from './Design';
import { vehicleSprites } from './HeritageAssets';
import { SavedCards, type SavedCard } from './SavedCards';
import { Button, theme, styles } from './Ui';
import { auth, request } from './client';

const labels = {
  fullName: 'uiFullNameOnLicence',
  plate: 'uiRegistrationNumber',
  vehicle: 'uiVehicleMakeAndModel',
  colour: 'uiColour',
  licenceUntil: 'uiLicenceExpiry',
  insuranceUntil: 'uiInsuranceExpiry',
} as const;
const documents = {
  licence: 'uiDrivingLicence',
  registration: 'uiVehicleRegistration',
  insurance: 'uiInsuranceCertificate',
} as const;
type Field = keyof typeof labels;
type Kind = keyof typeof documents;
type Photo = { uri: string; base64: string; fileName: string; extractedText?: string };
type LocalPhoto = { uri: string; fileName: string };
type Category = { code: string; name: string; seats: number; promoBadge?: string | null; imageUrl?: string | null };

export type Check = Partial<Record<Field, string>> & {
  status: 'missing' | 'pending' | 'rejected' | 'approved' | 'expired' | 'suspended';
  revision?: string;
  reason?: string;
  categoryCode?: string;
  updatedAt?: string;
};

const TOTAL_STEPS = 8;
const STEP_TITLES = [
  'Personal details',
  'Set profile picture',
  'Add contact details',
  'Vehicle type',
  'Enter vehicle details',
  'Upload documents',
  'Take vehicle photos',
  'Card & submit',
] as const;

const SL_PROVINCES: Record<string, Record<string, string[]>> = {
  Western: {
    Colombo: ['Colombo', 'Dehiwala-Mount Lavinia', 'Maharagama', 'Nugegoda', 'Kotte', 'Moratuwa', 'Homagama', 'Kaduwela', 'Battaramulla', 'Avissawella'],
    Gampaha: ['Negombo', 'Gampaha', 'Kadawatha', 'Kelaniya', 'Wattala', 'Ja-Ela', 'Katunayake', 'Minuwangoda', 'Kiribathgoda', 'Nittambuwa'],
    Kalutara: ['Kalutara', 'Panadura', 'Horana', 'Beruwala', 'Aluthgama', 'Matugama', 'Bandaragama', 'Wadduwa'],
  },
  Central: {
    Kandy: ['Kandy', 'Peradeniya', 'Katugastota', 'Gampola', 'Nawalapitiya', 'Kundasale', 'Digana', 'Pilimatalawa'],
    Matale: ['Matale', 'Dambulla', 'Sigiriya', 'Galewela', 'Ukuwela', 'Rattota'],
    'Nuwara Eliya': ['Nuwara Eliya', 'Hatton', 'Talawakele', 'Ginigathena', 'Ragala', 'Walapane'],
  },
  Southern: {
    Galle: ['Galle', 'Hikkaduwa', 'Ambalangoda', 'Unawatuna', 'Elpitiya', 'Karapitiya', 'Ahangama', 'Baddegama'],
    Matara: ['Matara', 'Weligama', 'Mirissa', 'Akuressa', 'Dickwella', 'Hakmana', 'Kamburupitiya'],
    Hambantota: ['Hambantota', 'Tangalle', 'Tissamaharama', 'Ambalantota', 'Beliatta', 'Suriyawewa'],
  },
  Uva: {
    Badulla: ['Badulla', 'Bandarawela', 'Ella', 'Haputale', 'Welimada', 'Mahiyanganaya', 'Passara', 'Hali-Ela', 'Diyatalawa'],
    Monaragala: ['Monaragala', 'Wellawaya', 'Bibile', 'Buttala', 'Kataragama', 'Siyambalanduwa'],
  },
  Sabaragamuwa: {
    Ratnapura: ['Ratnapura', 'Embilipitiya', 'Balangoda', 'Pelmadulla', 'Eheliyagoda', 'Kuruwita', 'Kahawatta'],
    Kegalle: ['Kegalle', 'Mawanella', 'Warakapola', 'Rambukkana', 'Ruwanwella', 'Deraniyagala'],
  },
  'North Western': {
    Kurunegala: ['Kurunegala', 'Kuliyapitiya', 'Narammala', 'Pannala', 'Polgahawela', 'Mawathagama', 'Wariyapola', 'Nikaweratiya'],
    Puttalam: ['Chilaw', 'Puttalam', 'Wennappuwa', 'Marawila', 'Dankotuwa', 'Anamaduwa', 'Kalpitiya'],
  },
  'North Central': {
    Anuradhapura: ['Anuradhapura', 'Kekirawa', 'Tambuttegama', 'Medawachchiya', 'Mihintale', 'Eppawala', 'Habarana'],
    Polonnaruwa: ['Polonnaruwa', 'Kaduruwela', 'Hingurakgoda', 'Medirigiriya', 'Bakamuna'],
  },
  Eastern: {
    Ampara: ['Ampara', 'Kalmunai', 'Akkaraipattu', 'Sainthamaruthu', 'Pottuvil', 'Arugam Bay', 'Sammanthurai'],
    Batticaloa: ['Batticaloa', 'Kattankudy', 'Eravur', 'Valaichchenai', 'Kalawanchikudy'],
    Trincomalee: ['Trincomalee', 'Kinniya', 'Kantale', 'Mutur', 'Nilaveli'],
  },
  Northern: {
    Jaffna: ['Jaffna', 'Chavakachcheri', 'Point Pedro', 'Nallur', 'Chunnakam', 'Kodikamam'],
    Kilinochchi: ['Kilinochchi', 'Paranthan', 'Pallai'],
    Mannar: ['Mannar', 'Murunkan', 'Pesalai'],
    Vavuniya: ['Vavuniya', 'Cheddikulam', 'Nedunkeni'],
    Mullaitivu: ['Mullaitivu', 'Puthukkudiyiruppu', 'Oddusuddan'],
  },
};

const VEHICLE_MAKES: Record<string, string[]> = {
  Bajaj: ['RE 4S', 'RE 2S', 'RE Compact', 'Maxima Z', 'Qute', 'Pulsar 150', 'CT 100', 'Discover 125', 'Platina'],
  TVS: ['King Deluxe', 'King Duramax', 'Ntorq 125', 'Scooty Pep+', 'Apache RTR', 'Metro Plus', 'XL 100'],
  Piaggio: ['Ape City', 'Ape Xtra', 'Vespa'],
  Toyota: ['Axio', 'Prius', 'Aqua', 'Vitz', 'Allion', 'Premio', 'Corolla', 'Roomy', 'Raize', 'KDH', 'HiAce', 'TownAce'],
  Suzuki: ['Alto', 'Wagon R', 'Spacia', 'Swift', 'Celerio', 'Hustler', 'Every', 'Baleno'],
  Honda: ['Fit', 'Vezel', 'Grace', 'Insight', 'Civic', 'Freed', 'Dio', 'Activa', 'PCX 160', 'CD 125'],
  Nissan: ['Leaf', 'Note', 'Dayz', 'Clipper', 'Caravan', 'Sunny', 'X-Trail'],
  Perodua: ['Axia', 'Bezza', 'Viva Elite', 'Myvi'],
  Micro: ['Panda', 'Panda Cross', 'MX7', 'Tourer'],
  Hyundai: ['Grand i10', 'Eon', 'Accent', 'Tucson'],
  Kia: ['Picanto', 'Rio', 'Sorento'],
  Mitsubishi: ['Mirage', 'Attrage', 'Lancer', 'Montero', 'L300'],
  Daihatsu: ['Mira', 'Hijet', 'Rocky', 'Terios'],
  Yamaha: ['FZ-S', 'Ray ZR', 'Fascino', 'NMAX'],
  Hero: ['Splendor', 'HF Deluxe', 'Pleasure', 'Destini'],
  Other: [],
};

const VEHICLE_COLOURS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Super White', hex: '#FFFFFF' },
  { name: 'Pearl White', hex: '#F6F4EC' },
  { name: 'Silver Metallic', hex: '#C0C7CE' },
  { name: 'Super Red', hex: '#DC2626' },
  { name: 'Wine Red', hex: '#7F1D1D' },
  { name: 'Black', hex: '#171717' },
  { name: 'Green', hex: '#15803D' },
  { name: 'Light Green', hex: '#4ADE80' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Navy Blue', hex: '#1E3A8A' },
  { name: 'Iris', hex: '#6366F1' },
  { name: 'Bright Red', hex: '#EF4444' },
  { name: 'Yellow', hex: '#FACC15' },
  { name: 'Ash / Grey', hex: '#6B7280' },
  { name: 'Gold', hex: '#D97706' },
  { name: 'Brown', hex: '#78350F' },
];

const YEARS = Array.from({ length: 32 }, (_, i) => String(new Date().getFullYear() - i));
const MONTHS = [
  { num: 1, short: 'Jan' }, { num: 2, short: 'Feb' }, { num: 3, short: 'Mar' },
  { num: 4, short: 'Apr' }, { num: 5, short: 'May' }, { num: 6, short: 'Jun' },
  { num: 7, short: 'Jul' }, { num: 8, short: 'Aug' }, { num: 9, short: 'Sep' },
  { num: 10, short: 'Oct' }, { num: 11, short: 'Nov' }, { num: 12, short: 'Dec' },
] as const;

// Clean inline SVG helpers
const BACK_ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>';
const NEXT_ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>';
const CHEVRON_DOWN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
const CHEVRON_RIGHT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
const CAMERA_PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/><path d="M19 2v4M17 4h4"/></svg>';
const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
const IMAGE_PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="16" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-3.5-3.5a2 2 0 0 0-2.8 0L7 19"/><path d="M19 3v4M17 5h4"/></svg>';
const FILE_UPLOAD_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 18v-6"/><path d="m9 15 3-3 3 3"/></svg>';
const BULB_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>';

const DOC_SCAN_ILLUSTRATION_SVG = `<svg viewBox="0 0 180 124" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="28" width="76" height="84" rx="8" transform="rotate(-12 20 28)" fill="#E6DFCE" stroke="#0B3F36" stroke-width="2"/>
  <path d="M36 44l46-10M39 56l46-10M42 68l38-8M45 80l32-7" stroke="#0B3F36" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
  <rect x="74" y="14" width="68" height="100" rx="14" transform="rotate(-8 74 14)" fill="#0B3F36" stroke="#FFB82E" stroke-width="2.5"/>
  <rect x="82" y="24" width="52" height="78" rx="8" transform="rotate(-8 82 24)" fill="#FBF8F3"/>
  <rect x="90" y="38" width="38" height="44" rx="5" transform="rotate(-8 90 38)" fill="#FFF8E1" stroke="#FFB82E" stroke-width="2"/>
  <path d="M97 50l24-3M98 59l24-3M100 68l18-2" stroke="#0B3F36" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="132" cy="96" r="11" fill="#10B981" stroke="#FFFFFF" stroke-width="2.5"/>
  <path d="M127 96l3.5 3.5 6.5-7" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function buildVehicleFrontGuideSvg(plateText: string): string {
  const safePlate = (plateText.trim().toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 12)) || 'UP KQ-9102';
  return `<svg viewBox="0 0 280 148" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="280" height="148" rx="16" fill="#EDF4F0"/>
  <ellipse cx="140" cy="126" rx="92" ry="11" fill="#0B3F36" opacity="0.12"/>
  <path d="M62 104 L74 70 C79 56 90 48 106 48 H174 C190 48 201 56 206 70 L218 104 C220 110 216 116 209 116 H71 C64 116 60 110 62 104 Z" fill="#0B3F36"/>
  <path d="M84 74 L94 56 H186 L196 74 H84 Z" fill="#DCEFE8"/>
  <rect x="116" y="39" width="48" height="11" rx="5.5" fill="#FFB82E"/>
  <circle cx="84" cy="95" r="9" fill="#FEF08A" stroke="#FFFFFF" stroke-width="2"/>
  <circle cx="196" cy="95" r="9" fill="#FEF08A" stroke="#FFFFFF" stroke-width="2"/>
  <rect x="74" y="114" width="22" height="12" rx="4" fill="#132222"/>
  <rect x="184" y="114" width="22" height="12" rx="4" fill="#132222"/>
  <rect x="102" y="92" width="76" height="20" rx="5" fill="#FFFBEB" stroke="#FFB82E" stroke-width="2.2"/>
  <text x="140" y="106" text-anchor="middle" font-family="monospace" font-size="10.2" font-weight="700" fill="#0B3F36">${safePlate}</text>
</svg>`;
}

const VEHICLE_SIDE_GUIDE_SVG = `<svg viewBox="0 0 280 132" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="280" height="132" rx="16" fill="#EDF4F0"/>
  <ellipse cx="140" cy="112" rx="102" ry="10" fill="#0B3F36" opacity="0.12"/>
  <path d="M44 96 L56 68 L84 44 H176 L210 68 L234 78 L236 96 H44 Z" fill="#145C4F"/>
  <path d="M88 50 H130 V68 H68 L88 50 Z" fill="#DCEFE8"/>
  <path d="M136 50 H172 L198 68 H136 V50 Z" fill="#DCEFE8"/>
  <rect x="118" y="36" width="38" height="9" rx="4" fill="#FFB82E"/>
  <circle cx="88" cy="98" r="16" fill="#132222"/><circle cx="88" cy="98" r="7" fill="#FFB82E"/>
  <circle cx="196" cy="98" r="16" fill="#132222"/><circle cx="196" cy="98" r="7" fill="#FFB82E"/>
</svg>`;

function stripControlChars(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

function todayColomboIso(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {}
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function normalizeIsoDate(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  return s;
}

function formatDisplayDate(raw: string): string {
  const iso = normalizeIsoDate(raw);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : raw;
}

function formatDateTyping(raw: string, prev: string): string {
  // Preserve ISO typing (YYYY-MM-DD) if user starts with 4-digit year (19xx/20xx)
  if (/^(19|20)\d{2}-/.test(raw) || (raw.includes('-') && /^\d{4}/.test(raw))) {
    return raw.replace(/[^\d-]/g, '').slice(0, 10);
  }
  // Allow user to backspace cleanly through slashes
  if (raw.length < prev.length) return raw;
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length >= 5) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  if (digits.length >= 3) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return digits;
}

function isValidFutureIsoDate(raw: string): boolean {
  const iso = normalizeIsoDate(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return false;
  return iso >= todayColomboIso();
}

function isPlateValid(raw: string): boolean {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed.length > 18) return false;
  if (!/^[A-Z0-9 -]+$/.test(trimmed)) return false;
  return /^[A-Z0-9]{4,12}$/.test(trimmed.replace(/[ -]/g, ''));
}

function formatPlateInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 18);
}

function formatSubmittedDate(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).replace(',', ' at');
}

function vehicleSpriteKey(code: string): keyof typeof vehicleSprites {
  const c = code.toLowerCase();
  if (c.includes('tuk') || c.includes('three') || c.includes('bike')) return 'tuk';
  if (c.includes('van') || c.includes('xl') || c.includes('kdh') || c.includes('truck')) return 'van';
  if (c.includes('flex') || c.includes('mini') || c.includes('nano') || c.includes('zip')) return 'flex';
  return 'car';
}

function composeVehicleString(make: string, model: string, year: string): string {
  return [make === 'Other' ? '' : make.trim(), model.trim(), year.trim()]
    .filter(Boolean)
    .join(' ')
    .trim()
    .slice(0, 80);
}

function parseInitialVehicle(rawVehicle?: string): { make: string; model: string; year: string } {
  const trimmed = (rawVehicle ?? '').trim();
  if (!trimmed) return { make: '', model: '', year: '' };
  const parts = trimmed.split(/\s+/);
  let year = '';
  if (parts.length > 1 && /^(19|20)\d{2}$/.test(parts[parts.length - 1])) {
    year = parts.pop() ?? '';
  }
  const matchedMake = Object.keys(VEHICLE_MAKES).find(m => m.toLowerCase() === (parts[0] ?? '').toLowerCase()) ?? '';
  const model = matchedMake ? parts.slice(1).join(' ') : parts.join(' ');
  return { make: matchedMake, model, year };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

type DraftExtras = {
  nic: string;
  referral: string;
  address1: string;
  address2: string;
  province: string;
  district: string;
  city: string;
  contactEmail: string;
  secondaryPhone: string;
  make: string;
  model: string;
  year: string;
  licenceNo: string;
  revenueUntil: string;
  isOwner: 'yes' | 'no';
};

const EMPTY_EXTRAS: DraftExtras = {
  nic: '',
  referral: '',
  address1: '',
  address2: '',
  province: '',
  district: '',
  city: '',
  contactEmail: '',
  secondaryPhone: '',
  make: '',
  model: '',
  year: '',
  licenceNo: '',
  revenueUntil: '',
  isOwner: 'yes',
};

type PickerConfig = {
  title: string;
  options: Array<{ label: string; colorHex?: string }>;
  selected: string;
  allowCustom?: boolean;
  onSelect: (val: string) => void;
};

type PhotoSheetConfig = {
  title: string;
  subtitle?: string;
  onCamera: () => void;
  onGallery: () => void;
};

type DatePickerConfig = {
  title: string;
  current: string;
  onConfirm: (formatted: string) => void;
};

export function Verification({
  check,
  submitted,
  showDocuments = false,
}: {
  check: Check;
  submitted: (next: Check) => void;
  showDocuments?: boolean;
}) {
  const { language, select } = useLanguage();
  const editable = ['missing', 'rejected', 'expired'].includes(check.status);

  const [step, setStep] = useState(0); // 0..7
  const [category, setCategory] = useState(check.categoryCode ?? '');
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryError, setCategoryError] = useState(false);
  const [categoryAttempt, setCategoryAttempt] = useState(0);
  const [details, setDetails] = useState<Record<Field, string>>(() => ({
    fullName: check.fullName ?? '',
    plate: check.plate ?? '',
    vehicle: check.vehicle ?? '',
    colour: check.colour ?? '',
    licenceUntil: check.licenceUntil ? formatDisplayDate(check.licenceUntil) : '',
    insuranceUntil: check.insuranceUntil ? formatDisplayDate(check.insuranceUntil) : '',
  }));
  const [extras, setExtras] = useState<DraftExtras>(() => {
    const parsed = parseInitialVehicle(check.vehicle);
    return {
      ...EMPTY_EXTRAS,
      make: parsed.make,
      model: parsed.model,
      year: parsed.year,
    };
  });
  const [draftKey, setDraftKey] = useState('');

  // Required server document photos (licence, registration, insurance)
  const [photos, setPhotos] = useState<Partial<Record<Kind, Photo>>>({});
  // Optional visual-only local document attachments matching reference flow (never sent in strict server JSON)
  const [licenceRearPhoto, setLicenceRearPhoto] = useState<LocalPhoto | null>(null);
  const [crDocPhoto, setCrDocPhoto] = useState<LocalPhoto | null>(null);

  // Server identity photos (POST drivers/me/photos)
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [vehiclePhoto, setVehiclePhoto] = useState<string | null>(null);
  // Optional local vehicle side/interior angle preview
  const [interiorPhotoUri, setInteriorPhotoUri] = useState<string | null>(null);
  const [cards, setCards] = useState<SavedCard[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const savedToastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [langModal, setLangModal] = useState(false);
  const [picker, setPicker] = useState<PickerConfig | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [photoSheet, setPhotoSheet] = useState<PhotoSheetConfig | null>(null);
  const [datePicker, setDatePicker] = useState<DatePickerConfig | null>(null);
  const [clearGuideOpen, setClearGuideOpen] = useState(false);
  const [clearGuideShown, setClearGuideShown] = useState(false);
  const [summaryDetail, setSummaryDetail] = useState<{ title: string; rows: Array<[string, string]>; imageUri?: string } | null>(null);

  const [academyKey, setAcademyKey] = useState('');
  const [academyDone, setAcademyDone] = useState(false);
  const [academyError, setAcademyError] = useState(false);

  const barAnim = useRef(new Animated.Value(1 / TOTAL_STEPS)).current;

  useEffect(() => {
    Animated.timing(barAnim, {
      toValue: (step + 1) / TOTAL_STEPS,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [step, barAnim]);

  useEffect(() => {
    if (step === 5 && editable && !clearGuideShown) {
      setClearGuideShown(true);
      setClearGuideOpen(true);
    }
  }, [step, editable, clearGuideShown]);

  function flashSaved() {
    clearTimeout(savedToastTimer.current);
    setSavedToast(true);
    savedToastTimer.current = setTimeout(() => setSavedToast(false), 2200);
  }
  useEffect(() => () => clearTimeout(savedToastTimer.current), []);

  // Load saved local draft & safety academy state
  useEffect(() => {
    if (!auth) return;
    let active = true;
    auth.auth.getSession().then(async ({ data }) => {
      const id = data.session?.user.id;
      if (!id || !active) return;
      const dKey = 'yamu.driver-reg-draft.v1.' + id;
      setDraftKey(dKey);
      const rawDraft = await SecureStore.getItemAsync(dKey).catch(() => null);
      if (rawDraft && active) {
        try {
          const parsed = JSON.parse(rawDraft) as Partial<DraftExtras>;
          setExtras(prev => {
            const merged = { ...prev, ...parsed };
            const composed = composeVehicleString(merged.make, merged.model, merged.year);
            if (composed) {
              setDetails(d => (d.vehicle.trim() ? d : { ...d, vehicle: composed }));
            }
            return merged;
          });
        } catch {}
      }
      if (check.status === 'pending') {
        const aKey = 'yamu.safety-academy.v1.' + id;
        const completed = await SecureStore.getItemAsync(aKey).catch(() => null);
        if (active) {
          setAcademyKey(aKey);
          setAcademyDone(completed === 'done');
        }
      }
    }).catch(() => {
      if (active && check.status === 'pending') setAcademyError(true);
    });
    return () => { active = false; };
  }, [check.status]);

  function persistDraft(next: DraftExtras) {
    setExtras(next);
    if (draftKey) void SecureStore.setItemAsync(draftKey, JSON.stringify(next)).catch(() => {});
  }

  async function completeAcademy() {
    setAcademyError(false);
    try {
      await SecureStore.setItemAsync(academyKey, 'done');
      setAcademyDone(true);
    } catch {
      setAcademyError(true);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      request<{ profilePhoto: string | null; vehiclePhoto: string | null }>('drivers/me/photos', undefined, controller.signal).catch(() => null),
      request<SavedCard[]>('cards', undefined, controller.signal).catch(() => null),
    ]).then(([ph, cs]) => {
      if (controller.signal.aborted) return;
      if (ph) {
        setProfilePhoto(ph.profilePhoto);
        setVehiclePhoto(ph.vehiclePhoto);
      }
      if (cs) setCards(cs);
    });
    return () => controller.abort();
  }, [check.status]);

  useEffect(() => {
    if (!editable && !check.categoryCode) return;
    const controller = new AbortController();
    setCategoryError(false);
    request<Category[]>('categories', undefined, controller.signal)
      .then(setCategories)
      .catch(() => {
        if (!controller.signal.aborted) setCategoryError(true);
      });
    return () => controller.abort();
  }, [editable, check.categoryCode, categoryAttempt]);

  function updateVehicleSpec(patch: Partial<Pick<DraftExtras, 'make' | 'model' | 'year'>>) {
    const next = { ...extras, ...patch };
    persistDraft(next);
    const composed = composeVehicleString(next.make, next.model, next.year);
    setDetails(prev => ({ ...prev, vehicle: composed }));
  }

  async function chooseDocument(kind: Kind, camera = false) {
    setPhotoSheet(null);
    setBusy(true);
    setError('');
    try {
      if (camera && !(await requestCameraPermissionsAsync()).granted) {
        setError(screenText('uiAllowCameraAccessOrChooseAPhoto'));
        return;
      }
      const pick = camera ? launchCameraAsync : launchImageLibraryAsync;
      const result = await pick({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const resize = width > height ? { width: Math.min(width, 1400) } : { height: Math.min(height, 1400) };
      let photo = await manipulateAsync(uri, [{ resize }], { format: SaveFormat.JPEG, compress: 0.72, base64: true });
      let b64 = photo.base64?.replace(/\s+/g, '') ?? '';
      if (b64.length > 900000) {
        const retryResize = width > height ? { width: Math.min(width, 1080) } : { height: Math.min(height, 1080) };
        photo = await manipulateAsync(uri, [{ resize: retryResize }], { format: SaveFormat.JPEG, compress: 0.52, base64: true });
        b64 = photo.base64?.replace(/\s+/g, '') ?? '';
      }
      if (!b64 || b64.length > 900000 || !/^\/9j\//.test(b64) || Math.min(photo.width, photo.height) < 240) {
        setError(screenText('uiChooseAClearTightlyCroppedPhotoWith'));
        return;
      }
      let extractedText: string | undefined;
      if (kind !== 'insurance') {
        try {
          const { recognizeText } = await import('expo-ocr-kit');
          extractedText = (await recognizeText(photo.uri)).text.trim().slice(0, 1200);
          const suggestedName = kind === 'licence'
            ? extractedText.match(/^\s*(?:full name|name)\s*[:.]\s*([^\r\n]+)$/im)?.[1]?.trim()
            : undefined;
          const suggestedPlate = kind === 'registration'
            ? extractedText.match(/^\s*(?:registration (?:number|no\.?)|plate number)\s*:\s*([A-Z0-9 -]{4,18})$/im)?.[1]?.trim()
            : undefined;
          setDetails(current => ({
            ...current,
            fullName: current.fullName || suggestedName?.slice(0, 80) || '',
            plate: current.plate || (suggestedPlate ? formatPlateInput(suggestedPlate) : '') || '',
          }));
        } catch {
          // OCR is an enhancement; user can still fill manually
        }
      }
      const fileNames: Record<Kind, string> = {
        licence: 'IMG_drivers_licence_front.jpg',
        insurance: 'IMG_insurance_card_front.jpg',
        registration: 'IMG_revenue_licence.jpg',
      };
      setPhotos(prev => ({
        ...prev,
        [kind]: { uri: photo.uri, base64: b64, fileName: fileNames[kind], extractedText },
      }));
      flashSaved();
    } catch {
      setError(screenText('uiCouldNotReadThatImageChooseAnother'));
    } finally {
      setBusy(false);
    }
  }

  async function chooseOptionalLocalDocument(slot: 'licenceRear' | 'crDoc', camera = false) {
    setPhotoSheet(null);
    setBusy(true);
    setError('');
    try {
      if (camera && !(await requestCameraPermissionsAsync()).granted) {
        setError(screenText('uiAllowCameraAccessOrChooseAPhoto'));
        return;
      }
      const pick = camera ? launchCameraAsync : launchImageLibraryAsync;
      const result = await pick({ mediaTypes: ['images'], quality: 0.85 });
      if (result.canceled) return;
      const { uri } = result.assets[0];
      if (slot === 'licenceRear') {
        setLicenceRearPhoto({ uri, fileName: 'IMG_drivers_licence_rear.jpg' });
      } else {
        setCrDocPhoto({ uri, fileName: 'IMG_registration_doc.jpg' });
      }
      flashSaved();
    } catch {
      setError(screenText('uiCouldNotReadThatImageChooseAnother'));
    } finally {
      setBusy(false);
    }
  }

  async function uploadIdentityPhoto(kind: 'profile' | 'vehicle' | 'interior', camera = false) {
    setPhotoSheet(null);
    setBusy(true);
    setError('');
    try {
      if (camera && !(await requestCameraPermissionsAsync()).granted) {
        setError(screenText('uiAllowCameraAccessOrChooseAPhoto'));
        return;
      }
      const pick = camera ? launchCameraAsync : launchImageLibraryAsync;
      const result = await pick({
        mediaTypes: ['images'],
        allowsEditing: kind !== 'interior',
        aspect: kind === 'profile' ? [1, 1] : [16, 10],
        quality: 0.9,
      });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      if (kind === 'interior') {
        setInteriorPhotoUri(uri);
        flashSaved();
        return;
      }
      const maxDim = kind === 'profile' ? 520 : 960;
      const resize = width > height ? { width: Math.min(width, maxDim) } : { height: Math.min(height, maxDim) };
      let photo = await manipulateAsync(uri, [{ resize }], { format: SaveFormat.JPEG, compress: 0.78, base64: true });
      let b64 = photo.base64?.replace(/\s+/g, '') ?? '';
      if (b64.length > 1100000) {
        const retryDim = kind === 'profile' ? 420 : 800;
        const retryResize = width > height ? { width: Math.min(width, retryDim) } : { height: Math.min(height, retryDim) };
        photo = await manipulateAsync(uri, [{ resize: retryResize }], { format: SaveFormat.JPEG, compress: 0.58, base64: true });
        b64 = photo.base64?.replace(/\s+/g, '') ?? '';
      }
      if (!b64 || b64.length > 1100000 || Math.min(photo.width, photo.height) < 120) {
        setError(screenText('uiChooseAClearSmallerPhoto'));
        return;
      }
      const saved = await request<{ profilePhoto: string | null; vehiclePhoto: string | null }>(
        'drivers/me/photos',
        kind === 'profile' ? { profilePhoto: b64 } : { vehiclePhoto: b64 },
      );
      setProfilePhoto(saved.profilePhoto);
      setVehiclePhoto(saved.vehiclePhoto);
      flashSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiCouldNotUploadPhotoTryAgain'));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const cleanFullName = stripControlChars(details.fullName).slice(0, 80);
    const cleanVehicle = stripControlChars(details.vehicle).slice(0, 80);
    const cleanColour = stripControlChars(details.colour).slice(0, 80);
    const cleanPlate = formatPlateInput(details.plate).trim();
    const licIso = normalizeIsoDate(details.licenceUntil);
    const insIso = normalizeIsoDate(details.insuranceUntil);

    if (!photos.licence || !photos.registration || !photos.insurance) {
      setError(screenText('uiCompleteAllSixFieldsAndChooseAll'));
      return;
    }
    if (cleanFullName.length < 2 || cleanVehicle.length < 2 || cleanColour.length < 2 || !isPlateValid(cleanPlate)) {
      setError('Check your full name, vehicle model, colour, and licence plate number.');
      return;
    }
    if (!isValidFutureIsoDate(licIso) || !isValidFutureIsoDate(insIso)) {
      setError('Enter valid future expiry dates in DD/MM/YYYY or YYYY-MM-DD format.');
      return;
    }
    if (!profilePhoto || !vehiclePhoto || cards.length === 0) {
      setError(screenText('uiDriverPortraitPhotoVehiclePhotoAndA'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await request<Check>('drivers/me/verification', {
        fullName: cleanFullName,
        vehicle: cleanVehicle,
        colour: cleanColour,
        plate: cleanPlate,
        licenceUntil: licIso,
        insuranceUntil: insIso,
        ...(category ? { categoryCode: category } : {}),
        licence: photos.licence.base64,
        registration: photos.registration.base64,
        insurance: photos.insurance.base64,
      });
      submitted(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiTrySubmittingAgain'));
    } finally {
      setBusy(false);
    }
  }

  const selectedCategory = categories.find(item => item.code === category);
  const approved = check.status === 'approved';
  const vehicleTitle = (details.vehicle || selectedCategory?.name || 'vehicle').trim();

  const districtsForProvince = useMemo(
    () => (extras.province ? Object.keys(SL_PROVINCES[extras.province] ?? {}) : []),
    [extras.province],
  );
  const citiesForDistrict = useMemo(
    () => (extras.province && extras.district ? SL_PROVINCES[extras.province]?.[extras.district] ?? [] : []),
    [extras.province, extras.district],
  );
  const modelsForMake = useMemo(
    () => (extras.make ? VEHICLE_MAKES[extras.make] ?? [] : []),
    [extras.make],
  );

  // Pair categories into rock-solid 2-column rows so narrow screens never wrap to 1 column
  const categoryRows = useMemo(() => {
    const rows: Array<[Category, Category | null]> = [];
    for (let i = 0; i < categories.length; i += 2) {
      rows.push([categories[i], categories[i + 1] ?? null]);
    }
    return rows;
  }, [categories]);

  const frontGuideSvg = useMemo(() => buildVehicleFrontGuideSvg(details.plate), [details.plate]);

  // Per-step readiness
  const stepReady = (() => {
    if (step === 0) return stripControlChars(details.fullName).length >= 2;
    if (step === 1) return Boolean(profilePhoto);
    if (step === 2) {
      return extras.address1.trim().length >= 2
        && Boolean(extras.province)
        && Boolean(extras.district)
        && extras.city.trim().length >= 2;
    }
    if (step === 3) return Boolean(selectedCategory);
    if (step === 4) {
      const hasModel = extras.make ? extras.model.trim().length >= 1 : stripControlChars(details.vehicle).length >= 2;
      return hasModel
        && stripControlChars(details.vehicle).length >= 2
        && stripControlChars(details.colour).length >= 2
        && isPlateValid(details.plate);
    }
    if (step === 5) {
      return Boolean(photos.licence && photos.insurance && photos.registration)
        && isValidFutureIsoDate(details.licenceUntil)
        && isValidFutureIsoDate(details.insuranceUntil);
    }
    if (step === 6) return Boolean(vehiclePhoto);
    return Boolean(
      profilePhoto
      && vehiclePhoto
      && cards.length > 0
      && photos.licence
      && photos.insurance
      && photos.registration
      && stripControlChars(details.fullName).length >= 2
      && stripControlChars(details.vehicle).length >= 2
      && stripControlChars(details.colour).length >= 2
      && isPlateValid(details.plate)
      && isValidFutureIsoDate(details.licenceUntil)
      && isValidFutureIsoDate(details.insuranceUntil),
    );
  })();

  function openPicker(cfg: PickerConfig) {
    setPickerQuery('');
    setPicker(cfg);
  }

  function advanceStep() {
    setError('');
    flashSaved();
    setStep(s => Math.min(TOTAL_STEPS - 1, s + 1));
  }

  const filteredPickerOptions = useMemo(() => {
    if (!picker) return [];
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return picker.options;
    return picker.options.filter(opt => opt.label.toLowerCase().includes(q));
  }, [picker, pickerQuery]);

  // Language switcher modal (shared across editable & summary views)
  const languageSheetModal = (
    <Modal visible={langModal} transparent animationType="fade" onRequestClose={() => setLangModal(false)}>
      <Pressable style={wiz.backdrop} onPress={() => setLangModal(false)}>
        <Pressable style={wiz.sheet} onPress={() => {}}>
          <View style={wiz.sheetHandle} />
          <Text style={wiz.sheetTitle}>{screenText('copySelectLanguage')}</Text>
          <View style={{ gap: 8 }}>
            {(Object.keys(languages) as Array<keyof typeof languages>).map(code => {
              const active = language === code;
              return (
                <Pressable
                  key={code}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={async () => {
                    try { await select(code); } catch {}
                    setLangModal(false);
                  }}
                  style={({ pressed }) => [
                    wiz.langRow,
                    active && wiz.langRowActive,
                    pressed && { opacity: 0.78 },
                  ]}>
                  <Text style={[wiz.langLabel, active && { color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold' }]}>
                    {languages[code]}
                  </Text>
                  {active && <Icon name="check" size={18} color={theme.teal} />}
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={screenText('uiCloseLanguageSelector')}
            onPress={() => setLangModal(false)}
            style={({ pressed }) => [wiz.sheetCloseBtn, pressed && { opacity: 0.75 }]}>
            <Icon name="x" size={18} color={theme.teal} />
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );

  // =========================================================================
  // NON-EDITABLE SUMMARY VIEW (Pending / Approved / Suspended — "Summary / Done")
  // =========================================================================
  if (!editable) {
    const isPending = check.status === 'pending';
    const isSuspended = check.status === 'suspended';
    const statusItems: Array<{
      key: string;
      label: string;
      sub: string;
      done: boolean;
      rows: Array<[string, string]>;
      imageUri?: string;
    }> = [
      {
        key: 'licence',
        label: "Driver's licence",
        sub: check.licenceUntil ? `Valid until ${formatDisplayDate(check.licenceUntil)}` : (approved ? 'Approved' : 'Under review'),
        done: approved,
        rows: [
          ['Holder name', check.fullName ?? '—'],
          ['Expiry date', check.licenceUntil ? formatDisplayDate(check.licenceUntil) : '—'],
          ['Status', approved ? 'Verified by Yamu' : isSuspended ? 'Suspended' : 'Under dispatch review'],
        ],
      },
      {
        key: 'insurance',
        label: 'Vehicle insurance policy',
        sub: check.insuranceUntil ? `Valid until ${formatDisplayDate(check.insuranceUntil)}` : (approved ? 'Approved' : 'Under review'),
        done: approved,
        rows: [
          ['Vehicle', `${check.colour ?? ''} ${check.vehicle ?? ''}`.trim() || '—'],
          ['Expiry date', check.insuranceUntil ? formatDisplayDate(check.insuranceUntil) : '—'],
          ['Status', approved ? 'Verified by Yamu' : isSuspended ? 'Suspended' : 'Under dispatch review'],
        ],
      },
      {
        key: 'profile',
        label: 'Profile picture',
        sub: profilePhoto ? (approved ? 'Verified portrait' : 'Uploaded · under review') : 'Submitted',
        done: approved,
        rows: [
          ['Driver name', check.fullName ?? '—'],
          ['Photo status', profilePhoto ? 'Portrait on file' : 'Pending upload'],
        ],
        imageUri: profilePhoto ? `data:image/jpeg;base64,${profilePhoto}` : undefined,
      },
      {
        key: 'revenue',
        label: 'Vehicle revenue licence',
        sub: check.plate ? `Plate ${check.plate}` : (approved ? 'Approved' : 'Under review'),
        done: approved,
        rows: [
          ['Licence plate', check.plate ?? '—'],
          ['Category', selectedCategory?.name ?? check.categoryCode ?? '—'],
          ['Status', approved ? 'Verified by Yamu' : 'Under dispatch review'],
        ],
      },
      {
        key: 'vehiclePhotos',
        label: 'Vehicle photos',
        sub: vehiclePhoto ? `${check.colour ?? ''} ${check.vehicle ?? ''}`.trim() : 'Submitted',
        done: approved,
        rows: [
          ['Vehicle', `${check.colour ?? ''} ${check.vehicle ?? ''}`.trim() || '—'],
          ['Plate visible', check.plate ?? '—'],
        ],
        imageUri: vehiclePhoto ? `data:image/jpeg;base64,${vehiclePhoto}` : undefined,
      },
      {
        key: 'card',
        label: 'Commission & payout card',
        sub: cards[0] ? `${cards[0].brand} •••• ${cards[0].last4}` : 'Saved on file',
        done: cards.length > 0 || approved,
        rows: [
          ['Saved card', cards[0] ? `${cards[0].brand} •••• ${cards[0].last4}` : 'On file'],
          ['Purpose', 'Commission settlement & payouts'],
        ],
      },
    ];

    return (
      <View style={wiz.shell}>
        {/* Header */}
        <View style={wiz.header}>
          <View style={{ width: 40 }} />
          <Text style={wiz.headerTitle}>{approved ? screenText('uiVerified') : 'Summary'}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={screenText('uiSelectLanguage')}
            onPress={() => setLangModal(true)}
            style={({ pressed }) => [wiz.circleBtn, pressed && { opacity: 0.72 }]}>
            <Icon name="globe" size={19} color={theme.teal} />
          </Pressable>
        </View>

        {/* Full-width Done / Status strip */}
        <View style={[wiz.progressStrip, isSuspended && { backgroundColor: theme.dangerSoft, borderBottomColor: theme.dangerBorder }]}>
          <Text style={[wiz.stepLabel, isSuspended && { color: '#991B1B' }]}>{approved ? 'Verified' : isSuspended ? 'Paused' : 'Done'}</Text>
          <View style={wiz.progressTrack}>
            <View style={{ width: '100%', height: 7, borderRadius: 99, backgroundColor: isSuspended ? theme.danger : theme.emerald }} />
          </View>
        </View>

        <View style={wiz.body}>
          <View style={{ gap: 4 }}>
            <Text style={styles.body}>
              {approved
                ? `${check.colour ?? ''} ${check.vehicle ?? ''} · ${check.plate ?? ''}`.trim() || screenText('uiReadyToGoOnline')
                : isSuspended
                  ? screenText('uiContactDispatchToReopenYourReview')
                  : 'We will notify you once your profile is ready.'}
            </Text>
            {isPending && (
              <Text style={styles.muted}>{screenText('copySentDate')} {formatSubmittedDate(check.updatedAt)}</Text>
            )}
            {!!check.reason && (
              <View style={wiz.alertNote}>
                <Text style={[styles.body, { color: '#991B1B', fontSize: 13.5 }]}>{screenText('copyReviewer')} {check.reason}</Text>
              </View>
            )}
          </View>

          {/* Profile information */}
          <View style={{ gap: 8 }}>
            <Text style={wiz.sectionLabel}>{screenText('copyProfileInfo')}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                setSummaryDetail({
                  title: 'Contact & driver details',
                  rows: [
                    ['Full name', check.fullName ?? '—'],
                    ['Vehicle class', selectedCategory?.name ?? check.categoryCode ?? '—'],
                    ['Vehicle', `${check.colour ?? ''} ${check.vehicle ?? ''}`.trim() || '—'],
                    ['Licence plate', check.plate ?? '—'],
                    ...(extras.address1
                      ? [['Address', [extras.address1, extras.address2, extras.city, extras.district, extras.province].filter(Boolean).join(', ')] as [string, string]]
                      : []),
                  ],
                })
              }
              style={({ pressed }) => [wiz.summaryRow, wiz.summaryRowDone, pressed && { opacity: 0.8 }]}>
              <View style={[wiz.statusDot, { backgroundColor: theme.emerald }]}>
                <Icon name="check" size={14} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={wiz.summaryRowTitle}>{screenText('copyContactInfo')}</Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {check.fullName || 'Driver profile'}{selectedCategory ? ` · ${selectedCategory.name}` : ''}
                </Text>
              </View>
              <SvgXml xml={CHEVRON_RIGHT_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
            </Pressable>
          </View>

          {/* Uploads */}
          {(showDocuments || isPending || approved) && (
            <View style={{ gap: 8 }}>
              <Text style={wiz.sectionLabel}>{screenText('copyUploads')}</Text>
              {statusItems.map(item => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  onPress={() => setSummaryDetail({ title: item.label, rows: item.rows, imageUri: item.imageUri })}
                  style={({ pressed }) => [
                    wiz.summaryRow,
                    item.done ? wiz.summaryRowDone : wiz.summaryRowPending,
                    pressed && { opacity: 0.8 },
                  ]}>
                  <View style={[wiz.statusDot, { backgroundColor: item.done ? theme.emerald : theme.gold }]}>
                    <Icon name={item.done ? 'check' : 'clock'} size={14} color={item.done ? '#FFFFFF' : theme.teal} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={wiz.summaryRowTitle}>{item.label}</Text>
                    <Text style={styles.muted} numberOfLines={1}>{item.sub}</Text>
                  </View>
                  <SvgXml xml={CHEVRON_RIGHT_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
                </Pressable>
              ))}
            </View>
          )}

          {/* Safety Academy while waiting for dispatch approval */}
          {isPending && (
            <View style={{ padding: 15, borderRadius: 16, backgroundColor: theme.surface, gap: 10, borderWidth: 1, borderColor: theme.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: theme.goldSoft, borderWidth: 1, borderColor: theme.gold, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="shield" size={20} color={theme.teal} />
                </View>
                <Text style={[styles.heading, { fontSize: 16.5, flex: 1 }]}>{screenText('uiPartnerSafetyAcademy')}</Text>
              </View>
              <Text style={styles.body}>{screenText('uiAskForTheRiderSFourDigit')}</Text>
              {academyDone ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="check" size={18} color={theme.emerald} />
                  <Text accessibilityLiveRegion="polite" style={[styles.body, { color: theme.emerald, fontFamily: 'PlusJakartaSans_700Bold' }]}>
                    {screenText('uiModuleCompleted')}
                  </Text>
                </View>
              ) : (
                <Button secondary icon="shield" label={screenText('uiIUnderstand')} disabled={!academyKey} onPress={() => void completeAcademy()} />
              )}
              {academyError && <Text accessibilityRole="alert" style={styles.error}>{screenText('uiCouldNotSaveProgressOnThisDevice')}</Text>}
            </View>
          )}

          {/* Deep Ceylon Teal bottom action button */}
          {isPending && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={screenText('copyContactInfo')}
              onPress={() =>
                setSummaryDetail({
                  title: 'Contact & driver details',
                  rows: [
                    ['Full name', check.fullName ?? '—'],
                    ['Vehicle class', selectedCategory?.name ?? check.categoryCode ?? '—'],
                    ['Vehicle', `${check.colour ?? ''} ${check.vehicle ?? ''}`.trim() || '—'],
                    ['Licence plate', check.plate ?? '—'],
                  ],
                })
              }
              style={({ pressed }) => ({
                width: '100%',
                minHeight: 52,
                borderRadius: 12,
                backgroundColor: theme.teal,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 4,
                opacity: pressed ? 0.85 : 1,
              })}>
              <Text style={{ color: '#FFFFFF', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15 }}>
                {screenText('uiDone')}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Summary Item Detail Sheet */}
        <Modal visible={Boolean(summaryDetail)} transparent animationType="fade" onRequestClose={() => setSummaryDetail(null)}>
          <Pressable style={wiz.backdrop} onPress={() => setSummaryDetail(null)}>
            <Pressable style={wiz.sheet} onPress={() => {}}>
              <View style={wiz.sheetHandle} />
              <Text style={wiz.sheetTitle}>{summaryDetail?.title}</Text>
              {!!summaryDetail?.imageUri && (
                <Image
                  source={{ uri: summaryDetail.imageUri }}
                  style={{ width: '100%', height: 170, borderRadius: 14, backgroundColor: theme.surface2 }}
                  resizeMode="cover"
                />
              )}
              <View style={{ gap: 8 }}>
                {summaryDetail?.rows.map(([k, v]) => (
                  <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                    <Text style={styles.muted}>{k}</Text>
                    <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', flexShrink: 1, textAlign: 'right', color: theme.teal }]}>{v}</Text>
                  </View>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiDone')}
                onPress={() => setSummaryDetail(null)}
                style={({ pressed }) => ({
                  width: '100%',
                  minHeight: 52,
                  borderRadius: 12,
                  backgroundColor: theme.teal,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.85 : 1,
                })}>
                <Text style={{ color: '#FFFFFF', fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15 }}>{screenText('uiDone')}</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>

        {languageSheetModal}
      </View>
    );
  }

  // =========================================================================
  // EDITABLE 8-STEP DRIVER REGISTRATION WIZARD
  // =========================================================================
  const progressWidth = barAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={wiz.shell}>
      {/* Emerald "Changes saved." confirmation bar */}
      {savedToast && (
        <View accessibilityLiveRegion="polite" style={wiz.savedBar}>
          <View style={wiz.savedCheckCircle}>
            <Icon name="check" size={14} color={theme.emerald} />
          </View>
          <Text style={wiz.savedBarText}>{screenText('copySaved')}</Text>
        </View>
      )}

      {/* Top Navigation Bar (Back + Centered Title + Globe Language Picker) */}
      <View style={wiz.header}>
        {step > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={screenText('uiBack')}
            disabled={busy}
            onPress={() => { setError(''); setStep(s => Math.max(0, s - 1)); }}
            style={({ pressed }) => [wiz.circleBtn, pressed && { opacity: 0.72 }]}>
            <SvgXml xml={BACK_ARROW_SVG.replaceAll('currentColor', theme.teal)} width={19} height={19} />
          </Pressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
        <Text numberOfLines={1} style={wiz.headerTitle}>{STEP_TITLES[step]}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={screenText('uiSelectLanguage')}
          onPress={() => setLangModal(true)}
          style={({ pressed }) => [wiz.circleBtn, pressed && { opacity: 0.72 }]}>
          <Icon name="globe" size={19} color={theme.teal} />
        </Pressable>
      </View>

      {/* Full-width Step X/8 Progress Strip */}
      <View style={wiz.progressStrip} accessible accessibilityLabel={`Step ${step + 1} of ${TOTAL_STEPS}`}>
        <Text style={wiz.stepLabel}>{screenText('copyStepOf')} {step + 1}/{TOTAL_STEPS}</Text>
        <View style={wiz.progressTrack}>
          <Animated.View style={[wiz.progressFill, { width: progressWidth }]} />
        </View>
      </View>

      {/* Reviewer / Expired notice when resubmitting */}
      {(check.status === 'rejected' || check.status === 'expired') && (
        <View style={{ paddingHorizontal: 18, paddingTop: 14 }}>
          <View style={wiz.alertNote}>
            <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', color: '#991B1B', fontSize: 13.5 }]}>
              {check.status === 'rejected' ? screenText('uiCorrectionsNeeded') : screenText('uiRenewYourDocuments')}
            </Text>
            {!!check.reason && <Text style={[styles.muted, { color: '#7F1D1D', marginTop: 2 }]}>{check.reason}</Text>}
          </View>
        </View>
      )}

      {/* Step Content */}
      <View style={wiz.body}>
        <Reveal key={step} duration={220}>
          {/* ─── STEP 1/8: Personal details ─── */}
          {step === 0 && (
            <View style={{ gap: 14 }}>
              <Text style={wiz.prompt}>
                {screenText('copyLicenceName')}
              </Text>
              <FloatingInput
                label={screenText('uiFullNameOnLicence')}
                placeholder="e.g. Nuwan Bandara"
                autoCapitalize="words"
                autoComplete="name"
                maxLength={80}
                editable={!busy}
                value={details.fullName}
                onChangeText={v => setDetails(prev => ({ ...prev, fullName: v }))}
              />
              <FloatingInput
                label={screenText('uiNicPassportNumberOptional')}
                placeholder="e.g. 199512345678 or 951234567V"
                autoCapitalize="characters"
                maxLength={20}
                editable={!busy}
                value={extras.nic}
                onChangeText={v => persistDraft({ ...extras, nic: v })}
              />
              <FloatingInput
                label={screenText('uiReferralCodeOptional')}
                placeholder={screenText('uiEnterDriverReferralCode')}
                autoCapitalize="characters"
                maxLength={20}
                editable={!busy}
                value={extras.referral}
                onChangeText={v => persistDraft({ ...extras, referral: v })}
              />
            </View>
          )}

          {/* ─── STEP 2/8: Set profile picture ─── */}
          {step === 1 && (
            <View style={{ gap: 16 }}>
              <View style={{ gap: 8 }}>
                <Text style={wiz.prompt}>
                  {screenText('copyPhotoGuide')}
                </Text>
                <Text style={wiz.bullet}>{screenText('copyPhotoRules')}</Text>
              </View>

              <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                <View style={wiz.avatarOuter}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={profilePhoto ? 'Replace profile picture' : 'Add profile picture'}
                    disabled={busy}
                    onPress={() =>
                      setPhotoSheet({
                        title: 'Set profile picture',
                        subtitle: 'Face forward in bright, even lighting.',
                        onCamera: () => void uploadIdentityPhoto('profile', true),
                        onGallery: () => void uploadIdentityPhoto('profile', false),
                      })
                    }
                    style={({ pressed }) => [wiz.avatarTouch, pressed && { opacity: 0.85 }]}>
                    {profilePhoto ? (
                      <Image
                        source={{ uri: 'data:image/jpeg;base64,' + profilePhoto }}
                        style={wiz.avatarImg}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={wiz.avatarEmpty}>
                        <Icon name="user" size={46} color={theme.teal} />
                      </View>
                    )}
                  </Pressable>

                  {profilePhoto ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={screenText('uiRemoveProfilePicture')}
                      disabled={busy}
                      onPress={() => setProfilePhoto(null)}
                      style={({ pressed }) => [wiz.avatarActionBadge, { backgroundColor: theme.surface, borderColor: theme.border }, pressed && { opacity: 0.78 }]}>
                      <SvgXml xml={TRASH_SVG.replaceAll('currentColor', theme.danger)} width={20} height={20} />
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={screenText('takeProfile')}
                      disabled={busy}
                      onPress={() =>
                        setPhotoSheet({
                          title: 'Set profile picture',
                          subtitle: 'Face forward in bright, even lighting.',
                          onCamera: () => void uploadIdentityPhoto('profile', true),
                          onGallery: () => void uploadIdentityPhoto('profile', false),
                        })
                      }
                      style={({ pressed }) => [wiz.avatarActionBadge, { backgroundColor: theme.teal, borderColor: theme.surface }, pressed && { opacity: 0.82 }]}>
                      <SvgXml xml={CAMERA_PLUS_SVG.replaceAll('currentColor', '#FFFFFF')} width={22} height={22} />
                    </Pressable>
                  )}
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    secondary
                    disabled={busy}
                    label={screenText('uiCamera')}
                    onPress={() => void uploadIdentityPhoto('profile', true)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    secondary
                    disabled={busy}
                    label={screenText('uiGallery')}
                    onPress={() => void uploadIdentityPhoto('profile', false)}
                  />
                </View>
              </View>
            </View>
          )}

          {/* ─── STEP 3/8: Add contact details ─── */}
          {step === 2 && (
            <View style={{ gap: 12 }}>
              <Text style={wiz.prompt}>{screenText('copyAddressNeeded')}</Text>

              <FloatingInput
                label={screenText('uiAddressLine1')}
                placeholder={screenText('uiAddressLine1')}
                editable={!busy}
                value={extras.address1}
                onChangeText={v => persistDraft({ ...extras, address1: v })}
              />
              <FloatingInput
                label={screenText('uiAddressLine2Optional')}
                placeholder={screenText('uiAddressLine2Optional')}
                editable={!busy}
                value={extras.address2}
                onChangeText={v => persistDraft({ ...extras, address2: v })}
              />

              {/* Province dropdown */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiStateOrProvince')}
                disabled={busy}
                onPress={() =>
                  openPicker({
                    title: 'State / Province',
                    selected: extras.province,
                    options: Object.keys(SL_PROVINCES).map(p => ({ label: p })),
                    onSelect: val => persistDraft({ ...extras, province: val, district: '', city: '' }),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, pressed && { opacity: 0.8 }]}>
                <View style={{ flex: 1 }}>
                  {!!extras.province && <Text style={wiz.floatingLabel}>{screenText('copyProvince')}</Text>}
                  <Text style={[wiz.dropdownValue, !extras.province && { color: theme.muted }]}>
                    {extras.province || 'State/Province'}
                  </Text>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              {/* District dropdown */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiDistrict')}
                disabled={busy || !extras.province}
                onPress={() =>
                  openPicker({
                    title: 'District',
                    selected: extras.district,
                    options: districtsForProvince.map(d => ({ label: d })),
                    onSelect: val => persistDraft({ ...extras, district: val, city: '' }),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, !extras.province && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}>
                <View style={{ flex: 1 }}>
                  {!!extras.district && <Text style={wiz.floatingLabel}>{screenText('copyDistrict')}</Text>}
                  <Text style={[wiz.dropdownValue, !extras.district && { color: theme.muted }]}>
                    {extras.district || 'District'}
                  </Text>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              {/* City dropdown (with custom search entry) */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiCity')}
                disabled={busy || !extras.district}
                onPress={() =>
                  openPicker({
                    title: 'City',
                    selected: extras.city,
                    allowCustom: true,
                    options: citiesForDistrict.map(c => ({ label: c })),
                    onSelect: val => persistDraft({ ...extras, city: val }),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, !extras.district && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}>
                <View style={{ flex: 1 }}>
                  {!!extras.city && <Text style={wiz.floatingLabel}>{screenText('copyTown')}</Text>}
                  <Text style={[wiz.dropdownValue, !extras.city && { color: theme.muted }]}>
                    {extras.city || 'City'}
                  </Text>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              <FloatingInput
                label={screenText('uiEmailOptional')}
                placeholder={screenText('uiEmailOptional')}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                value={extras.contactEmail}
                onChangeText={v => persistDraft({ ...extras, contactEmail: v })}
              />
              <FloatingInput
                label={screenText('uiSecondaryMobileNumberOptional')}
                placeholder={screenText('uiSecondaryMobileNumberOptional')}
                keyboardType="phone-pad"
                maxLength={15}
                editable={!busy}
                value={extras.secondaryPhone}
                onChangeText={v => persistDraft({ ...extras, secondaryPhone: v })}
              />
            </View>
          )}

          {/* ─── STEP 4/8: What kind of vehicle do you drive? (2-column grid) ─── */}
          {step === 3 && (
            <View style={{ gap: 14 }}>
              <Text style={wiz.prompt}>{screenText('copyVehicleKind')}</Text>
              {categoryError ? (
                <Button secondary label={screenText('uiRetryVehicleClasses')} onPress={() => setCategoryAttempt(v => v + 1)} />
              ) : categories.length === 0 ? (
                <Text style={styles.muted}>{screenText('uiCheckingAvailableVehicleClasses')}</Text>
              ) : (
                <View style={{ gap: 12 }}>
                  {categoryRows.map(([left, right]) => (
                    <View key={left.code} style={{ flexDirection: 'row', gap: 12 }}>
                      {[left, right].map((item, colIdx) => {
                        if (!item) return <View key={`spacer-${colIdx}`} style={{ flex: 1 }} />;
                        const active = category === item.code;
                        const sprite = vehicleSprites[vehicleSpriteKey(item.code)];
                        return (
                          <Pressable
                            key={item.code}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: active }}
                            onPress={() => setCategory(item.code)}
                            style={({ pressed }) => [
                              wiz.vehicleTile,
                              active && wiz.vehicleTileActive,
                              pressed && { transform: [{ scale: 0.98 }] },
                            ]}>
                            {active && (
                              <View style={wiz.vehicleSelectedDot}>
                                <Icon name="check" size={12} color="#FFFFFF" />
                              </View>
                            )}
                            <View style={[wiz.vehicleSpriteWrap, active && { backgroundColor: theme.surface }]}>
                              {item.imageUrl ? (
                                <Image
                                  source={{ uri: item.imageUrl }}
                                  style={{ width: 68, height: 50, borderRadius: 10 }}
                                  resizeMode="contain"
                                />
                              ) : (
                                <SvgXml xml={sprite} width={68} height={50} />
                              )}
                            </View>
                            <Text style={[wiz.vehicleTileName, active && { color: theme.teal }]} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.muted}>{item.seats} {screenText('copySeatTotal')}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* ─── STEP 5/8: Enter vehicle details ─── */}
          {step === 4 && (
            <View style={{ gap: 12 }}>
              {!!selectedCategory && (
                <View style={wiz.selectedVehiclePill}>
                  <SvgXml xml={vehicleSprites[vehicleSpriteKey(selectedCategory.code)]} width={44} height={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }]}>
                      {selectedCategory.name}
                    </Text>
                    <Text style={styles.muted}>{selectedCategory.seats} {screenText('copySeatPassenger')}</Text>
                  </View>
                  <Pressable onPress={() => setStep(3)} hitSlop={8}>
                    <Text style={[styles.authLink, { fontSize: 13 }]}>{screenText('copyChange')}</Text>
                  </Pressable>
                </View>
              )}

              <Text style={wiz.prompt}>{screenText('copyVehicleInfo')}</Text>

              {/* Make (Brand) */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiMakeBrand')}
                disabled={busy}
                onPress={() =>
                  openPicker({
                    title: 'Make (Brand)',
                    selected: extras.make,
                    allowCustom: true,
                    options: Object.keys(VEHICLE_MAKES).map(m => ({ label: m })),
                    onSelect: val => updateVehicleSpec({ make: val, model: '' }),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, pressed && { opacity: 0.8 }]}>
                <View style={{ flex: 1 }}>
                  {!!extras.make && <Text style={wiz.floatingLabel}>{screenText('copyBrand')}</Text>}
                  <Text style={[wiz.dropdownValue, !extras.make && { color: theme.muted }]}>
                    {extras.make || 'Make (Brand)'}
                  </Text>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              {/* Model */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiModel')}
                disabled={busy}
                onPress={() =>
                  openPicker({
                    title: 'Model',
                    selected: extras.model,
                    allowCustom: true,
                    options: (modelsForMake.length ? modelsForMake : ['RE 4S', 'Alto', 'Wagon R', 'Axio', 'Prius', 'Fit', 'KDH', 'Dio']).map(m => ({ label: m })),
                    onSelect: val => updateVehicleSpec({ model: val }),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, pressed && { opacity: 0.8 }]}>
                <View style={{ flex: 1 }}>
                  {!!extras.model && <Text style={wiz.floatingLabel}>{screenText('copyModel')}</Text>}
                  <Text style={[wiz.dropdownValue, !extras.model && { color: theme.muted }]}>
                    {extras.model || 'Model'}
                  </Text>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              {/* Year of manufacture */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiYearOfManufacture')}
                disabled={busy}
                onPress={() =>
                  openPicker({
                    title: 'Year of manufacture',
                    selected: extras.year,
                    options: YEARS.map(y => ({ label: y })),
                    onSelect: val => updateVehicleSpec({ year: val }),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, pressed && { opacity: 0.8 }]}>
                <View style={{ flex: 1 }}>
                  {!!extras.year && <Text style={wiz.floatingLabel}>{screenText('copyMadeYear')}</Text>}
                  <Text style={[wiz.dropdownValue, !extras.year && { color: theme.muted }]}>
                    {extras.year || 'Year of manufacture'}
                  </Text>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              {/* Colour */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={screenText('uiColour')}
                disabled={busy}
                onPress={() =>
                  openPicker({
                    title: 'Colour',
                    selected: details.colour,
                    allowCustom: true,
                    options: VEHICLE_COLOURS.map(c => ({ label: c.name, colorHex: c.hex })),
                    onSelect: val => setDetails(prev => ({ ...prev, colour: val })),
                  })
                }
                style={({ pressed }) => [wiz.dropdown, pressed && { opacity: 0.8 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  {!!details.colour && (() => {
                    const swatch = VEHICLE_COLOURS.find(c => c.name.toLowerCase() === details.colour.toLowerCase());
                    return swatch ? (
                      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: swatch.hex, borderWidth: 1, borderColor: 'rgba(11,63,54,0.22)' }} />
                    ) : null;
                  })()}
                  <View style={{ flex: 1 }}>
                    {!!details.colour && <Text style={wiz.floatingLabel}>{screenText('copyColour')}</Text>}
                    <Text style={[wiz.dropdownValue, !details.colour && { color: theme.muted }]}>
                      {details.colour || 'Colour'}
                    </Text>
                  </View>
                </View>
                <SvgXml xml={CHEVRON_DOWN_SVG.replaceAll('currentColor', theme.muted)} width={18} height={18} />
              </Pressable>

              {/* License plate number */}
              <View style={{ gap: 5 }}>
                <FloatingInput
                  label={screenText('uiRegistrationNumber')}
                  placeholder={screenText('uiLicensePlateNumber')}
                  autoCapitalize="characters"
                  maxLength={18}
                  editable={!busy}
                  invalid={details.plate.trim().length > 0 && !isPlateValid(details.plate)}
                  value={details.plate}
                  onChangeText={v => setDetails(prev => ({ ...prev, plate: formatPlateInput(v) }))}
                />
                {details.plate.trim().length > 0 && !isPlateValid(details.plate) ? (
                  <Text style={[styles.error, { fontSize: 12, paddingHorizontal: 4 }]}>
                    {screenText('copyPlateHelp')}
                  </Text>
                ) : (
                  <Text style={[styles.muted, { fontSize: 12, paddingHorizontal: 4 }]}>
                    {screenText('copyPlateExample')}
                  </Text>
                )}
              </View>
            </View>
          )}

          {/* ─── STEP 6/8: Upload documents ─── */}
          {step === 5 && (
            <View style={{ gap: 18 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <Text style={[wiz.prompt, { flex: 1 }]}>
                  {screenText('copyDocGuide')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setClearGuideOpen(true)}
                  style={({ pressed }) => [wiz.tipChip, pressed && { opacity: 0.78 }]}>
                  <SvgXml xml={BULB_SVG.replaceAll('currentColor', theme.teal)} width={14} height={14} />
                  <Text style={wiz.tipChipText}>{screenText('copyTips')}</Text>
                </Pressable>
              </View>

              {/* 1. Driver's licence */}
              <View style={{ gap: 10 }}>
                <Text style={wiz.docHeading}>{screenText('copyLicence')}</Text>
                <Text style={wiz.bullet}>
                  {screenText('copyLetter')}
                </Text>
                <DocUploadRow
                  label={screenText('uiDriverSLicenceFront')}
                  photo={photos.licence}
                  disabled={busy}
                  onPick={() =>
                    setPhotoSheet({
                      title: "Driver's licence - Front",
                      subtitle: 'Ensure name and expiry date are clearly readable.',
                      onCamera: () => void chooseDocument('licence', true),
                      onGallery: () => void chooseDocument('licence', false),
                    })
                  }
                  onDelete={() => setPhotos(prev => { const next = { ...prev }; delete next.licence; return next; })}
                />
                <DocUploadRow
                  label={screenText('rearOptional')}
                  photo={licenceRearPhoto ? { uri: licenceRearPhoto.uri, fileName: licenceRearPhoto.fileName, base64: '' } : undefined}
                  disabled={busy}
                  onPick={() =>
                    setPhotoSheet({
                      title: "Driver's licence - Rear",
                      subtitle: 'Optional back side of your driving licence card.',
                      onCamera: () => void chooseOptionalLocalDocument('licenceRear', true),
                      onGallery: () => void chooseOptionalLocalDocument('licenceRear', false),
                    })
                  }
                  onDelete={() => setLicenceRearPhoto(null)}
                />
                <FloatingInput
                  label={screenText('uiLicenceNumberOptional')}
                  placeholder={screenText('uiLicenceNumberOptional')}
                  autoCapitalize="characters"
                  maxLength={24}
                  editable={!busy}
                  value={extras.licenceNo}
                  onChangeText={v => persistDraft({ ...extras, licenceNo: v })}
                />
                <DateFieldRow
                  label={screenText('uiExpiryDate')}
                  value={details.licenceUntil}
                  disabled={busy}
                  onChange={v => setDetails(prev => ({ ...prev, licenceUntil: formatDateTyping(v, prev.licenceUntil) }))}
                  onOpenPicker={() =>
                    setDatePicker({
                      title: "Driver's licence expiry",
                      current: details.licenceUntil,
                      onConfirm: formatted => setDetails(prev => ({ ...prev, licenceUntil: formatted })),
                    })
                  }
                />
              </View>

              {/* 2. Vehicle insurance policy */}
              <View style={{ gap: 10 }}>
                <Text style={wiz.docHeading}>{screenText('copyInsurance')}</Text>
                <DocUploadRow
                  label={screenText('uiInsuranceCardFront')}
                  photo={photos.insurance}
                  disabled={busy}
                  onPick={() =>
                    setPhotoSheet({
                      title: 'Insurance card - Front',
                      subtitle: 'Include policy validity dates and vehicle number.',
                      onCamera: () => void chooseDocument('insurance', true),
                      onGallery: () => void chooseDocument('insurance', false),
                    })
                  }
                  onDelete={() => setPhotos(prev => { const next = { ...prev }; delete next.insurance; return next; })}
                />
                <DateFieldRow
                  label={screenText('uiExpiryDate')}
                  value={details.insuranceUntil}
                  disabled={busy}
                  onChange={v => setDetails(prev => ({ ...prev, insuranceUntil: formatDateTyping(v, prev.insuranceUntil) }))}
                  onOpenPicker={() =>
                    setDatePicker({
                      title: 'Insurance policy expiry',
                      current: details.insuranceUntil,
                      onConfirm: formatted => setDetails(prev => ({ ...prev, insuranceUntil: formatted })),
                    })
                  }
                />
              </View>

              {/* 3. Vehicle revenue licence / registration (required server field: registration) */}
              <View style={{ gap: 10 }}>
                <Text style={wiz.docHeading}>{screenText('copyRevenue')}</Text>
                <DocUploadRow
                  label={screenText('annualLicence')}
                  photo={photos.registration}
                  disabled={busy}
                  onPick={() =>
                    setPhotoSheet({
                      title: 'Revenue licence / Registration',
                      subtitle: 'Place flat so the vehicle plate number is clearly readable.',
                      onCamera: () => void chooseDocument('registration', true),
                      onGallery: () => void chooseDocument('registration', false),
                    })
                  }
                  onDelete={() => setPhotos(prev => { const next = { ...prev }; delete next.registration; return next; })}
                />
                <DateFieldRow
                  label={screenText('optionalExpiry')}
                  value={extras.revenueUntil}
                  disabled={busy}
                  optional
                  onChange={v => persistDraft({ ...extras, revenueUntil: formatDateTyping(v, extras.revenueUntil) })}
                  onOpenPicker={() =>
                    setDatePicker({
                      title: 'Revenue licence expiry',
                      current: extras.revenueUntil,
                      onConfirm: formatted => persistDraft({ ...extras, revenueUntil: formatted }),
                    })
                  }
                />
              </View>

              {/* 4. Vehicle registration document (optional local attachment matching screenshot) */}
              <View style={{ gap: 10 }}>
                <Text style={wiz.docHeading}>{screenText('copyRegistration')}</Text>
                <DocUploadRow
                  label={screenText('registrationOpt')}
                  photo={crDocPhoto ? { uri: crDocPhoto.uri, fileName: crDocPhoto.fileName, base64: '' } : undefined}
                  disabled={busy}
                  onPick={() =>
                    setPhotoSheet({
                      title: 'Vehicle registration document',
                      subtitle: 'Optional CR / vehicle registration certificate photo.',
                      onCamera: () => void chooseOptionalLocalDocument('crDoc', true),
                      onGallery: () => void chooseOptionalLocalDocument('crDoc', false),
                    })
                  }
                  onDelete={() => setCrDocPhoto(null)}
                />
              </View>

              {/* 5. Vehicle ownership details */}
              <View style={{ gap: 10 }}>
                <Text style={wiz.docHeading}>{screenText('copyOwnership')}</Text>
                <Text style={styles.muted}>{screenText('copyOwner')} {vehicleTitle}?</Text>
                {([
                  ['yes', "Yes, I'm the owner"],
                  ['no', "No, I'm not"],
                ] as const).map(([val, lbl]) => {
                  const selected = extras.isOwner === val;
                  return (
                    <Pressable
                      key={val}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => persistDraft({ ...extras, isOwner: val })}
                      style={wiz.radioRow}>
                      <View style={[wiz.radioRing, selected && wiz.radioRingActive]}>
                        {selected && <View style={wiz.radioDot} />}
                      </View>
                      <Text style={[styles.body, { fontFamily: selected ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium' }]}>
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* ─── STEP 7/8: Take vehicle photos ─── */}
          {step === 6 && (
            <View style={{ gap: 16 }}>
              <View style={{ gap: 6 }}>
                <Text style={wiz.prompt}>
                  {screenText('copyVehiclePhotos')}
                </Text>
                <Text style={wiz.bullet}>{screenText('copyVisiblePlate')}</Text>
              </View>

              {/* Required front vehicle photo card */}
              <View style={wiz.guideCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={screenText('frontTake')}
                  disabled={busy}
                  onPress={() =>
                    setPhotoSheet({
                      title: 'Vehicle front photo',
                      subtitle: 'Stand in front of the vehicle so the full plate is visible.',
                      onCamera: () => void uploadIdentityPhoto('vehicle', true),
                      onGallery: () => void uploadIdentityPhoto('vehicle', false),
                    })
                  }
                  style={{ position: 'relative', backgroundColor: '#EDF4F0' }}>
                  {vehiclePhoto ? (
                    <Image
                      source={{ uri: 'data:image/jpeg;base64,' + vehiclePhoto }}
                      style={{ width: '100%', height: 176 }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 8 }}>
                      <SvgXml xml={frontGuideSvg} width="100%" height={152} />
                      <View style={wiz.anglePill}>
                        <SvgXml xml={BULB_SVG.replaceAll('currentColor', '#D97706')} width={13} height={13} />
                        <Text style={wiz.anglePillText}>{screenText('copyAngle')}</Text>
                      </View>
                    </View>
                  )}
                </Pressable>
                <View style={wiz.guideFooter}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() =>
                      setPhotoSheet({
                        title: 'Vehicle front photo',
                        subtitle: 'Stand in front of the vehicle so the full plate is visible.',
                        onCamera: () => void uploadIdentityPhoto('vehicle', true),
                        onGallery: () => void uploadIdentityPhoto('vehicle', false),
                      })
                    }
                    style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.78 }]}>
                    <Text style={wiz.guideFooterTitle}>{screenText('copyFront')}</Text>
                    <Text style={styles.muted}>
                      {vehiclePhoto ? 'Uploaded ✓ · Tap to replace' : 'Required · Plate clearly visible'}
                    </Text>
                  </Pressable>
                  {vehiclePhoto ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={screenText('uiRemoveVehicleFrontPhoto')}
                      disabled={busy}
                      onPress={() => setVehiclePhoto(null)}
                      hitSlop={10}
                      style={({ pressed }) => [{ padding: 6 }, pressed && { opacity: 0.7 }]}>
                      <SvgXml xml={TRASH_SVG.replaceAll('currentColor', theme.danger)} width={20} height={20} />
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={screenText('frontUpload')}
                      disabled={busy}
                      onPress={() =>
                        setPhotoSheet({
                          title: 'Vehicle front photo',
                          subtitle: 'Stand in front of the vehicle so the full plate is visible.',
                          onCamera: () => void uploadIdentityPhoto('vehicle', true),
                          onGallery: () => void uploadIdentityPhoto('vehicle', false),
                        })
                      }
                      hitSlop={10}
                      style={({ pressed }) => [{ padding: 6 }, pressed && { opacity: 0.7 }]}>
                      <SvgXml xml={FILE_UPLOAD_SVG.replaceAll('currentColor', theme.teal)} width={22} height={22} />
                    </Pressable>
                  )}
                </View>
              </View>

              {/* Optional side/interior vehicle photo card */}
              <View style={wiz.guideCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={screenText('sideTake')}
                  disabled={busy}
                  onPress={() =>
                    setPhotoSheet({
                      title: 'Vehicle side / interior photo',
                      subtitle: 'Optional clean view of your vehicle side or passenger seats.',
                      onCamera: () => void uploadIdentityPhoto('interior', true),
                      onGallery: () => void uploadIdentityPhoto('interior', false),
                    })
                  }
                  style={{ position: 'relative', backgroundColor: '#EDF4F0' }}>
                  {interiorPhotoUri ? (
                    <Image
                      source={{ uri: interiorPhotoUri }}
                      style={{ width: '100%', height: 150 }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 8 }}>
                      <SvgXml xml={VEHICLE_SIDE_GUIDE_SVG} width="100%" height={134} />
                      <View style={wiz.anglePill}>
                        <SvgXml xml={BULB_SVG.replaceAll('currentColor', '#D97706')} width={13} height={13} />
                        <Text style={wiz.anglePillText}>{screenText('copyOptional')}</Text>
                      </View>
                    </View>
                  )}
                </Pressable>
                <View style={wiz.guideFooter}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() =>
                      setPhotoSheet({
                        title: 'Vehicle side / interior photo',
                        subtitle: 'Optional clean view of your vehicle side or passenger seats.',
                        onCamera: () => void uploadIdentityPhoto('interior', true),
                        onGallery: () => void uploadIdentityPhoto('interior', false),
                      })
                    }
                    style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.78 }]}>
                    <Text style={wiz.guideFooterTitle}>{screenText('copySide')}</Text>
                    <Text style={styles.muted}>{interiorPhotoUri ? 'Added ✓ · Tap to replace' : 'Optional extra view'}</Text>
                  </Pressable>
                  {interiorPhotoUri ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={screenText('sideClear')}
                      disabled={busy}
                      onPress={() => setInteriorPhotoUri(null)}
                      hitSlop={10}
                      style={({ pressed }) => [{ padding: 6 }, pressed && { opacity: 0.7 }]}>
                      <SvgXml xml={TRASH_SVG.replaceAll('currentColor', theme.danger)} width={20} height={20} />
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={screenText('sideUpload')}
                      disabled={busy}
                      onPress={() =>
                        setPhotoSheet({
                          title: 'Vehicle side / interior photo',
                          subtitle: 'Optional clean view of your vehicle side or passenger seats.',
                          onCamera: () => void uploadIdentityPhoto('interior', true),
                          onGallery: () => void uploadIdentityPhoto('interior', false),
                        })
                      }
                      hitSlop={10}
                      style={({ pressed }) => [{ padding: 6 }, pressed && { opacity: 0.7 }]}>
                      <SvgXml xml={FILE_UPLOAD_SVG.replaceAll('currentColor', theme.muted)} width={22} height={22} />
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          )}

          {/* ─── STEP 8/8: Commission card & submit ─── */}
          {step === 7 && (
            <View style={{ gap: 14 }}>
              <Text style={wiz.prompt}>
                {screenText('copyCardPay')}
              </Text>

              <View style={{ padding: 14, borderRadius: 16, backgroundColor: theme.surface, borderWidth: 1.4, borderColor: cards.length ? theme.emeraldBorder : theme.dangerBorder, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal, flex: 1 }]}>
                    {screenText('ui3CommissionPayoutCard')}
                  </Text>
                  <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, backgroundColor: cards.length ? theme.emeraldSoft : theme.dangerSoft }}>
                    <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: cards.length ? theme.emerald : theme.danger }}>
                      {cards.length ? screenText('uiSaved') : screenText('uiRequired')}
                    </Text>
                  </View>
                </View>
                <SavedCards cards={cards} onChange={setCards} mode="driver" onCardAdded={flashSaved} />
              </View>

              {/* Compact Visual Summary Card with quick edit links */}
              <View style={wiz.reviewBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  {profilePhoto && (
                    <Image
                      source={{ uri: 'data:image/jpeg;base64,' + profilePhoto }}
                      style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: theme.gold }}
                    />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.heading, { fontSize: 17 }]} numberOfLines={1}>{details.fullName}</Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {selectedCategory?.name ?? category} · {details.colour} {details.vehicle}
                    </Text>
                    <Text style={[styles.body, { fontFamily: 'JetBrainsMono_700Bold', fontSize: 13, color: theme.teal }]}>
                      {details.plate.trim().toUpperCase()}
                    </Text>
                  </View>
                  <Pressable onPress={() => setStep(4)} hitSlop={8}>
                    <Text style={[styles.authLink, { fontSize: 12.5 }]}>{screenText('copyEdit')}</Text>
                  </Pressable>
                </View>

                {vehiclePhoto && (
                  <Image
                    source={{ uri: 'data:image/jpeg;base64,' + vehiclePhoto }}
                    style={{ width: '100%', height: 112, borderRadius: 14 }}
                    resizeMode="cover"
                  />
                )}

                <View style={{ gap: 7 }}>
                  {([
                    {
                      label: `Driver's licence (exp ${formatDisplayDate(details.licenceUntil)})`,
                      ok: Boolean(photos.licence) && isValidFutureIsoDate(details.licenceUntil),
                      targetStep: 5,
                    },
                    {
                      label: `Insurance policy (exp ${formatDisplayDate(details.insuranceUntil)})`,
                      ok: Boolean(photos.insurance) && isValidFutureIsoDate(details.insuranceUntil),
                      targetStep: 5,
                    },
                    {
                      label: `Revenue licence (${extras.isOwner === 'yes' ? 'Owner' : 'Non-owner'})`,
                      ok: Boolean(photos.registration),
                      targetStep: 5,
                    },
                    {
                      label: `Vehicle front photo`,
                      ok: Boolean(vehiclePhoto),
                      targetStep: 6,
                    },
                    {
                      label: `Commission card (${cards[0] ? `${cards[0].brand} •••• ${cards[0].last4}` : 'Add above'})`,
                      ok: cards.length > 0,
                      targetStep: 7,
                    },
                  ]).map(item => (
                    <Pressable
                      key={item.label}
                      accessibilityRole="button"
                      disabled={busy || item.targetStep === 7}
                      onPress={() => setStep(item.targetStep)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}>
                      <Icon name={item.ok ? 'check' : 'clock'} size={16} color={item.ok ? theme.emerald : '#D97706'} />
                      <Text style={[styles.body, { fontSize: 13.5, flex: 1 }]}>{item.label}</Text>
                      {item.targetStep !== 7 && (
                        <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }}>{screenText('copyEdit')}</Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          )}

          {!!error && (
            <View style={wiz.alertNote}>
              <Text accessibilityRole="alert" style={[styles.error, { fontSize: 13.5 }]}>{error}</Text>
            </View>
          )}

          {/* Primary Action Button (centered label + trailing arrow / check) */}
          <View style={{ paddingTop: 6 }}>
            {step < TOTAL_STEPS - 1 ? (
              <WizardCta
                label={step <= 1 ? 'Next' : 'Proceed'}
                trailing="arrow"
                disabled={busy || !stepReady}
                onPress={advanceStep}
              />
            ) : (
              <WizardCta
                label={busy ? screenText('uiPleaseWait') : 'Submit'}
                trailing="check"
                disabled={busy || !stepReady}
                onPress={() => void send()}
              />
            )}
          </View>
        </Reveal>
      </View>

      {/* Searchable Picker Bottom Sheet (Province, District, City, Make, Model, Year, Colour) */}
      <Modal visible={Boolean(picker)} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Pressable style={wiz.backdrop} onPress={() => setPicker(null)}>
            <Pressable style={[wiz.sheet, { maxHeight: '80%' }]} onPress={() => {}}>
              <View style={wiz.sheetHandle} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ width: 28 }} />
                <Text style={wiz.sheetTitle}>{picker?.title}</Text>
                <Pressable onPress={() => setPicker(null)} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}>
                  <Icon name="x" size={20} color={theme.teal} />
                </Pressable>
              </View>

              <View style={wiz.searchBox}>
                <TextInput
                  style={wiz.searchInput}
                  placeholder={screenText('uiSearch')}
                  placeholderTextColor={theme.muted}
                  value={pickerQuery}
                  onChangeText={setPickerQuery}
                  autoCorrect={false}
                />
                <Icon name="search" size={18} color={theme.muted} />
              </View>

              <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
                {filteredPickerOptions.map(opt => {
                  const isSel = picker?.selected.toLowerCase() === opt.label.toLowerCase();
                  return (
                    <Pressable
                      key={opt.label}
                      onPress={() => {
                        picker?.onSelect(opt.label);
                        setPicker(null);
                      }}
                      style={({ pressed }) => [wiz.pickerItem, isSel && { backgroundColor: theme.goldSoft }, pressed && { opacity: 0.72 }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        {!!opt.colorHex && (
                          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: opt.colorHex, borderWidth: 1, borderColor: 'rgba(11,63,54,0.22)' }} />
                        )}
                        <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold' }, isSel && { color: theme.teal }]}>
                          {opt.label}
                        </Text>
                      </View>
                      {isSel && <Icon name="check" size={17} color={theme.teal} />}
                    </Pressable>
                  );
                })}

                {picker?.allowCustom && pickerQuery.trim().length >= 2 && !filteredPickerOptions.some(o => o.label.toLowerCase() === pickerQuery.trim().toLowerCase()) && (
                  <Pressable
                    onPress={() => {
                      picker.onSelect(pickerQuery.trim());
                      setPicker(null);
                    }}
                    style={wiz.pickerItem}>
                    <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }]}>
                      {screenText('copyChooseValue')}{pickerQuery.trim()}&rdquo;
                    </Text>
                  </Pressable>
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Interactive Date Picker Bottom Sheet for Expiry Dates */}
      <ExpiryDateModal
        config={datePicker}
        onClose={() => setDatePicker(null)}
      />

      {/* Camera / Gallery Picker Sheet */}
      <Modal visible={Boolean(photoSheet)} transparent animationType="fade" onRequestClose={() => setPhotoSheet(null)}>
        <Pressable style={wiz.backdrop} onPress={() => setPhotoSheet(null)}>
          <Pressable style={wiz.sheet} onPress={() => {}}>
            <View style={wiz.sheetHandle} />
            <Text style={wiz.sheetTitle}>{photoSheet?.title}</Text>
            {!!photoSheet?.subtitle && <Text style={[styles.muted, { textAlign: 'center' }]}>{photoSheet.subtitle}</Text>}
            <View style={{ gap: 10, marginTop: 4 }}>
              <Button label={screenText('uiCamera')} onPress={() => photoSheet?.onCamera()} />
              <Button secondary label={screenText('uiGallery')} onPress={() => photoSheet?.onGallery()} />
              <Button secondary label={screenText('uiCancel')} onPress={() => setPhotoSheet(null)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* First-open "Take clear photos" Guidance Sheet */}
      <Modal visible={clearGuideOpen} transparent animationType="fade" onRequestClose={() => setClearGuideOpen(false)}>
        <Pressable style={wiz.backdrop} onPress={() => setClearGuideOpen(false)}>
          <Pressable style={wiz.sheet} onPress={() => {}}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ width: 28 }} />
              <Text style={wiz.sheetTitle}>{screenText('copyUpload')}</Text>
              <Pressable onPress={() => setClearGuideOpen(false)} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}>
                <Icon name="x" size={20} color={theme.teal} />
              </Pressable>
            </View>
            <View style={{ alignItems: 'center', paddingVertical: 10 }}>
              <SvgXml xml={DOC_SCAN_ILLUSTRATION_SVG} width={176} height={120} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={[styles.heading, { fontSize: 21 }]}>{screenText('copyClearPhoto')}</Text>
              <Text style={styles.body}>
                {screenText('copyDocLighting')}
              </Text>
            </View>
            <View style={{ paddingTop: 6 }}>
              <Button label={screenText('uiOkay')} onPress={() => setClearGuideOpen(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {languageSheetModal}
    </View>
  );
}

function WizardCta({
  label,
  trailing,
  disabled,
  onPress,
}: {
  label: string;
  trailing: 'arrow' | 'check';
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        wiz.ctaBtn,
        disabled && wiz.ctaBtnDisabled,
        pressed && !disabled && { transform: [{ scale: 0.98 }], opacity: 0.92 },
      ]}>
      <View style={{ width: 22 }} />
      <Text numberOfLines={1} style={[wiz.ctaText, disabled && { color: theme.goldDisabledInk }]}>
        {label}
      </Text>
      <View style={{ width: 22, alignItems: 'flex-end' }}>
        {trailing === 'arrow' ? (
          <SvgXml xml={NEXT_ARROW_SVG.replaceAll('currentColor', disabled ? theme.goldDisabledInk : theme.teal)} width={20} height={20} />
        ) : (
          <Icon name="check" size={19} color={disabled ? theme.goldDisabledInk : theme.teal} />
        )}
      </View>
    </Pressable>
  );
}

function FloatingInput({
  label,
  placeholder,
  value,
  onChangeText,
  editable = true,
  invalid = false,
  autoCapitalize,
  autoComplete,
  autoCorrect,
  keyboardType,
  maxLength,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (v: string) => void;
  editable?: boolean;
  invalid?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoComplete?: 'name' | 'email' | 'off';
  autoCorrect?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  maxLength?: number;
}) {
  return (
    <View style={[wiz.floatBox, invalid && { borderColor: theme.danger }]}>
      {!!value && <Text style={wiz.floatingLabel}>{label}</Text>}
      <TextInput
        style={wiz.floatInput}
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        autoCorrect={autoCorrect}
        keyboardType={keyboardType}
        maxLength={maxLength}
        editable={editable}
        value={value}
        onChangeText={onChangeText}
      />
    </View>
  );
}

function DocUploadRow({
  label,
  photo,
  disabled,
  onPick,
  onDelete,
}: {
  label: string;
  photo?: Photo;
  disabled: boolean;
  onPick: () => void;
  onDelete: () => void;
}) {
  if (photo) {
    return (
      <View style={wiz.docUploadedCard}>
        <Text style={[styles.muted, { fontSize: 11.5 }]}>{label}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Image source={{ uri: photo.uri }} style={wiz.docThumb} resizeMode="cover" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.body, { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5 }]} numberOfLines={1}>
              {photo.fileName}
            </Text>
            <Text style={[styles.muted, { fontSize: 11.5, color: theme.emerald, fontFamily: 'PlusJakartaSans_700Bold' }]}>
              {photo.extractedText ? 'Text scanned ✓' : 'Photo attached ✓'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${label}`}
            disabled={disabled}
            onPress={onDelete}
            hitSlop={10}
            style={{ padding: 6 }}>
            <SvgXml xml={TRASH_SVG.replaceAll('currentColor', theme.danger)} width={20} height={20} />
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Upload ${label}`}
      disabled={disabled}
      onPress={onPick}
      style={({ pressed }) => [wiz.docEmptyRow, pressed && { opacity: 0.78 }]}>
      <SvgXml xml={IMAGE_PLUS_SVG.replaceAll('currentColor', theme.teal)} width={22} height={22} />
      <Text style={[styles.body, { flex: 1, fontFamily: 'PlusJakartaSans_500Medium' }]}>{label}</Text>
      <SvgXml xml={FILE_UPLOAD_SVG.replaceAll('currentColor', theme.muted)} width={20} height={20} />
    </Pressable>
  );
}

function DateFieldRow({
  label,
  value,
  disabled,
  optional = false,
  onChange,
  onOpenPicker,
}: {
  label: string;
  value: string;
  disabled: boolean;
  optional?: boolean;
  onChange: (next: string) => void;
  onOpenPicker: () => void;
}) {
  const trimmed = value.trim();
  const valid = !trimmed || isValidFutureIsoDate(trimmed);
  const isoPreview = trimmed && valid ? normalizeIsoDate(trimmed) : '';
  return (
    <View style={{ gap: 4 }}>
      <View style={[wiz.dateWrap, !valid && { borderColor: theme.danger }]}>
        <View style={{ flex: 1 }}>
          {!!value && <Text style={wiz.floatingLabel}>{label}</Text>}
          <TextInput
            style={wiz.dateInput}
            accessibilityLabel={label}
            placeholder={`${label} (DD/MM/YYYY)`}
            placeholderTextColor={theme.muted}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            editable={!disabled}
            value={value}
            onChangeText={onChange}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Pick ${label}`}
          disabled={disabled}
          onPress={onOpenPicker}
          hitSlop={10}
          style={({ pressed }) => [wiz.calendarBtn, pressed && { opacity: 0.72 }]}>
          <Icon name="calendar" size={19} color={theme.teal} />
        </Pressable>
      </View>
      {!valid && (
        <Text style={[styles.error, { fontSize: 12, paddingHorizontal: 4 }]}>
          {screenText('copyFutureDate')}
        </Text>
      )}
      {!optional && !!isoPreview && (
        <Text style={[styles.muted, { fontSize: 11.5, color: theme.emerald, paddingHorizontal: 4, fontFamily: 'PlusJakartaSans_600SemiBold' }]}>
          {screenText('copyExpiry')} {isoPreview}
        </Text>
      )}
    </View>
  );
}

function ExpiryDateModal({
  config,
  onClose,
}: {
  config: DatePickerConfig | null;
  onClose: () => void;
}) {
  const nowYear = Number(todayColomboIso().slice(0, 4)) || new Date().getFullYear();
  const futureYears = useMemo(() => Array.from({ length: 16 }, (_, i) => nowYear + i), [nowYear]);

  const [selYear, setSelYear] = useState(nowYear + 1);
  const [selMonth, setSelMonth] = useState(12);
  const [selDay, setSelDay] = useState(28);

  useEffect(() => {
    if (!config) return;
    const iso = normalizeIsoDate(config.current);
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const y = Number(m[1]);
      setSelYear(Math.max(nowYear, Math.min(nowYear + 15, y)));
      setSelMonth(Math.max(1, Math.min(12, Number(m[2]))));
      setSelDay(Math.max(1, Math.min(31, Number(m[3]))));
    } else {
      setSelYear(nowYear + 1);
      setSelMonth(12);
      setSelDay(28);
    }
  }, [config, nowYear]);

  const maxDay = daysInMonth(selYear, selMonth);
  const clampedDay = Math.min(selDay, maxDay);
  const previewIso = `${selYear}-${String(selMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  const previewDisplay = `${String(clampedDay).padStart(2, '0')}/${String(selMonth).padStart(2, '0')}/${selYear}`;
  const isFuture = previewIso >= todayColomboIso();

  return (
    <Modal visible={Boolean(config)} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={wiz.backdrop} onPress={onClose}>
        <Pressable style={wiz.sheet} onPress={() => {}}>
          <View style={wiz.sheetHandle} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ width: 28 }} />
            <Text style={wiz.sheetTitle}>{config?.title ?? 'Expiry date'}</Text>
            <Pressable onPress={onClose} hitSlop={10} style={{ width: 28, alignItems: 'flex-end' }}>
              <Icon name="x" size={20} color={theme.teal} />
            </Pressable>
          </View>

          <View style={{ alignItems: 'center', paddingVertical: 6 }}>
            <View style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 99, backgroundColor: isFuture ? theme.emeraldRowBg : theme.dangerSoft, borderWidth: 1, borderColor: isFuture ? theme.emeraldBorder : theme.dangerBorder }}>
              <Text style={{ fontSize: 15, fontFamily: 'JetBrainsMono_700Bold', color: isFuture ? theme.emerald : theme.danger }}>
                {previewDisplay}
              </Text>
            </View>
          </View>

          <Text style={wiz.fieldLabel}>{screenText('copyYear')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingVertical: 2 }}>
            {futureYears.map(y => {
              const active = y === selYear;
              return (
                <Pressable key={y} onPress={() => setSelYear(y)} style={[wiz.dateChip, active && wiz.dateChipActive]}>
                  <Text style={[wiz.dateChipText, active && wiz.dateChipTextActive]}>{y}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={wiz.fieldLabel}>{screenText('copyMonth')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
            {MONTHS.map(m => {
              const active = m.num === selMonth;
              return (
                <Pressable key={m.num} onPress={() => setSelMonth(m.num)} style={[wiz.dateChip, { width: '22.5%', alignItems: 'center' }, active && wiz.dateChipActive]}>
                  <Text style={[wiz.dateChipText, active && wiz.dateChipTextActive]}>{m.short}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={wiz.fieldLabel}>{screenText('copyDay')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
            {Array.from({ length: maxDay }, (_, idx) => idx + 1).map(d => {
              const active = d === clampedDay;
              return (
                <Pressable key={d} onPress={() => setSelDay(d)} style={[wiz.dateChip, { minWidth: 40, alignItems: 'center' }, active && wiz.dateChipActive]}>
                  <Text style={[wiz.dateChipText, active && wiz.dateChipTextActive]}>{String(d).padStart(2, '0')}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {!isFuture && (
            <Text style={[styles.error, { fontSize: 12.5, textAlign: 'center' }]}>
              {screenText('copyDateChoose')}
            </Text>
          )}

          <Button
            icon="check"
            label={`Set ${previewDisplay}`}
            disabled={!isFuture}
            onPress={() => {
              config?.onConfirm(previewDisplay);
              onClose();
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const wiz = StyleSheet.create({
  shell: {
    backgroundColor: theme.bg,
    marginHorizontal: -16,
    marginTop: -14,
    minHeight: 560,
  },
  savedBar: {
    backgroundColor: theme.emerald,
    paddingVertical: 11,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  savedCheckCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedBarText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: 'PlusJakartaSans_700Bold',
  },
  header: {
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: theme.teal,
    fontSize: 18.5,
    fontFamily: 'Fraunces_700Bold',
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressStrip: {
    backgroundColor: theme.surface2,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 16,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepLabel: {
    color: theme.teal,
    fontSize: 12.5,
    fontFamily: 'PlusJakartaSans_700Bold',
    minWidth: 58,
  },
  progressTrack: {
    flex: 1,
    height: 7,
    borderRadius: 99,
    backgroundColor: theme.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: 7,
    borderRadius: 99,
    backgroundColor: theme.gold,
  },
  body: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 16,
  },
  prompt: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: 'PlusJakartaSans_600SemiBold',
    color: theme.teal,
  },
  bullet: {
    fontSize: 13.5,
    lineHeight: 20,
    fontFamily: 'PlusJakartaSans_400Regular',
    color: theme.muted,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.teal,
  },
  floatingLabel: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans_500Medium',
    color: theme.muted,
    marginBottom: 1,
  },
  floatBox: {
    minHeight: 54,
    borderWidth: 1.3,
    borderColor: theme.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 7,
    backgroundColor: theme.surface,
    justifyContent: 'center',
  },
  floatInput: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_400Regular',
    color: theme.ink,
    paddingVertical: 2,
  },
  dropdown: {
    minHeight: 54,
    borderWidth: 1.3,
    borderColor: theme.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 9,
    backgroundColor: theme.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dropdownValue: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_500Medium',
    color: theme.ink,
  },
  avatarOuter: {
    width: 188,
    height: 188,
    borderRadius: 94,
    borderWidth: 1.6,
    borderColor: theme.borderStrong,
    backgroundColor: theme.surface,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarTouch: {
    width: 174,
    height: 174,
    borderRadius: 87,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarEmpty: {
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: 174,
    height: 174,
    borderRadius: 87,
  },
  avatarActionBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.surface,
  },
  vehicleTile: {
    flex: 1,
    minHeight: 144,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.surface,
    borderWidth: 1.4,
    borderColor: theme.border,
    position: 'relative',
  },
  vehicleTileActive: {
    backgroundColor: theme.goldSoft,
    borderColor: theme.teal,
    borderWidth: 2,
  },
  vehicleSelectedDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: theme.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleSpriteWrap: {
    width: 82,
    height: 60,
    borderRadius: 14,
    backgroundColor: theme.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleTileName: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.ink,
    textAlign: 'center',
  },
  selectedVehiclePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  tipChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: theme.goldSoft,
    borderWidth: 1,
    borderColor: theme.gold,
  },
  tipChipText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.teal,
  },
  docHeading: {
    fontSize: 19,
    fontFamily: 'Fraunces_700Bold',
    color: theme.teal,
  },
  docEmptyRow: {
    minHeight: 58,
    borderRadius: 12,
    borderWidth: 1.3,
    borderColor: theme.borderStrong,
    backgroundColor: theme.surface,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  docUploadedCard: {
    borderRadius: 12,
    borderWidth: 1.3,
    borderColor: theme.emeraldBorder,
    backgroundColor: theme.emeraldRowBg,
    padding: 12,
    gap: 8,
  },
  docThumb: {
    width: 54,
    height: 44,
    borderRadius: 8,
    backgroundColor: theme.surface2,
  },
  dateWrap: {
    minHeight: 54,
    borderWidth: 1.3,
    borderColor: theme.borderStrong,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 8,
    backgroundColor: theme.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateInput: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_500Medium',
    color: theme.ink,
    paddingVertical: 6,
  },
  calendarBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateChip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  dateChipActive: {
    backgroundColor: theme.teal,
    borderColor: theme.teal,
  },
  dateChipText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.ink,
  },
  dateChipTextActive: {
    color: '#FFFFFF',
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  radioRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioRingActive: {
    borderColor: theme.teal,
    backgroundColor: theme.goldSoft,
  },
  radioDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: theme.teal,
  },
  guideCard: {
    borderRadius: 14,
    borderWidth: 1.3,
    borderColor: theme.border,
    overflow: 'hidden',
    backgroundColor: theme.surface,
  },
  anglePill: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: 'rgba(251,249,244,0.95)',
    borderWidth: 1,
    borderColor: theme.borderStrong,
  },
  anglePillText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.teal,
  },
  guideFooter: {
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: theme.bg,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  guideFooterTitle: {
    fontSize: 14.5,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.ink,
  },
  reviewBox: {
    padding: 15,
    borderRadius: 14,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 12,
  },
  ctaBtn: {
    width: '100%',
    minHeight: 54,
    paddingHorizontal: 20,
    borderRadius: 14,
    backgroundColor: theme.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaBtnDisabled: {
    backgroundColor: theme.goldDisabledBg,
  },
  ctaText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15.5,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.teal,
  },
  sectionLabel: {
    fontSize: 16,
    fontFamily: 'Fraunces_700Bold',
    color: theme.teal,
  },
  summaryRow: {
    minHeight: 62,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.3,
  },
  summaryRowDone: {
    backgroundColor: theme.emeraldRowBg,
    borderColor: theme.emeraldBorder,
  },
  summaryRowPending: {
    backgroundColor: theme.goldSoft,
    borderColor: '#FCD34D',
  },
  statusDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRowTitle: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_700Bold',
    color: theme.ink,
  },
  alertNote: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: theme.dangerSoft,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,63,54,0.52)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: theme.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 12,
    borderTopWidth: 1,
    borderColor: theme.border,
  },
  sheetHandle: {
    width: 42,
    height: 4.5,
    borderRadius: 99,
    backgroundColor: theme.borderStrong,
    alignSelf: 'center',
    marginBottom: 4,
  },
  sheetTitle: {
    fontSize: 18.5,
    fontFamily: 'Fraunces_700Bold',
    color: theme.teal,
    textAlign: 'center',
  },
  langRow: {
    minHeight: 52,
    borderRadius: 12,
    paddingHorizontal: 16,
    borderWidth: 1.2,
    borderColor: theme.border,
    backgroundColor: theme.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  langRowActive: {
    borderColor: theme.gold,
    backgroundColor: theme.goldSoft,
  },
  langLabel: {
    fontSize: 15.5,
    fontFamily: 'PlusJakartaSans_500Medium',
    color: theme.ink,
  },
  sheetCloseBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  searchBox: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.2,
    borderColor: theme.border,
    backgroundColor: theme.surface2,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_400Regular',
    color: theme.ink,
    paddingVertical: 8,
  },
  pickerItem: {
    paddingVertical: 15,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
