import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Clock,
  Lock,
  MessageCircle,
  Minus,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Utensils,
  Volume2,
  X,
} from 'lucide-react';
import type { ActiveTableSession, DishCategory, DishItem, TableConfig, TableOrder } from '../types/hotel';
import { DishVisual } from './DishVisual';
import { BrandLogo } from './BrandLogo';
import { playOrderConfirmChime, speakDish } from '../utils/audio';
import {
  buildWhatsAppRunningBillUrl,
  CATEGORY_COLORS,
  getTableTheme,
  getZoneTheme,
} from '../utils/zoneColors';

interface CustomerOrderViewProps {
  catalog: DishItem[];
  tables: TableConfig[];
  initialTableId: string;
  initialQrSig: string;
  qrLocked: boolean;
  session: ActiveTableSession | null;
  guestMobileRaw: string;
  tableOrders: TableOrder[];
  onCheckIn: (tableId: string, guestName: string, guestMobile: string, sig: string) => Promise<string | null>;
  onPlaceOrder: (items: { dishId: string; qty: number }[], notes: string) => Promise<string | null>;
  onUpdateOrder: (orderId: string, items: { dishId: string; qty: number }[], notes: string) => Promise<string | null>;
  onCancelOrder: (orderId: string) => Promise<string | null>;
  onSwitchTable: () => void;
}

const CATEGORIES: { id: 'all' | DishCategory; labelEn: string; labelTa: string }[] = [
  { id: 'all', labelEn: 'All', labelTa: 'அனைத்தும்' },
  { id: 'tiffin', labelEn: 'Tiffin', labelTa: 'டிபன்' },
  { id: 'dosa', labelEn: 'Dosa', labelTa: 'தோசை' },
  { id: 'rice', labelEn: 'Rice', labelTa: 'சாதம்' },
  { id: 'snacks', labelEn: 'Vadai & Snacks', labelTa: 'வடை' },
  { id: 'beverages', labelEn: 'Coffee & Tea', labelTa: 'காபி & டீ' },
  { id: 'sweets', labelEn: 'Sweets', labelTa: 'இனிப்பு' },
];

export const CustomerOrderView: React.FC<CustomerOrderViewProps> = ({
  catalog,
  tables,
  initialTableId,
  initialQrSig,
  qrLocked,
  session,
  guestMobileRaw,
  tableOrders,
  onCheckIn,
  onPlaceOrder,
  onUpdateOrder,
  onCancelOrder,
  onSwitchTable,
}) => {
  const [tableId, setTableId] = useState(initialTableId || 'T01');
  const [guestName, setGuestName] = useState('');
  const [guestMobile, setGuestMobile] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialTableId) setTableId(initialTableId);
  }, [initialTableId]);

  const [lang, setLang] = useState<'both' | 'ta' | 'en'>('both');
  const [category, setCategory] = useState<'all' | DishCategory>('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editItems, setEditItems] = useState<Record<string, number>>({});
  const [editNotes, setEditNotes] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [orderActionBusy, setOrderActionBusy] = useState<string | null>(null);
  const [orderActionMsg, setOrderActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [orderFeedback, setOrderFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // When a table is cleared/settled, wipe all previous customer details & cart immediately for the next guest
  useEffect(() => {
    if (session === null) {
      setGuestName('');
      setGuestMobile('');
      setLoginError(null);
      setCart({});
      setNotes('');
      setSearch('');
      setMobileCartOpen(false);
      setOrdersModalOpen(false);
      setEditingOrderId(null);
      setEditItems({});
      setEditNotes('');
      setConfirmCancelId(null);
      setOrderActionMsg(null);
      setOrderFeedback(null);
    }
  }, [session]);

  const filteredDishes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((d) => {
      if (!d.available) return false;
      if (category !== 'all' && d.category !== category) return false;
      if (!q) return true;
      return (
        d.nameEn.toLowerCase().includes(q) ||
        d.nameTa.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q)
      );
    });
  }, [catalog, category, search]);

  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([dishId, qty]) => {
        const dish = catalog.find((d) => d.id === dishId);
        return dish ? { dish, qty } : null;
      })
      .filter((x): x is { dish: DishItem; qty: number } => Boolean(x));
  }, [cart, catalog]);

  const cartCount = cartEntries.reduce((s, e) => s + e.qty, 0);
  const cartSubtotal = cartEntries.reduce((s, e) => s + e.dish.price * e.qty, 0);

  const updateQty = (dishId: string, delta: number) => {
    setCart((prev) => ({
      ...prev,
      [dishId]: Math.max(0, (prev[dishId] || 0) + delta),
    }));
  };

  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    const err = await onCheckIn(tableId, guestName, guestMobile, qrLocked ? initialQrSig : '');
    setSubmitting(false);
    if (err) setLoginError(err);
    else playOrderConfirmChime();
  };

  const handleConfirmOrder = async () => {
    if (cartEntries.length === 0) return;
    setOrderFeedback(null);
    setSubmitting(true);
    const err = await onPlaceOrder(
      cartEntries.map((e) => ({ dishId: e.dish.id, qty: e.qty })),
      notes
    );
    setSubmitting(false);
    if (err) {
      setOrderFeedback({ type: 'err', text: err });
    } else {
      playOrderConfirmChime();
      setCart({});
      setNotes('');
      setMobileCartOpen(false);
      setOrderFeedback({ type: 'ok', text: 'Sent to kitchen. Your chef is preparing it now.' });
      speakDish('உங்கள் ஆர்டர் சமையலறைக்கு அனுப்பப்பட்டது.', 'Your order has been sent to the kitchen.', lang);
    }
  };

  const statusStepIndex = (status: TableOrder['status']) => {
    if (status === 'queued') return 0;
    if (status === 'cooking') return 1;
    if (status === 'ready' || status === 'picked_up') return 2;
    return 3;
  };

  const statusMeta = (status: TableOrder['status']) => {
    if (status === 'queued') return { label: 'Waiting for Cook', ta: 'திருத்தலாம் / ரத்து செய்யலாம்', cls: 'bg-[#167A40] text-white' };
    if (status === 'cooking') return { label: 'Cooking Started · Locked', ta: 'சமைக்கிறது · மாற்ற முடியாது', cls: 'bg-[#B36B08] text-white' };
    if (status === 'ready') return { label: 'Ready at Pass · Locked', ta: 'தயாராக உள்ளது', cls: 'bg-[#1B5E38] text-white' };
    if (status === 'picked_up') return { label: 'On the Way · Locked', ta: 'கொண்டு வருகிறோம்', cls: 'bg-[#1C3D6B] text-white' };
    return { label: 'Served · Locked', ta: 'பரிமாறப்பட்டது', cls: 'bg-[#4A3B32] text-white' };
  };

  const startEditingOrder = (ord: TableOrder) => {
    if (ord.status !== 'queued') {
      setOrderActionMsg({ type: 'err', text: 'Cooking has already started — this order is locked.' });
      return;
    }
    const next: Record<string, number> = {};
    ord.items.forEach((it) => {
      next[it.dishId] = it.qty;
    });
    setEditItems(next);
    setEditNotes(ord.notes || '');
    setConfirmCancelId(null);
    setOrderActionMsg(null);
    setEditingOrderId(ord.orderId);
  };

  const saveEditedOrder = async (ord: TableOrder) => {
    const itemsPayload = Object.entries(editItems)
      .filter(([, q]) => q > 0)
      .map(([dishId, qty]) => ({ dishId, qty }));
    setOrderActionBusy(ord.orderId);
    setOrderActionMsg(null);
    const err = await onUpdateOrder(ord.orderId, itemsPayload, editNotes);
    setOrderActionBusy(null);
    if (err) {
      setOrderActionMsg({ type: 'err', text: err });
      if (err.toLowerCase().includes('cooking')) setEditingOrderId(null);
    } else {
      setEditingOrderId(null);
      setOrderActionMsg({
        type: 'ok',
        text: itemsPayload.length === 0 ? `${ord.orderId} cancelled.` : `${ord.orderId} updated.`,
      });
    }
  };

  const confirmCancelOrder = async (orderId: string) => {
    setOrderActionBusy(orderId);
    setOrderActionMsg(null);
    const err = await onCancelOrder(orderId);
    setOrderActionBusy(null);
    setConfirmCancelId(null);
    if (err) {
      setOrderActionMsg({ type: 'err', text: err });
    } else {
      setEditingOrderId((prev) => (prev === orderId ? null : prev));
      setOrderActionMsg({ type: 'ok', text: `${orderId} cancelled and removed from kitchen.` });
    }
  };

  // Automatically close edit/cancel controls if kitchen starts cooking this order in real time
  useEffect(() => {
    if (!editingOrderId) return;
    const match = tableOrders.find((o) => o.orderId === editingOrderId);
    if (!match || match.status !== 'queued') {
      setEditingOrderId(null);
      if (match && match.status !== 'queued') {
        setOrderActionMsg({ type: 'err', text: `Cooking started on ${match.orderId} — it is now locked.` });
      }
    }
  }, [tableOrders, editingOrderId]);

  // --- STEP 1: Single-Screen Compact Check-In ---
  if (!session) {
    const selectedTbl = tables.find((t) => t.id === tableId);
    const zTheme = getZoneTheme(selectedTbl?.zone);
    return (
      <div className="h-[calc(100vh-88px)] flex items-center justify-center p-2">
        <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-2xl overflow-hidden heritage-card">
          {/* Left Rich Photo & Color Band */}
          <div className={`hidden md:flex md:col-span-5 relative flex-col justify-between p-6 text-white ${zTheme.headerBg}`}>
            <img
              src="/assets/aistudio/Elegant_Hotel_Dining_Room_with_Illuminated_Sign_76555e69.png"
              alt="Crown Hotel dining room"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
            <div className="relative z-10 space-y-4">
              <BrandLogo variant="light" compact subtitle="Table Check-In" />
              <div>
                <p className="text-[11px] uppercase tracking-[0.16em] font-semibold text-[#F7DC91]">
                  {qrLocked ? 'QR Verified Table' : 'Easy Table Check-In'}
                </p>
                <h2 className="font-display text-4xl font-bold mt-1 leading-tight">
                  {selectedTbl?.label || 'Welcome'}
                </h2>
                <p className="text-xs text-white/90 mt-1">{selectedTbl?.zone || 'Pure Tamil Veg Dining'}</p>
              </div>
            </div>
            <div className="relative z-10 space-y-2 text-xs text-white/90">
              <p className="font-tamil text-sm font-semibold">மேசை எண், பெயர் மற்றும் வாட்ஸ்அப் எண் போதும்.</p>
              <p>Your final GST bill will be ready to send directly to your WhatsApp number after payment.</p>
            </div>
          </div>

          {/* Right 3-Field Form */}
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <h2 className="font-display text-3xl font-bold text-[#1A1410]">
              Enter Your Table Details
            </h2>
            <p className="text-xs text-[#6B5A4C] mt-1">
              Just 3 quick fields — your WhatsApp number receives the bill at checkout.
            </p>

            <form onSubmit={handleCheckInSubmit} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="guest-table" className="block text-xs font-bold text-[#382A20] mb-1">
                  Table Number / மேசை எண்
                </label>
                <select
                  id="guest-table"
                  value={tableId}
                  disabled={qrLocked}
                  onChange={(e) => setTableId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#CFC3B0] bg-[#FAF7F2] px-3.5 text-sm font-semibold text-[#1A1410] focus:outline-none focus:border-[#1B5E38]"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} — {t.zone} ({t.seats} Seats)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="guest-name" className="block text-xs font-bold text-[#382A20] mb-1">
                  Your Name / உங்கள் பெயர்
                </label>
                <input
                  id="guest-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  placeholder="e.g., Murugan / முருகன்"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#CFC3B0] bg-[#FAF7F2] px-3.5 text-sm text-[#1A1410] focus:outline-none focus:border-[#1B5E38]"
                />
              </div>

              <div>
                <label htmlFor="guest-mobile" className="block text-xs font-bold text-[#382A20] mb-1">
                  WhatsApp Mobile Number / மொபைல் எண்
                </label>
                <input
                  id="guest-mobile"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={15}
                  placeholder="10-digit WhatsApp number"
                  value={guestMobile}
                  onChange={(e) => setGuestMobile(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#CFC3B0] bg-[#FAF7F2] px-3.5 text-sm font-mono tabular-nums text-[#1A1410] focus:outline-none focus:border-[#1B5E38]"
                />
              </div>

              {loginError && (
                <div className="rounded-lg bg-[#FCEEEE] border border-[#E3B0B0] px-3 py-2 text-xs text-[#8A1C1C]">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full min-h-[48px] rounded-xl text-white font-bold text-sm transition-colors cursor-pointer disabled:opacity-60 ${zTheme.headerBg} hover:opacity-95`}
              >
                {submitting ? 'Opening Menu…' : 'Start Ordering / ஆர்டர் செய்யவும்'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // --- STEP 2: Single-Screen Split Menu + Live Cart & WhatsApp Bill Panel ---
  const tTheme = getTableTheme(session.tableId);

  const runningMergedItems = Array.from(
    tableOrders.reduce((acc, o) => {
      o.items.forEach((it) => {
        const cur = acc.get(it.dishId);
        if (cur) cur.qty += it.qty;
        else acc.set(it.dishId, { nameEn: it.nameEn, qty: it.qty, price: it.price });
      });
      return acc;
    }, new Map<string, { nameEn: string; qty: number; price: number }>()).values()
  );

  const waGuestUrl = buildWhatsAppRunningBillUrl({
    tableLabel: session.tableLabel,
    guestName: session.guestName,
    guestMobile: guestMobileRaw,
    items: runningMergedItems,
    subtotal: session.runningSubtotal,
    cgst: session.cgst,
    sgst: session.sgst,
    total: session.runningTotal,
  });

  const BasketPanelContent = () => (
    <div className="flex flex-col h-full">
      <div className={`px-4 py-3 text-white ${tTheme.headerBg} flex items-center justify-between`}>
        <div>
          <p className="font-display text-lg font-bold leading-tight">{session.tableLabel} Order</p>
          <p className="text-[11px] text-white/85">{session.guestName} · {session.guestMobileMasked}</p>
        </div>
        <button
          type="button"
          onClick={onSwitchTable}
          className="text-[11px] font-semibold bg-white/18 hover:bg-white/28 px-2.5 py-1 rounded-md cursor-pointer"
        >
          Switch
        </button>
      </div>

      {/* Live Order Status Tracker (always viewable & editable while waiting for cook) */}
      {tableOrders.length > 0 && (
        <div className="p-3 bg-[#1E1712] text-[#FAF5EB] border-b border-[#3A2F26] max-h-56 overflow-y-auto slim-scroll space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#F5D27B]">
              Placed Orders ({tableOrders.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setOrderActionMsg(null);
                setOrdersModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded bg-white/14 hover:bg-white/24 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"
            >
              <ClipboardList className="w-3 h-3" />
              View / Edit All
            </button>
          </div>
          {tableOrders.map((ord) => {
            const step = statusStepIndex(ord.status);
            const canModify = ord.status === 'queued';
            return (
              <div key={ord.orderId} className="rounded-lg bg-[#2B221B] p-2.5 border border-[#423429] space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono font-bold text-[#F5D27B]">{ord.orderId}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
                    {!canModify && <Lock className="w-2.5 h-2.5 text-[#F4B95E]" />}
                    <span className="text-white/85">₹{ord.subtotal.toFixed(0)}</span>
                  </span>
                </div>
                <p className="text-[10px] text-[#E6DDD0] truncate">
                  {ord.items.map((it) => `${it.qty}× ${it.nameEn}`).join(', ')}
                </p>
                <div className="grid grid-cols-4 gap-1 text-[10px] text-center">
                  {[
                    ['Sent', Clock],
                    ['Cook', ChefHat],
                    ['Way', Utensils],
                    ['Done', CheckCircle2],
                  ].map(([lbl, Icon], idx) => {
                    const Comp = Icon as React.FC<{ className?: string }>;
                    return (
                      <div
                        key={String(lbl)}
                        className={`rounded py-1 flex flex-col items-center gap-0.5 ${
                          idx <= step ? 'bg-[#1B5E38] text-white font-semibold' : 'bg-[#1B1511] text-[#8F8070]'
                        }`}
                      >
                        <Comp className="w-3 h-3" />
                        <span>{String(lbl)}</span>
                      </div>
                    );
                  })}
                </div>
                {canModify ? (
                  <div className="flex gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setOrdersModalOpen(true);
                        startEditingOrder(ord);
                      }}
                      className="flex-1 min-h-[26px] rounded bg-[#1C3D6B] hover:bg-[#163157] text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOrdersModalOpen(true);
                        setConfirmCancelId(ord.orderId);
                      }}
                      className="flex-1 min-h-[26px] rounded bg-[#8F2828] hover:bg-[#731F1F] text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                      Cancel
                    </button>
                  </div>
                ) : (
                  <p className="text-[10px] text-[#F4B95E] inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" />
                    Cooking started — cannot edit or cancel
                  </p>
                )}
              </div>
            );
          })}
          {session.runningTotal > 0 && (
            <a
              href={waGuestUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[34px] rounded-lg bg-[#167A40] hover:bg-[#126635] text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Send My Bill on WhatsApp (₹{session.runningTotal.toFixed(0)})
            </a>
          )}
        </div>
      )}

      {/* Selected Cart Items */}
      <div className="flex-1 overflow-y-auto slim-scroll p-3 space-y-2 bg-[#FFFDF9]">
        {orderFeedback && (
          <div
            className={`rounded-lg px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 border ${
              orderFeedback.type === 'ok'
                ? 'bg-[#ECF6F0] border-[#B2D5BE] text-[#14472A]'
                : 'bg-[#FCEEEE] border-[#E3B0B0] text-[#8A1C1C]'
            }`}
          >
            <span>{orderFeedback.text}</span>
            <button type="button" onClick={() => setOrderFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {cartEntries.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#706053]">
            <ShoppingBag className="w-7 h-7 mx-auto mb-2 text-[#B8A895]" />
            <p className="font-semibold text-[#382A20]">Tap dishes to add them</p>
            <p className="font-tamil mt-1">படத்தை தட்டி உணவை தேர்ந்தெடுக்கவும்</p>
          </div>
        ) : (
          cartEntries.map(({ dish, qty }) => (
            <div key={dish.id} className="flex items-center justify-between gap-2 py-2 border-b border-[#EFE7DA]">
              <div className="min-w-0">
                <p className="font-tamil text-xs font-bold text-[#1A1410] truncate">{dish.nameTa}</p>
                <p className="text-[11px] text-[#665649] truncate">{dish.nameEn} · ₹{dish.price}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateQty(dish.id, -1)}
                  className="w-7 h-7 rounded-md border border-[#D4C7B4] flex items-center justify-center cursor-pointer"
                >
                  {qty === 1 ? <Trash2 className="w-3 h-3 text-[#8F2828]" /> : <Minus className="w-3 h-3" />}
                </button>
                <span className="w-5 text-center font-mono text-xs font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => updateQty(dish.id, 1)}
                  className={`w-7 h-7 rounded-md text-white flex items-center justify-center cursor-pointer ${tTheme.headerBg}`}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))
        )}

        {cartEntries.length > 0 && (
          <input
            type="text"
            maxLength={200}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note: less spicy, extra sambar…"
            className="w-full min-h-[36px] rounded-lg border border-[#D4C7B4] bg-[#FAF7F2] px-2.5 text-xs focus:outline-none focus:border-[#1B5E38]"
          />
        )}
      </div>

      {/* Checkout Totals */}
      <div className="p-3 bg-[#F6F0E6] border-t border-[#DED4C4] space-y-2">
        <div className="flex justify-between text-xs text-[#594A3E]">
          <span>Cart ({cartCount} items) + 5% GST</span>
          <span className="font-mono font-bold text-[#1A1410] tabular-nums">
            ₹{(cartSubtotal * 1.05).toFixed(2)}
          </span>
        </div>
        <button
          type="button"
          disabled={cartCount === 0 || submitting}
          onClick={handleConfirmOrder}
          className="w-full min-h-[44px] rounded-xl bg-[#1B5E38] hover:bg-[#14472A] text-white font-bold text-sm transition-colors disabled:opacity-45 cursor-pointer"
        >
          {submitting ? 'Sending…' : 'Send Order to Kitchen'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="lg:h-[calc(100vh-88px)] grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
      {/* LEFT 8-COL: Compact Menu Toolbar + Scrollable Dish Grid */}
      <div className="lg:col-span-8 flex flex-col min-h-0 gap-3 pb-20 lg:pb-0">
        {/* Compact Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FFFDF9] border border-[#DED4C4] rounded-xl p-2.5 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto slim-scroll">
            {CATEGORIES.map((c) => {
              const col = CATEGORY_COLORS[c.id];
              const isAct = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isAct ? col.activeBg : 'bg-[#F4EFE6] text-[#3B2E25] hover:bg-[#E8E0D2]'
                  }`}
                >
                  {!isAct && <span className={`w-2 h-2 rounded-full ${col.softDot}`} />}
                  {lang === 'ta' ? c.labelTa : c.labelEn}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setOrderActionMsg(null);
                setOrdersModalOpen(true);
              }}
              className={`min-h-[34px] px-2.5 rounded-lg text-white text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${tTheme.headerBg}`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              My Orders ({tableOrders.length})
            </button>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#756455] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find dish…"
                className="w-28 sm:w-36 min-h-[34px] rounded-lg border border-[#D4C7B4] bg-[#FAF7F2] pl-8 pr-2 text-xs focus:outline-none focus:border-[#1B5E38]"
              />
            </div>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'both' ? 'ta' : l === 'ta' ? 'en' : 'both'))}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#2B1912] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              {lang === 'both' ? 'தமிழ்+EN' : lang === 'ta' ? 'தமிழ்' : 'EN'}
            </button>
          </div>
        </div>

        {/* Dense Picture-First 28-Dish Grid (fits 6–9 cards per viewport!) */}
        <div className="flex-1 overflow-y-auto slim-scroll pr-1">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredDishes.map((dish) => {
              const qty = cart[dish.id] || 0;
              const catCol = CATEGORY_COLORS[dish.category];
              return (
                <div
                  key={dish.id}
                  className={`group rounded-xl bg-[#FFFDF9] border overflow-hidden flex flex-col transition-shadow hover:shadow-md ${
                    qty > 0 ? 'border-[#1B5E38] ring-1 ring-[#1B5E38]/30' : catCol.border
                  }`}
                >
                  <div className="relative">
                    <DishVisual dish={dish} />
                    <button
                      type="button"
                      onClick={() => speakDish(dish.voiceTextTa, dish.voiceTextEn, lang)}
                      aria-label={`Hear ${dish.nameEn}`}
                      className="absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full bg-[#1A1410]/85 text-white flex items-center justify-center hover:bg-[#1B5E38] cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-2.5 flex flex-col flex-1">
                    {(lang === 'both' || lang === 'ta') && (
                      <h3 className="font-tamil text-[13px] font-bold text-[#1A1410] leading-tight truncate">
                        {dish.nameTa}
                      </h3>
                    )}
                    {(lang === 'both' || lang === 'en') && (
                      <p className={`${lang === 'both' ? 'text-[11px] text-[#5E4E42]' : 'text-[13px] font-bold text-[#1A1410]'} truncate`}>
                        {dish.nameEn}
                      </p>
                    )}

                    <div className="mt-auto pt-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#1A1410] tabular-nums">
                        ₹{dish.price}
                      </span>

                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateQty(dish.id, 1)}
                          className={`min-h-[32px] px-3 rounded-lg text-white text-xs font-bold cursor-pointer ${catCol.activeBg.split(' ')[0]} hover:opacity-90`}
                        >
                          + Add
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#EDF5F0] border border-[#1B5E38]/30 p-0.5">
                          <button
                            type="button"
                            onClick={() => updateQty(dish.id, -1)}
                            className="w-7 h-7 rounded bg-white text-[#1A1410] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center font-mono text-xs font-bold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(dish.id, 1)}
                            className="w-7 h-7 rounded bg-[#1B5E38] text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT 4-COL: Persistent Desktop Order Basket & Live Status */}
      <div className="hidden lg:flex lg:col-span-4 rounded-2xl overflow-hidden border border-[#DED4C4] shadow-sm flex-col min-h-0">
        {BasketPanelContent()}
      </div>

      {/* Mobile Floating Bar + Drawer */}
      <div className="lg:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[92vw]">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className={`w-full min-h-[50px] rounded-xl text-white px-4 flex items-center justify-between shadow-lg ${tTheme.headerBg}`}
        >
          <span className="inline-flex items-center gap-2 text-sm font-bold">
            <ShoppingBag className="w-4 h-4" />
            {cartCount > 0 ? `${cartCount} items` : 'Live Order & Bill'}
          </span>
          <span className="font-mono text-sm font-bold tabular-nums">
            ₹{cartCount > 0 ? (cartSubtotal * 1.05).toFixed(0) : session.runningTotal.toFixed(0)}
          </span>
        </button>
      </div>

      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/55">
          <div className="w-full h-[82vh] rounded-t-2xl overflow-hidden bg-[#FFFDF9] flex flex-col">
            <div className="flex justify-end p-2 bg-[#1E1712]">
              <button type="button" onClick={() => setMobileCartOpen(false)} className="text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{BasketPanelContent()}</div>
          </div>
        </div>
      )}

      {/* Full Always-Accessible "My Orders" Modal — View Anytime, Edit or Cancel ONLY Before Cooking Starts */}
      {ordersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
          <div className="w-full max-w-xl max-h-[88vh] rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] shadow-2xl overflow-hidden flex flex-col">
            <div className={`${tTheme.headerBg} text-white px-5 py-3.5 flex items-center justify-between shrink-0`}>
              <div>
                <h3 className="font-display text-xl font-bold leading-tight">
                  {session.tableLabel} · My Orders ({tableOrders.length})
                </h3>
                <p className="text-[11px] text-white/85">
                  Orders can be edited or cancelled until the cook starts preparing them.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOrdersModalOpen(false);
                  setEditingOrderId(null);
                  setConfirmCancelId(null);
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                aria-label="Close orders"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto slim-scroll p-4 space-y-3">
              {orderActionMsg && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-semibold border ${
                    orderActionMsg.type === 'ok'
                      ? 'bg-[#ECF6F0] border-[#B2D5BE] text-[#14472A]'
                      : 'bg-[#FCEEEE] border-[#E3B0B0] text-[#8A1C1C]'
                  }`}
                >
                  {orderActionMsg.text}
                </div>
              )}

              {tableOrders.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#6B5A4C]">
                  <ClipboardList className="w-8 h-8 mx-auto mb-2 text-[#B8A895]" />
                  <p className="font-semibold text-[#1A1410]">No orders placed yet</p>
                  <p className="text-xs mt-1">Add dishes from the menu and tap Send Order to Kitchen.</p>
                </div>
              ) : (
                tableOrders.map((ord) => {
                  const canModify = ord.status === 'queued';
                  const meta = statusMeta(ord.status);
                  const isEditing = editingOrderId === ord.orderId && canModify;
                  const isConfirmingCancel = confirmCancelId === ord.orderId && canModify;
                  const busy = orderActionBusy === ord.orderId;

                  return (
                    <div
                      key={ord.orderId}
                      className={`rounded-xl border overflow-hidden ${
                        canModify ? 'border-[#167A40]/40 bg-white' : 'border-[#D8CBB8] bg-[#FAF7F2]'
                      }`}
                    >
                      <div className="px-3.5 py-2.5 bg-[#F6F0E6] border-b border-[#E6DCD0] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#1A1410]">{ord.orderId}</span>
                          <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded ${meta.cls}`}>
                            {!canModify && <Lock className="w-2.5 h-2.5" />}
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono text-sm font-bold text-[#1B5E38] tabular-nums">
                          ₹{ord.subtotal.toFixed(2)}
                        </span>
                      </div>

                      <div className="p-3.5 space-y-2.5">
                        {isEditing ? (
                          <>
                            <div className="space-y-2">
                              {ord.items.map((it) => {
                                const q = editItems[it.dishId] ?? it.qty;
                                return (
                                  <div
                                    key={it.dishId}
                                    className="flex items-center justify-between gap-2 py-1.5 border-b border-[#EFE7DA] text-xs"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-[#1A1410] truncate">{it.nameEn}</p>
                                      <p className="font-tamil text-[11px] text-[#6B5A4C] truncate">{it.nameTa} · ₹{it.price}</p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditItems((prev) => ({
                                            ...prev,
                                            [it.dishId]: Math.max(0, (prev[it.dishId] ?? it.qty) - 1),
                                          }))
                                        }
                                        className="w-7 h-7 rounded-md border border-[#CFC3B0] bg-white flex items-center justify-center cursor-pointer"
                                        aria-label={`Decrease ${it.nameEn}`}
                                      >
                                        {q <= 1 ? <Trash2 className="w-3 h-3 text-[#8F2828]" /> : <Minus className="w-3 h-3" />}
                                      </button>
                                      <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">{q}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditItems((prev) => ({
                                            ...prev,
                                            [it.dishId]: Math.min(30, (prev[it.dishId] ?? it.qty) + 1),
                                          }))
                                        }
                                        className="w-7 h-7 rounded-md bg-[#1B5E38] text-white flex items-center justify-center cursor-pointer"
                                        aria-label={`Increase ${it.nameEn}`}
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            <input
                              type="text"
                              maxLength={200}
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              placeholder="Update cooking note…"
                              className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-[#FAF7F2] px-2.5 text-xs"
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => saveEditedOrder(ord)}
                                className="flex-1 min-h-[36px] rounded-lg bg-[#167A40] hover:bg-[#126434] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                              >
                                {busy ? 'Saving…' : 'Save Changes'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setEditingOrderId(null)}
                                className="px-4 min-h-[36px] rounded-lg border border-[#CFC3B0] text-xs font-bold text-[#1A1410] cursor-pointer"
                              >
                                Back
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="space-y-1">
                              {ord.items.map((it) => (
                                <div key={it.dishId} className="flex justify-between text-xs">
                                  <span className="text-[#1A1410]">
                                    <strong>{it.qty}×</strong> {it.nameEn}{' '}
                                    <span className="font-tamil text-[11px] text-[#6B5A4C]">({it.nameTa})</span>
                                  </span>
                                  <span className="font-mono tabular-nums">₹{(it.qty * it.price).toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                            {ord.notes && (
                              <p className="text-[11px] italic text-[#6B5A4C] bg-[#FAF6F0] rounded px-2 py-1">
                                Note: {ord.notes}
                              </p>
                            )}

                            {canModify ? (
                              isConfirmingCancel ? (
                                <div className="rounded-lg bg-[#FCEEEE] border border-[#E3B0B0] p-2.5 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#8A1C1C]">
                                    Cancel {ord.orderId} completely?
                                  </span>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => confirmCancelOrder(ord.orderId)}
                                      className="px-3 py-1 rounded-md bg-[#8F2828] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                                    >
                                      {busy ? 'Cancelling…' : 'Yes, Cancel'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmCancelId(null)}
                                      className="px-3 py-1 rounded-md bg-white border border-[#CFC3B0] text-xs font-bold cursor-pointer"
                                    >
                                      Keep
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditingOrder(ord)}
                                    className="flex-1 min-h-[34px] rounded-lg bg-[#1C3D6B] hover:bg-[#163157] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Alter Order
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(ord.orderId)}
                                    className="flex-1 min-h-[34px] rounded-lg bg-[#8F2828] hover:bg-[#731F1F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Delete Order
                                  </button>
                                </div>
                              )
                            ) : (
                              <p className="text-[11px] font-medium text-[#7A4B08] bg-[#FEF6E8] border border-[#E6C585] rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                Cook has started preparing this order — it can no longer be altered or cancelled.
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-4 py-3 bg-[#F6F0E6] border-t border-[#DED4C4] flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs">
                <span className="text-[#594A3E]">Running Total (incl. 5% GST): </span>
                <strong className="font-mono text-sm text-[#1B5E38] tabular-nums">
                  ₹{session.runningTotal.toFixed(2)}
                </strong>
              </div>
              {session.runningTotal > 0 && (
                <a
                  href={waGuestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-lg bg-[#167A40] hover:bg-[#126434] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Bill
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
