import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderOpen,
  MessageCircle,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import type {
  ActiveTableSession,
  ArchivedBill,
  DishItem,
  ReservationStatus,
  SignedTableInfo,
  SystemMetrics,
  TableOrder,
  TableReservation,
} from '../types/hotel';
import {
  buildBillsCsv,
  pickLocalHotelFolder,
  supportsLocalFolderSync,
  syncEverythingToLaptopFolder,
  triggerFileDownload,
  writeSingleBillToLaptopFolder,
} from '../utils/laptopFolder';
import {
  buildWhatsAppBatchQrUrl,
  buildWhatsAppBillUrl,
  buildWhatsAppSingleTableQrUrl,
  getTableTheme,
  getZoneTheme,
  normalizeWhatsAppDigits,
} from '../utils/zoneColors';
import { MenuManagerTab, type DishPayload } from './MenuManagerTab';

interface ReceptionBillingViewProps {
  token: string;
  catalog: DishItem[];
  tables: SignedTableInfo[];
  sessions: ActiveTableSession[];
  orders: TableOrder[];
  bills: ArchivedBill[];
  reservations: TableReservation[];
  metrics: SystemMetrics | null;
  onSettleTable: (
    tableId: string,
    paymentMethod: 'cash' | 'upi' | 'card',
    rating?: number,
    review?: string
  ) => Promise<ArchivedBill | null>;
  onClearTable: (tableId: string) => Promise<void>;
  onSaveBillReview: (billId: string, rating?: number, review?: string) => Promise<ArchivedBill | null>;
  onDownloadWindowsBat: () => Promise<void>;
  onAddDish: (payload: DishPayload) => Promise<string | null>;
  onUpdateDish: (dishId: string, payload: Partial<DishPayload>) => Promise<string | null>;
  onDeleteDish: (dishId: string) => Promise<string | null>;
  onUpdateReservation: (reservationId: string, status: ReservationStatus) => Promise<string | null>;
  onDeleteReservation: (reservationId: string) => Promise<string | null>;
  onOpenGuestTable: (tableId: string, sig: string) => void;
}

type ReceptionTab = 'active' | 'bookings' | 'menu' | 'archive' | 'qr' | 'folder';

export const ReceptionBillingView: React.FC<ReceptionBillingViewProps> = ({
  token,
  catalog,
  tables,
  sessions,
  orders,
  bills,
  reservations,
  metrics,
  onSettleTable,
  onClearTable,
  onSaveBillReview,
  onDownloadWindowsBat,
  onAddDish,
  onUpdateDish,
  onDeleteDish,
  onUpdateReservation,
  onDeleteReservation,
  onOpenGuestTable,
}) => {
  const [tab, setTab] = useState<ReceptionTab>('active');
  const [selectedTableId, setSelectedTableId] = useState<string>('T01');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card'>('upi');
  const [settleRating, setSettleRating] = useState<number>(0);
  const [settleReview, setSettleReview] = useState('');
  const [settling, setSettling] = useState(false);

  const [printBill, setPrintBill] = useState<ArchivedBill | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [billSearch, setBillSearch] = useState('');

  // Inline review editor for Saved Bills Archive
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [draftRating, setDraftRating] = useState<number>(5);
  const [draftReview, setDraftReview] = useState('');

  const [qrWhatsAppNumber, setQrWhatsAppNumber] = useState('8220234948');
  const [qrBaseUrl, setQrBaseUrl] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = window.localStorage.getItem('crown_hotel_qr_base_url');
      if (saved && /^https?:\/\//i.test(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    return window.location.origin;
  });
  const handleQrBaseUrlChange = (next: string) => {
    setQrBaseUrl(next);
    setQrFailedIds({});
    try {
      if (/^https?:\/\//i.test(next.trim())) {
        window.localStorage.setItem('crown_hotel_qr_base_url', next.trim().replace(/\/+$/, ''));
      }
    } catch {
      // Ignore storage access errors
    }
  };
  const [copiedTableId, setCopiedTableId] = useState<string | null>(null);
  const [qrFailedIds, setQrFailedIds] = useState<Record<string, boolean>>({});
  const [folderHandle, setFolderHandle] = useState<unknown>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Auto-select first occupied table if current selection isn't occupied
  useEffect(() => {
    if (sessions.length > 0 && !sessions.some((s) => s.tableId === selectedTableId)) {
      setSelectedTableId(sessions[0].tableId);
    }
  }, [sessions, selectedTableId]);

  const normalizedQrBase = (qrBaseUrl || (typeof window !== 'undefined' ? window.location.origin : ''))
    .trim()
    .replace(/\/+$/, '');
  const isPrivateAiStudioHost =
    /ais-dev-|ais-pre-|aistudio\.google\.com|studio\.google\.com/i.test(normalizedQrBase);

  const buildTableOrderUrl = (tableId: string) =>
    `${normalizedQrBase}/?table=${encodeURIComponent(tableId)}`;

  const buildServerQrPngUrl = (tableId: string, download = false) =>
    `/api/tables/${encodeURIComponent(tableId)}/qr.png?clean=1&base=${encodeURIComponent(normalizedQrBase)}${
      download ? '&download=1' : ''
    }`;

  const handleCopyTableLink = async (tableId: string) => {
    try {
      await navigator.clipboard.writeText(buildTableOrderUrl(tableId));
      setCopiedTableId(tableId);
      window.setTimeout(() => setCopiedTableId((prev) => (prev === tableId ? null : prev)), 1800);
    } catch {
      setCopiedTableId(null);
    }
  };

  const activeSession = sessions.find((s) => s.tableId === selectedTableId) || null;
  const activeOrders = activeSession ? orders.filter((o) => o.tableId === activeSession.tableId) : [];

  const mergedActiveItems = Array.from(
    activeOrders.reduce((acc, o) => {
      o.items.forEach((it) => {
        const prev = acc.get(it.dishId);
        if (prev) prev.qty += it.qty;
        else acc.set(it.dishId, { nameEn: it.nameEn, qty: it.qty, price: it.price });
      });
      return acc;
    }, new Map<string, { nameEn: string; qty: number; price: number }>()).values()
  );

  const showClearedNotice = (label: string) => {
    setTableNotice(`${label} cleared and ready for the next customer.`);
    window.setTimeout(() => {
      setTableNotice((prev) => (prev === `${label} cleared and ready for the next customer.` ? null : prev));
    }, 4500);
  };

  const finalizeAndCloseBill = (bill: ArchivedBill) => {
    if (sessions.some((s) => s.tableId === bill.tableId)) {
      void onClearTable(bill.tableId);
    }
    setPrintBill(null);
    showClearedNotice(bill.tableLabel);
  };

  const handlePrintAndClear = (bill: ArchivedBill) => {
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      window.removeEventListener('afterprint', finish);
      finalizeAndCloseBill(bill);
    };
    window.addEventListener('afterprint', finish);
    window.print();
    window.setTimeout(finish, 1200);
  };

  const handleSettle = async () => {
    if (!activeSession) return;
    const settledLabel = activeSession.tableLabel;
    const settledTableId = activeSession.tableId;
    const wasEmpty = mergedActiveItems.length === 0;
    setSettling(true);
    const archived = await onSettleTable(
      settledTableId,
      paymentMethod,
      settleRating > 0 ? settleRating : undefined,
      settleReview.trim() || undefined
    );
    setSettling(false);
    setSettleRating(0);
    setSettleReview('');
    if (archived) {
      setPrintBill(archived);
      showClearedNotice(settledLabel);
      if (folderHandle) {
        try {
          await writeSingleBillToLaptopFolder(folderHandle, archived, [archived, ...bills]);
          setSyncMessage(`Saved ${archived.billId}.json & CSV ledger to ${folderName}`);
        } catch {
          setSyncMessage('Bill saved on server. Re-connect C:\\Hotel folder to mirror locally.');
        }
      }
    } else if (wasEmpty) {
      showClearedNotice(settledLabel);
    }
  };

  const handleConnectFolder = async () => {
    try {
      const picked = await pickLocalHotelFolder();
      if (!picked) {
        setSyncMessage('Use Chrome or Edge on Windows for direct folder sync, or click Download Full Backup.');
        return;
      }
      setFolderHandle(picked.handle);
      setFolderName(picked.name);
      const res = await syncEverythingToLaptopFolder(picked.handle, { catalog, tables, bills });
      setSyncMessage(`Connected "${picked.name}" and wrote ${res.filesWritten} files.`);
    } catch {
      setSyncMessage('Folder selection cancelled.');
    }
  };

  const handleManualSync = async () => {
    if (!folderHandle) return;
    const res = await syncEverythingToLaptopFolder(folderHandle, { catalog, tables, bills });
    setSyncMessage(`Synced ${res.filesWritten} files to "${folderName}".`);
  };

  const handleDownloadFullJson = async () => {
    const res = await fetch('/api/staff/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const data = await res.json();
    triggerFileDownload(
      `hotel_catalog_backup_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      'application/json'
    );
  };

  const handleSaveInlineReview = async (billId: string) => {
    await onSaveBillReview(billId, draftRating, draftReview.trim());
    setEditingReviewId(null);
  };

  const filteredBills = bills.filter((b) => {
    const q = billSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.billId.toLowerCase().includes(q) ||
      b.tableLabel.toLowerCase().includes(q) ||
      (b.guestName || b.guestSummaryMasked).toLowerCase().includes(q) ||
      (b.review || '').toLowerCase().includes(q)
    );
  });

  const totalRevenue = bills.reduce((s, b) => s + b.total, 0);

  return (
    <div className="lg:h-[calc(100vh-88px)] flex flex-col gap-3 overflow-hidden">
      {/* Compact Top Tab & KPI Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-[#FFFDF9] border border-[#DED4C4] rounded-xl p-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {([
            ['active', 'Active Tables', Receipt, 'bg-[#1B5E38]'],
            ['bookings', `Bookings (${reservations.filter((r) => r.status === 'pending' || r.status === 'confirmed').length})`, CalendarDays, 'bg-[#8A4B14]'],
            ['menu', `Menu & Prices (${catalog.length})`, UtensilsCrossed, 'bg-[#1C3D6B]'],
            ['archive', 'Saved Bills', ShieldCheck, 'bg-[#4A3B32]'],
            ['qr', 'QR Cards', QrCode, 'bg-[#6E1F2E]'],
            ['folder', 'C:\\Hotel', FolderOpen, 'bg-[#562B5C]'],
          ] as const).map(([id, label, Icon, activeBg]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                tab === id ? `${activeBg} text-white` : 'text-[#4A3B32] hover:bg-[#F1EAE0]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 px-2 text-xs">
          <span>Open: <strong className="font-mono tabular-nums">{sessions.length}</strong></span>
          <span>Bills: <strong className="font-mono tabular-nums">{bills.length}</strong></span>
          <span>Revenue: <strong className="font-mono text-[#1B5E38] tabular-nums">₹{totalRevenue.toFixed(0)}</strong></span>
          <span className="hidden sm:inline">Live: <strong className="font-mono tabular-nums">{metrics?.activeConnections ?? 1}</strong></span>
        </div>
      </div>

      {tableNotice && (
        <div className="no-print rounded-xl bg-[#E9F6EE] border border-[#96D0AE] px-3.5 py-2 text-xs font-bold text-[#14532D] flex items-center gap-2 shrink-0">
          <CheckCircle2 className="w-4 h-4 text-[#167A40] shrink-0" />
          <span>{tableNotice}</span>
        </div>
      )}

      {/* TAB: Table Pre-Bookings Management */}
      {tab === 'bookings' && (
        <div className="flex-1 min-h-0 overflow-y-auto slim-scroll rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7DA]">
            <div>
              <h3 className="font-display text-2xl font-bold text-[#1A1410]">Pre-Booked Tables</h3>
              <p className="text-xs text-[#6B5A4C]">Guest reservations submitted from the opening page before arriving.</p>
            </div>
            <span className="text-xs font-bold rounded-lg bg-[#F9F1E7] border border-[#E0C9AE] text-[#6E3B0F] px-3 py-1">
              {reservations.length} total
            </span>
          </div>

          {reservations.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#7D6C5D]">No pre-bookings yet. Guests can reserve any table directly from the opening page.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reservations.map((r) => {
                const zTheme = getTableTheme(r.tableId);
                const waDigits = normalizeWhatsAppDigits(r.guestMobile);
                const waText = encodeURIComponent(
                  `Hello ${r.guestName || 'Guest'}, your pre-booking *${r.reservationId}* at *Crown Hotel* for *${r.tableLabel}* (${r.partySize} guests) on *${r.date}* at *${r.timeSlot}* is confirmed! See you soon.`
                );
                const waUrl = waDigits.length >= 10 ? `https://wa.me/${waDigits}?text=${waText}` : `https://wa.me/?text=${waText}`;
                return (
                  <div key={r.reservationId} className="rounded-xl border border-[#DED4C4] bg-white overflow-hidden">
                    <div className={`${zTheme.headerBg} text-white px-3.5 py-2 flex items-center justify-between`}>
                      <span className="font-display text-base font-bold">{r.tableLabel} · {r.reservationId}</span>
                      <span className="text-[10px] font-bold uppercase tracking-wide bg-black/25 px-2 py-0.5 rounded">
                        {r.status}
                      </span>
                    </div>
                    <div className="p-3.5 space-y-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="font-bold text-[#1A1410]">{r.guestName || r.guestSummaryMasked}</span>
                        <span className="font-mono text-[#1B5E38] font-bold">{r.guestMobile || ''}</span>
                      </div>
                      <p className="text-[#5E4F41]">
                        <strong>{r.date}</strong> · <strong>{r.timeSlot}</strong> · {r.partySize} guest{r.partySize > 1 ? 's' : ''}
                      </p>
                      {r.notes && <p className="text-[#756455] bg-[#FAF6F0] rounded px-2.5 py-1.5">Note: {r.notes}</p>}
                      <div className="pt-2 flex flex-wrap gap-1.5">
                        {r.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void onUpdateReservation(r.reservationId, 'confirmed')}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#1B5E38] text-white font-bold text-[11px] cursor-pointer"
                          >
                            Confirm
                          </button>
                        )}
                        {(r.status === 'pending' || r.status === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => void onUpdateReservation(r.reservationId, 'seated')}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#1C3D6B] text-white font-bold text-[11px] cursor-pointer"
                          >
                            Mark Seated
                          </button>
                        )}
                        {r.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => void onUpdateReservation(r.reservationId, 'cancelled')}
                            className="min-h-[32px] px-2.5 rounded-lg border border-[#CFC3B0] text-[#5E4F41] font-bold text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[32px] px-2.5 rounded-lg bg-[#167A40] text-white font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3 h-3" />
                          WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={() => void onDeleteReservation(r.reservationId)}
                          className="ml-auto w-8 h-8 rounded-lg border border-[#E5B8B8] text-[#8B1E1E] hover:bg-[#FDF2F2] flex items-center justify-center cursor-pointer"
                          title="Delete booking"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: Full Menu & Price Catalogue Manager */}
      {tab === 'menu' && (
        <MenuManagerTab
          catalog={catalog}
          onAddDish={onAddDish}
          onUpdateDish={onUpdateDish}
          onDeleteDish={onDeleteDish}
        />
      )}

      {/* TAB 1: Single-Screen Active Tables Floor Grid + Right Settle Panel */}
      {tab === 'active' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
          {/* Left 7-Col: All 12 Color-Coded Tables */}
          <div className="lg:col-span-7 overflow-y-auto slim-scroll pr-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {tables.map((t) => {
                const sess = sessions.find((s) => s.tableId === t.id);
                const zTheme = getZoneTheme(t.zone);
                const isSelected = selectedTableId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTableId(t.id)}
                    className={`rounded-xl border text-left overflow-hidden transition-all cursor-pointer ${
                      isSelected ? 'ring-2 ring-[#1A1410] border-[#1A1410]' : zTheme.border
                    } ${sess ? 'bg-white shadow-sm' : 'bg-[#FAF6F0]/80'}`}
                  >
                    <div className={`${zTheme.headerBg} text-white px-3 py-2 flex items-center justify-between`}>
                      <span className="font-display text-base font-bold">{t.label}</span>
                      <span className="text-[10px] font-semibold bg-black/20 px-1.5 py-0.5 rounded">
                        {sess ? 'OCCUPIED' : 'FREE'}
                      </span>
                    </div>
                    <div className="p-3">
                      <p className="text-[11px] text-[#6B5A4C] truncate">{t.zone}</p>
                      {sess ? (
                        <>
                          <p className="text-xs font-bold text-[#1A1410] truncate mt-1">{sess.guestName}</p>
                          <p className="font-mono text-lg font-bold text-[#1B5E38] tabular-nums mt-0.5">
                            ₹{sess.runningTotal.toFixed(2)}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-[#948374] mt-3">Ready for next guest</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5-Col: Selected Table Bill Settlement + Guest Review + WhatsApp */}
          <div className="lg:col-span-5 rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] overflow-hidden flex flex-col min-h-0">
            {activeSession ? (
              <>
                <div className={`${getTableTheme(activeSession.tableId).headerBg} text-white px-4 py-3 flex items-center justify-between shrink-0`}>
                  <div>
                    <h3 className="font-display text-xl font-bold">{activeSession.tableLabel} Bill</h3>
                    <p className="text-xs text-white/85">{activeSession.guestName} · {activeSession.guestMobileMasked}</p>
                  </div>
                  <span className="font-mono text-2xl font-bold tabular-nums">
                    ₹{activeSession.runningTotal.toFixed(2)}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto slim-scroll p-4 space-y-2">
                  {mergedActiveItems.map((it) => (
                    <div key={it.nameEn} className="flex justify-between text-xs py-1.5 border-b border-[#EFE7DA]">
                      <span className="font-semibold text-[#1A1410]">{it.qty}× {it.nameEn}</span>
                      <span className="font-mono tabular-nums">₹{(it.qty * it.price).toFixed(2)}</span>
                    </div>
                  ))}
                  {mergedActiveItems.length === 0 && (
                    <p className="text-xs text-[#756455] py-4 text-center">Guest checked in — no orders sent yet.</p>
                  )}

                  {/* Quick Guest Rating & Review captured at checkout */}
                  <div className="pt-3 mt-2 border-t border-[#E6DCD0] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#382A20]">Guest Review (Optional)</span>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setSettleRating(n === settleRating ? 0 : n)}
                            className="p-0.5 cursor-pointer"
                            aria-label={`Rate ${n} stars`}
                          >
                            <Star
                              className={`w-4 h-4 ${
                                n <= settleRating ? 'fill-[#C28A1C] text-[#C28A1C]' : 'text-[#C8BCB0]'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={240}
                      value={settleReview}
                      onChange={(e) => setSettleReview(e.target.value)}
                      placeholder="e.g., Crispy dosa & hot filter coffee!"
                      className="w-full min-h-[36px] rounded-lg border border-[#D4C7B4] bg-[#FAF7F2] px-3 text-xs focus:outline-none focus:border-[#1B5E38]"
                    />
                  </div>
                </div>

                <div className="p-4 bg-[#F6F0E6] border-t border-[#DED4C4] space-y-2.5 shrink-0">
                  <div className="flex justify-between text-[11px] text-[#5C4E41]">
                    <span>Sub ₹{activeSession.runningSubtotal.toFixed(2)} · CGST ₹{activeSession.cgst.toFixed(2)} · SGST ₹{activeSession.sgst.toFixed(2)}</span>
                    <span className="font-mono font-bold text-[#1A1410]">₹{activeSession.runningTotal.toFixed(2)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['upi', 'cash', 'card'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={`min-h-[34px] rounded-lg text-xs font-bold uppercase cursor-pointer ${
                          paymentMethod === m ? 'bg-[#1A1410] text-white' : 'bg-white border border-[#D4C7B4] text-[#4A3B32]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={settling}
                    onClick={handleSettle}
                    className="w-full min-h-[44px] rounded-xl bg-[#167A40] hover:bg-[#126434] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {settling
                      ? 'Clearing…'
                      : mergedActiveItems.length === 0
                        ? 'Clear Table & Ready for Next Guest'
                        : 'Settle Bill & Open WhatsApp Invoice'}
                  </button>
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <Receipt className="w-8 h-8 text-[#9E8A78] mb-2" />
                <p className="font-display text-xl font-bold text-[#1A1410]">No active bill on {selectedTableId}</p>
                <p className="text-xs text-[#6B5A4C] mt-1">Click an occupied color-coded table tile on the left to review and settle its bill.</p>
                <button
                  type="button"
                  onClick={() => {
                    const found = tables.find((x) => x.id === selectedTableId);
                    onOpenGuestTable(selectedTableId, found?.qrSig || '');
                  }}
                  className="mt-4 px-4 py-2 rounded-lg bg-[#1A1410] text-white text-xs font-bold cursor-pointer"
                >
                  Open {selectedTableId} as Guest
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Saved Bills Archive WITH Review Column & WhatsApp Send */}
      {tab === 'archive' && (
        <div className="flex-1 min-h-0 rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#E6DCD0] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#FAF6F0]">
            <div>
              <h3 className="font-display text-xl font-bold text-[#1A1410]">Saved Bills &amp; Guest Reviews</h3>
              <p className="text-[11px] text-[#6B5A4C]">Permanent GST invoices · Click WhatsApp to send directly to the guest login mobile.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#756455] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                  placeholder="Search bill, table, review…"
                  className="min-h-[34px] rounded-lg border border-[#D4C7B4] bg-white pl-8 pr-2.5 text-xs focus:outline-none focus:border-[#1C3D6B]"
                />
              </div>
              <button
                type="button"
                onClick={() => triggerFileDownload('crown_hotel_bills.csv', buildBillsCsv(bills), 'text/csv')}
                className="min-h-[34px] px-3 rounded-lg bg-[#1C3D6B] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto slim-scroll">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="sticky top-0 bg-[#1C3D6B] text-white z-10">
                <tr>
                  <th className="py-2.5 px-3 font-bold">Bill #</th>
                  <th className="py-2.5 px-3 font-bold">Table</th>
                  <th className="py-2.5 px-3 font-bold">Guest &amp; Mobile</th>
                  <th className="py-2.5 px-3 font-bold">Mode</th>
                  <th className="py-2.5 px-3 font-bold text-right">Total</th>
                  <th className="py-2.5 px-3 font-bold w-64">Review &amp; Rating</th>
                  <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-sm text-[#6B5A4C]">
                      No finalized bills yet. Settle an active table bill to archive it here permanently.
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((b) => {
                    const tTheme = getTableTheme(b.tableId);
                    const isEditing = editingReviewId === b.billId;
                    return (
                      <tr key={b.billId} className="border-b border-[#EFE7DA] hover:bg-[#FAF6F0]">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#1A1410] whitespace-nowrap">{b.billId}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${tTheme.chipBg}`}>
                            {b.tableLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-[#1A1410]">{b.guestName || b.guestSummaryMasked}</p>
                          <p className="font-mono text-[10px] text-[#6B5A4C]">{b.guestMobile || 'Encrypted'}</p>
                        </td>
                        <td className="py-2.5 px-3 uppercase font-semibold">{b.paymentMethod}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1B5E38] tabular-nums">
                          ₹{b.total.toFixed(2)}
                        </td>
                        {/* Dedicated REVIEW COLUMN */}
                        <td className="py-2.5 px-3">
                          {isEditing ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <button key={n} type="button" onClick={() => setDraftRating(n)} className="cursor-pointer">
                                    <Star className={`w-3.5 h-3.5 ${n <= draftRating ? 'fill-[#C28A1C] text-[#C28A1C]' : 'text-[#CCC]'}`} />
                                  </button>
                                ))}
                              </div>
                              <div className="flex gap-1">
                                <input
                                  type="text"
                                  maxLength={240}
                                  value={draftReview}
                                  onChange={(e) => setDraftReview(e.target.value)}
                                  className="flex-1 min-h-[28px] rounded border border-[#CFC3B0] px-2 text-[11px]"
                                  placeholder="Write guest review…"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveInlineReview(b.billId)}
                                  className="px-2 rounded bg-[#1B5E38] text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                {b.rating ? (
                                  <div className="flex items-center gap-0.5 mb-0.5">
                                    {[1, 2, 3, 4, 5].map((n) => (
                                      <Star key={n} className={`w-3 h-3 ${n <= (b.rating || 0) ? 'fill-[#C28A1C] text-[#C28A1C]' : 'text-[#DDD]'}`} />
                                    ))}
                                  </div>
                                ) : null}
                                <p className="text-[11px] text-[#4A3B32] line-clamp-2">
                                  {b.review || <span className="text-[#948374]">No review yet</span>}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReviewId(b.billId);
                                  setDraftRating(b.rating || 5);
                                  setDraftReview(b.review || '');
                                }}
                                className="text-[10px] font-bold text-[#1C3D6B] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                {b.review || b.rating ? 'Edit' : '+ Add'}
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                          <a
                            href={buildWhatsAppBillUrl(b)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md bg-[#167A40] hover:bg-[#126434] text-white px-2.5 py-1 text-[11px] font-bold"
                            title="Send bill via WhatsApp to guest mobile"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => setPrintBill(b)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#CFC3B0] bg-white px-2 py-1 text-[11px] font-bold text-[#1A1410] hover:bg-[#F4EFE6] cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            Print
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Zone-Colored Scannable Table QR Tent Cards */}
      {tab === 'qr' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="no-print rounded-xl bg-[#FFFDF9] border border-[#DED4C4] p-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#4A3B32]">
                WhatsApp:
                <input
                  type="tel"
                  value={qrWhatsAppNumber}
                  onChange={(e) => setQrWhatsAppNumber(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-32 min-h-[32px] rounded-lg border border-[#CFC3B0] bg-white px-2 text-xs font-mono text-[#1A1410]"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#4A3B32]">
                Site URL:
                <input
                  type="url"
                  value={qrBaseUrl}
                  onChange={(e) => handleQrBaseUrlChange(e.target.value)}
                  placeholder="https://your-live-hotel-url.com"
                  className="w-56 min-h-[32px] rounded-lg border border-[#CFC3B0] bg-white px-2 text-[11px] font-mono text-[#1A1410]"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={buildWhatsAppBatchQrUrl({
                  mobile: qrWhatsAppNumber,
                  title: 'Tables 1–4 Unique QR Links',
                  entries: tables.slice(0, 4).map((t) => ({
                    label: t.label,
                    zone: t.zone,
                    url: buildTableOrderUrl(t.id),
                  })),
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#167A40] hover:bg-[#126434] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send Tables 1–4
              </a>
              <a
                href={buildWhatsAppBatchQrUrl({
                  mobile: qrWhatsAppNumber,
                  title: `All ${tables.length} Table QR Links`,
                  entries: tables.map((t) => ({
                    label: t.label,
                    zone: t.zone,
                    url: buildTableOrderUrl(t.id),
                  })),
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#1B5E38] hover:bg-[#154A2C] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send All {tables.length}
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg bg-[#6E1F2E] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print All
              </button>
            </div>
          </div>
          {isPrivateAiStudioHost && (
            <div className="no-print text-[11px] font-medium bg-[#FCEEEE] border border-[#E3B0B0] text-[#7A1C1C] rounded-lg px-3 py-2 shrink-0 leading-relaxed">
              <strong>Warning — Phone scan will show &ldquo;Page not found&rdquo;:</strong>{' '}
              The current link (<code>{normalizedQrBase}</code>) requires Google AI Studio login.
              Paste your public deployed URL (for example your <strong>Render / Railway / Cloud Run</strong> or published custom URL) into <strong>Site URL</strong> above before printing or downloading QR cards.
            </div>
          )}
          <div className="flex-1 overflow-y-auto slim-scroll pr-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {tables.map((t) => {
                const zTheme = getZoneTheme(t.zone);
                const fullQrUrl = buildTableOrderUrl(t.id);
                const imgSrc = buildServerQrPngUrl(t.id, false);
                const downloadSrc = buildServerQrPngUrl(t.id, true);
                const isCopied = copiedTableId === t.id;
                return (
                  <div key={t.id} className={`rounded-2xl bg-white border overflow-hidden flex flex-col items-center text-center ${zTheme.border}`}>
                    <div className={`w-full py-2 text-white ${zTheme.headerBg}`}>
                      <p className="font-display text-lg font-bold leading-none">{t.label}</p>
                      <p className="text-[10px] text-white/85">{t.zone}</p>
                    </div>
                    <div className="p-3 w-full">
                      {qrFailedIds[t.id] ? (
                        <div className="w-36 h-36 mx-auto rounded-lg border border-dashed border-[#CFC3B0] bg-[#FAF6F0] flex flex-col items-center justify-center p-2 text-[11px] text-[#6B5A4C]">
                          <QrCode className="w-6 h-6 mb-1 text-[#A63D1C]" />
                          QR failed to load
                        </div>
                      ) : (
                        <img
                          key={imgSrc}
                          src={imgSrc}
                          alt={`QR ${t.label}`}
                          onError={() => setQrFailedIds((prev) => ({ ...prev, [t.id]: true }))}
                          className="w-36 h-36 mx-auto rounded-md border border-[#EDE5D8] bg-white p-1"
                        />
                      )}
                      <p className="font-tamil text-[11px] font-semibold text-[#382A20] mt-2">ஆர்டர் செய்ய ஸ்கேன்</p>
                      <p className="font-mono text-[10px] text-[#6B5A4C] truncate mt-0.5">{t.id} · ?table={t.id}</p>
                      <div className="no-print mt-2 grid grid-cols-3 gap-1">
                        <a
                          href={buildWhatsAppSingleTableQrUrl({
                            mobile: qrWhatsAppNumber,
                            tableLabel: t.label,
                            zone: t.zone,
                            url: fullQrUrl,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[30px] rounded-lg bg-[#167A40] hover:bg-[#126434] text-white text-[10px] font-bold inline-flex items-center justify-center gap-0.5"
                          title="Send on WhatsApp"
                        >
                          <MessageCircle className="w-3 h-3" />
                          WA
                        </a>
                        <a
                          href={downloadSrc}
                          download={`Crown_Hotel_${t.id}_QR.png`}
                          className="min-h-[30px] rounded-lg border border-[#CFC3B0] bg-[#FAF6F0] hover:bg-[#EFE7DA] text-[#1A1410] text-[10px] font-bold inline-flex items-center justify-center gap-0.5"
                          title="Download PNG image"
                        >
                          <Download className="w-3 h-3" />
                          PNG
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyTableLink(t.id)}
                          className="min-h-[30px] rounded-lg border border-[#CFC3B0] bg-white hover:bg-[#FAF6F0] text-[#1A1410] text-[10px] font-bold inline-flex items-center justify-center gap-0.5 cursor-pointer"
                          title="Copy table ordering link"
                        >
                          {isCopied ? <Check className="w-3 h-3 text-[#167A40]" /> : <Copy className="w-3 h-3" />}
                          {isCopied ? 'OK' : 'Link'}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenGuestTable(t.id, '')}
                        className={`no-print mt-1.5 w-full min-h-[30px] rounded-lg text-[11px] font-bold cursor-pointer ${zTheme.chipBg}`}
                      >
                        Test Guest Scan
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: Laptop C:\Hotel Folder Sync */}
      {tab === 'folder' && (
        <div className="flex-1 min-h-0 overflow-y-auto slim-scroll">
          <div className="max-w-xl rounded-2xl bg-[#FFFDF9] border border-[#8A4B14]/30 overflow-hidden h-fit">
            <div className="bg-[#8A4B14] text-white px-5 py-3">
              <h3 className="font-display text-xl font-bold">Laptop Folder Sync (C:\Hotel)</h3>
            </div>
            <div className="p-5 space-y-3.5">
              <p className="text-xs leading-relaxed text-[#524337]">
                Connect <span className="font-mono font-bold text-[#1A1410]">C:\Hotel</span> once in Chrome or Edge to automatically save finalized bills (including reviews!), CSV ledger, and catalog backups straight to your laptop drive.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleConnectFolder}
                  className="min-h-[40px] px-4 rounded-xl bg-[#8A4B14] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  {folderName ? `Linked: ${folderName}` : 'Connect C:\\Hotel Folder'}
                </button>
                {Boolean(folderHandle) && (
                  <button
                    type="button"
                    onClick={handleManualSync}
                    className="min-h-[40px] px-3 rounded-xl border border-[#CFC3B0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Sync Now
                  </button>
                )}
              </div>
              {syncMessage && <p className="text-xs bg-[#F9F1E7] border border-[#E0C9AE] rounded-lg px-3 py-2 text-[#6E3B0F]">{syncMessage}</p>}
              <div className="pt-3 border-t border-[#EFE7DA] flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onDownloadWindowsBat}
                  className="min-h-[36px] px-3 rounded-lg border border-[#CFC3B0] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Setup_C_Hotel_Folder.bat
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFullJson}
                  className="min-h-[36px] px-3 rounded-lg bg-[#1A1410] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Full Backup JSON
                </button>
              </div>
              {!supportsLocalFolderSync() && (
                <p className="text-[11px] text-[#756455]">Open in desktop Chrome/Edge to write directly to C:\Hotel.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settled GST Invoice Modal with Primary WHATSAPP SEND Button */}
      {printBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="print-surface w-full max-w-md rounded-2xl bg-white overflow-hidden shadow-2xl border border-[#DED4C4]">
            <div className={`${getTableTheme(printBill.tableId).headerBg} text-white px-5 py-4 text-center`}>
              <p className="font-display text-2xl font-bold">Crown Hotel</p>
              <p className="text-xs text-white/90">GST Tax Invoice · {printBill.billId}</p>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#6B5A4C]">Table · Guest</span>
                <span className="font-bold text-[#1A1410]">
                  {printBill.tableLabel} · {printBill.guestName || printBill.guestSummaryMasked}
                </span>
              </div>
              {printBill.guestMobile && (
                <div className="flex justify-between">
                  <span className="text-[#6B5A4C]">WhatsApp Mobile</span>
                  <span className="font-mono font-bold text-[#167A40]">{printBill.guestMobile}</span>
                </div>
              )}

              <div className="border-t border-b border-dashed border-[#CFC3B0] py-2.5 space-y-1 text-sm">
                {printBill.items.map((it) => (
                  <div key={it.dishId} className="flex justify-between">
                    <span>{it.qty}× {it.nameEn}</span>
                    <span className="font-mono tabular-nums">₹{(it.qty * it.price).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between text-base font-bold text-[#1A1410]">
                <span>Grand Total (incl. 5% GST)</span>
                <span className="font-mono text-[#1B5E38] tabular-nums">₹{printBill.total.toFixed(2)}</span>
              </div>

              {(printBill.rating || printBill.review) && (
                <div className="rounded-lg bg-[#FEF8EB] border border-[#E6CE9B] px-3 py-2">
                  {printBill.rating && (
                    <div className="flex items-center gap-0.5 mb-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className={`w-3.5 h-3.5 ${n <= (printBill.rating || 0) ? 'fill-[#C28A1C] text-[#C28A1C]' : 'text-[#DDD]'}`} />
                      ))}
                    </div>
                  )}
                  {printBill.review && <p className="text-[11px] text-[#4A3B32]">{printBill.review}</p>}
                </div>
              )}

              <div className="no-print space-y-2 pt-2">
                <a
                  href={buildWhatsAppBillUrl(printBill)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    const targetBill = printBill;
                    window.setTimeout(() => finalizeAndCloseBill(targetBill), 150);
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#167A40] hover:bg-[#126434] text-white text-sm font-bold flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  Send Bill to Guest on WhatsApp
                </a>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintAndClear(printBill)}
                    className="flex-1 min-h-[40px] rounded-xl bg-[#1A1410] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => finalizeAndCloseBill(printBill)}
                    className="px-4 min-h-[40px] rounded-xl border border-[#CFC3B0] text-xs font-bold text-[#1A1410] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
