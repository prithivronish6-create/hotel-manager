import type { ArchivedBill, DishCategory, TableOrder } from '../types/hotel';

export interface ZoneTheme {
  name: string;
  hex: number;
  headerBg: string;
  softBg: string;
  border: string;
  text: string;
  chipBg: string;
}

// Rich distinct heritage color palette for each dining hall zone / table cluster
export const ZONE_THEMES: Record<string, ZoneTheme> = {
  'Main Hall': {
    name: 'Main Hall',
    hex: 0x1b5e38,
    headerBg: 'bg-[#1B5E38]',
    softBg: 'bg-[#EDF5F0]',
    border: 'border-[#1B5E38]/30',
    text: 'text-[#154A2C]',
    chipBg: 'bg-[#1B5E38] text-white',
  },
  'Center Row': {
    name: 'Center Row',
    hex: 0x1c3d6b,
    headerBg: 'bg-[#1C3D6B]',
    softBg: 'bg-[#EDF2F9]',
    border: 'border-[#1C3D6B]/30',
    text: 'text-[#163157]',
    chipBg: 'bg-[#1C3D6B] text-white',
  },
  'Crown Wall': {
    name: 'Crown Wall',
    hex: 0x6e1f2e,
    headerBg: 'bg-[#6E1F2E]',
    softBg: 'bg-[#F8ECEF]',
    border: 'border-[#6E1F2E]/30',
    text: 'text-[#5A1825]',
    chipBg: 'bg-[#6E1F2E] text-white',
  },
  'Window Bay': {
    name: 'Window Bay',
    hex: 0x8a4b14,
    headerBg: 'bg-[#8A4B14]',
    softBg: 'bg-[#F9F1E7]',
    border: 'border-[#8A4B14]/30',
    text: 'text-[#6E3B0F]',
    chipBg: 'bg-[#8A4B14] text-white',
  },
  'Buffet Side': {
    name: 'Buffet Side',
    hex: 0x562b5c,
    headerBg: 'bg-[#562B5C]',
    softBg: 'bg-[#F5EEF6]',
    border: 'border-[#562B5C]/30',
    text: 'text-[#442049]',
    chipBg: 'bg-[#562B5C] text-white',
  },
};

export function getZoneTheme(zone?: string): ZoneTheme {
  return (zone && ZONE_THEMES[zone]) || ZONE_THEMES['Main Hall'];
}

// Per-table color lookup based on Table ID (T01..T12)
const TABLE_ZONE_MAP: Record<string, string> = {
  T01: 'Main Hall',
  T02: 'Main Hall',
  T03: 'Main Hall',
  T04: 'Center Row',
  T05: 'Center Row',
  T06: 'Center Row',
  T07: 'Crown Wall',
  T08: 'Crown Wall',
  T09: 'Crown Wall',
  T10: 'Window Bay',
  T11: 'Window Bay',
  T12: 'Buffet Side',
};

export function getTableTheme(tableId: string): ZoneTheme {
  return getZoneTheme(TABLE_ZONE_MAP[tableId] || 'Main Hall');
}

// Rich distinct color bands for Kitchen & Waiter workflow columns
export const STATUS_COLUMN_THEMES: Record<TableOrder['status'], {
  label: string;
  tamil: string;
  headerBg: string;
  cardBorder: string;
  softBg: string;
  text: string;
}> = {
  queued: {
    label: 'New Orders',
    tamil: 'புதிய ஆர்டர்',
    headerBg: 'bg-[#A63D1C]',
    cardBorder: 'border-[#A63D1C]/35',
    softBg: 'bg-[#FDF1ED]',
    text: 'text-[#8C3216]',
  },
  cooking: {
    label: 'Cooking Now',
    tamil: 'சமைக்கிறது',
    headerBg: 'bg-[#B36B08]',
    cardBorder: 'border-[#B36B08]/35',
    softBg: 'bg-[#FEF6E8]',
    text: 'text-[#8A5205]',
  },
  ready: {
    label: 'Ready at Pass',
    tamil: 'பரிமாற தயார்',
    headerBg: 'bg-[#1B5E38]',
    cardBorder: 'border-[#1B5E38]/40',
    softBg: 'bg-[#ECF6F0]',
    text: 'text-[#14472A]',
  },
  picked_up: {
    label: 'On the Way',
    tamil: 'கொண்டு செல்கிறோம்',
    headerBg: 'bg-[#1C3D6B]',
    cardBorder: 'border-[#1C3D6B]/35',
    softBg: 'bg-[#ECF2F9]',
    text: 'text-[#152E52]',
  },
  served: {
    label: 'Served',
    tamil: 'பரிமாறப்பட்டது',
    headerBg: 'bg-[#4A3B32]',
    cardBorder: 'border-[#4A3B32]/25',
    softBg: 'bg-[#F5F0EC]',
    text: 'text-[#3B2E27]',
  },
};

// Rich distinct category colors for menu tabs & card headers
export const CATEGORY_COLORS: Record<'all' | DishCategory, {
  activeBg: string;
  softDot: string;
  border: string;
}> = {
  all: { activeBg: 'bg-[#2B1912] text-white', softDot: 'bg-[#2B1912]', border: 'border-[#2B1912]/25' },
  tiffin: { activeBg: 'bg-[#1B5E38] text-white', softDot: 'bg-[#1B5E38]', border: 'border-[#1B5E38]/30' },
  dosa: { activeBg: 'bg-[#A65111] text-white', softDot: 'bg-[#A65111]', border: 'border-[#A65111]/30' },
  rice: { activeBg: 'bg-[#94710A] text-white', softDot: 'bg-[#94710A]', border: 'border-[#94710A]/30' },
  snacks: { activeBg: 'bg-[#8F2828] text-white', softDot: 'bg-[#8F2828]', border: 'border-[#8F2828]/30' },
  beverages: { activeBg: 'bg-[#4A2C1D] text-white', softDot: 'bg-[#4A2C1D]', border: 'border-[#4A2C1D]/30' },
  sweets: { activeBg: 'bg-[#68265A] text-white', softDot: 'bg-[#68265A]', border: 'border-[#68265A]/30' },
};

export function formatBillForWhatsApp(bill: ArchivedBill): string {
  const dateStr = new Date(bill.settledAt).toLocaleString('en-IN');
  const lines = [
    `*CROWN HOTEL — GST Tax Invoice*`,
    `Pure Tamil Vegetarian Dining`,
    `--------------------------------`,
    `Bill No: *${bill.billId}*`,
    `Table: *${bill.tableLabel}*`,
    `Guest: ${bill.guestName || bill.guestSummaryMasked}`,
    `Date: ${dateStr}`,
    `Payment: *${bill.paymentMethod.toUpperCase()}*`,
    `--------------------------------`,
    ...bill.items.map(
      (i) => `${i.qty} x ${i.nameEn} = Rs.${(i.price * i.qty).toFixed(2)}`
    ),
    `--------------------------------`,
    `Subtotal: Rs.${bill.subtotal.toFixed(2)}`,
    `CGST (2.5%): Rs.${bill.cgst.toFixed(2)}`,
    `SGST (2.5%): Rs.${bill.sgst.toFixed(2)}`,
    `*GRAND TOTAL: Rs.${bill.total.toFixed(2)}*`,
    `--------------------------------`,
    `Thank you for dining with us!`,
    `Visit again — வணக்கம், மீண்டும் வருக!`,
  ];
  return lines.join('\n');
}

export function normalizeWhatsAppDigits(rawMobile?: string): string {
  if (!rawMobile) return '';
  const digits = rawMobile.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`; // Auto-prepend India +91 for 10-digit numbers
  return digits;
}

export function buildWhatsAppBillUrl(bill: ArchivedBill, fallbackMobile?: string): string {
  const phone = normalizeWhatsAppDigits(bill.guestMobile || fallbackMobile);
  const text = encodeURIComponent(formatBillForWhatsApp(bill));
  if (phone.length >= 10) {
    return `https://wa.me/${phone}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}

export function buildWhatsAppRunningBillUrl(params: {
  tableLabel: string;
  guestName: string;
  guestMobile: string;
  items: { nameEn: string; qty: number; price: number }[];
  subtotal: number;
  cgst: number;
  sgst: number;
  total: number;
}): string {
  const phone = normalizeWhatsAppDigits(params.guestMobile);
  const lines = [
    `*CROWN HOTEL — Live Table Bill*`,
    `Table: *${params.tableLabel}*`,
    `Guest: ${params.guestName}`,
    `--------------------------------`,
    ...params.items.map((i) => `${i.qty} x ${i.nameEn} = Rs.${(i.price * i.qty).toFixed(2)}`),
    `--------------------------------`,
    `Subtotal: Rs.${params.subtotal.toFixed(2)}`,
    `CGST (2.5%): Rs.${params.cgst.toFixed(2)}`,
    `SGST (2.5%): Rs.${params.sgst.toFixed(2)}`,
    `*Current Total: Rs.${params.total.toFixed(2)}*`,
    `Pay at Reception desk when ready.`,
  ];
  const text = encodeURIComponent(lines.join('\n'));
  return phone.length >= 10
    ? `https://wa.me/${phone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export function buildWhatsAppSingleTableQrUrl(params: {
  mobile: string;
  tableLabel: string;
  zone: string;
  url: string;
}): string {
  const phone = normalizeWhatsAppDigits(params.mobile);
  const lines = [
    `*CROWN HOTEL — ${params.tableLabel} QR Link*`,
    `Zone: ${params.zone}`,
    `Scan the QR card or tap this link to order:`,
    params.url,
    `--------------------------------`,
    `Pure Tamil Vegetarian Dining`,
  ];
  const text = encodeURIComponent(lines.join('\n'));
  return phone.length >= 10
    ? `https://wa.me/${phone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export function buildWhatsAppBatchQrUrl(params: {
  mobile: string;
  title: string;
  entries: { label: string; zone: string; url: string }[];
}): string {
  const phone = normalizeWhatsAppDigits(params.mobile);
  const lines = [
    `*CROWN HOTEL — ${params.title}*`,
    `Unique ordering links for each table:`,
    `--------------------------------`,
    ...params.entries.flatMap((e) => [`*${e.label}* (${e.zone})`, e.url, ``]),
    `Tap any table link to open the menu directly.`,
  ];
  const text = encodeURIComponent(lines.join('\n'));
  return phone.length >= 10
    ? `https://wa.me/${phone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

