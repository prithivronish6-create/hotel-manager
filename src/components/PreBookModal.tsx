import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, Users, X } from 'lucide-react';
import type { SignedTableInfo, TableReservation } from '../types/hotel';
import { getZoneTheme } from '../utils/zoneColors';

interface PreBookModalProps {
  tables: SignedTableInfo[];
  initialTableId?: string;
  onClose: () => void;
}

const DEFAULT_SLOTS = [
  '07:30 AM', '08:30 AM', '09:30 AM', '10:30 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM',
  '05:30 PM', '06:30 PM', '07:30 PM', '08:30 PM', '09:30 PM',
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PreBookModal: React.FC<PreBookModalProps> = ({
  tables,
  initialTableId = 'T01',
  onClose,
}) => {
  const today = getTodayIso();
  const [tableId, setTableId] = useState(initialTableId);
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<string[]>(DEFAULT_SLOTS);
  const [booked, setBooked] = useState<{ tableId: string; timeSlot: string }[]>([]);
  const [timeSlot, setTimeSlot] = useState('07:30 PM');
  const [partySize, setPartySize] = useState(4);
  const [guestName, setGuestName] = useState('');
  const [guestMobile, setGuestMobile] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<TableReservation | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/reservations/availability?date=${encodeURIComponent(date)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { booked?: { tableId: string; timeSlot: string }[]; slots?: string[] } | null) => {
        if (!active || !data) return;
        if (Array.isArray(data.booked)) setBooked(data.booked);
        if (Array.isArray(data.slots) && data.slots.length > 0) setSlots(data.slots);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [date]);

  const isSlotTaken = (tid: string, slot: string) =>
    booked.some((b) => b.tableId === tid && b.timeSlot === slot);

  const selectedTable = tables.find((t) => t.id === tableId) || tables[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isSlotTaken(tableId, timeSlot)) {
      setError('That table and time slot is already reserved. Please choose another.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId,
          date,
          timeSlot,
          partySize,
          guestName,
          guestMobile,
          notes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; reservation?: TableReservation };
      if (!res.ok || !data.reservation) {
        setError(data.error || 'Could not complete reservation.');
        return;
      }
      setConfirmed(data.reservation);
      setBooked((prev) => [...prev, { tableId, timeSlot }]);
    } catch {
      setError('Connection error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] shadow-2xl overflow-hidden flex flex-col">
        <div className="bg-[#1D140F] text-[#FAF3E3] px-5 py-4 flex items-center justify-between border-b border-[#C28A1C]/40 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-bold leading-tight">Pre-Book Your Table</h2>
            <p className="text-xs text-[#DFD1B8] mt-0.5">Reserve your favourite seat before you arrive at Crown Hotel.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll p-5">
          {confirmed ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#EDF5F0] text-[#1B5E38] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.16em] font-semibold text-[#1B5E38]">Table Reserved</p>
                <h3 className="font-display text-3xl font-bold text-[#1D1510] mt-1">{confirmed.reservationId}</h3>
                <p className="text-sm text-[#5E4F41] mt-1">
                  <strong>{confirmed.tableLabel}</strong> for {confirmed.partySize} guest{confirmed.partySize > 1 ? 's' : ''} on{' '}
                  <strong>{confirmed.date}</strong> at <strong>{confirmed.timeSlot}</strong>
                </p>
              </div>
              <p className="text-xs text-[#756455] max-w-sm mx-auto">
                Please mention booking code <span className="font-mono font-bold text-[#1D1510]">{confirmed.reservationId}</span> when you arrive. Reception will confirm shortly.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-6 rounded-xl bg-[#1B5E38] hover:bg-[#14472A] text-white text-sm font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Step 1: Choose Table */}
              <div>
                <label className="block text-xs font-bold text-[#3B3026] mb-2">1. Select Your Preferred Table</label>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {tables.map((t) => {
                    const zTheme = getZoneTheme(t.zone);
                    const taken = isSlotTaken(t.id, timeSlot);
                    const active = tableId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTableId(t.id);
                          setPartySize(Math.min(8, t.seats));
                        }}
                        className={`rounded-xl px-2.5 py-2 text-left border transition-all cursor-pointer ${
                          active
                            ? `${zTheme.headerBg} text-white border-transparent shadow-sm ring-2 ring-[#1D1510]`
                            : taken
                              ? 'bg-[#F3EEE8] border-[#E0D6C8] text-[#9A8B7C] opacity-75'
                              : 'bg-white border-[#DED4C4] text-[#1D1510] hover:border-[#946B17]'
                        }`}
                      >
                        <div className="font-display text-base font-bold leading-tight">{t.label}</div>
                        <div className={`text-[10px] truncate ${active ? 'text-white/90' : 'text-[#6E5D4F]'}`}>
                          {taken ? 'Booked' : `${t.zone} · ${t.seats} seats`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Date, Time Slot & Party Size */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="res-date" className="flex items-center gap-1 text-xs font-bold text-[#3B3026] mb-1">
                    <CalendarDays className="w-3.5 h-3.5 text-[#8A4B14]" /> Date
                  </label>
                  <input
                    id="res-date"
                    type="date"
                    required
                    min={today}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#D4C9B8] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="res-slot" className="flex items-center gap-1 text-xs font-bold text-[#3B3026] mb-1">
                    <Clock className="w-3.5 h-3.5 text-[#8A4B14]" /> Time Slot
                  </label>
                  <select
                    id="res-slot"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#D4C9B8] bg-white px-3 text-sm"
                  >
                    {slots.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}{isSlotTaken(tableId, slot) ? ' (Booked)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="res-guests" className="flex items-center gap-1 text-xs font-bold text-[#3B3026] mb-1">
                    <Users className="w-3.5 h-3.5 text-[#8A4B14]" /> Guests
                  </label>
                  <select
                    id="res-guests"
                    value={partySize}
                    onChange={(e) => setPartySize(Number(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl border border-[#D4C9B8] bg-white px-3 text-sm"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>{n} Guest{n > 1 ? 's' : ''}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Step 3: Guest Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="res-name" className="block text-xs font-bold text-[#3B3026] mb-1">Your Name</label>
                  <input
                    id="res-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    placeholder="e.g. Karthik"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#D4C9B8] bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="res-mobile" className="block text-xs font-bold text-[#3B3026] mb-1">WhatsApp Mobile Number</label>
                  <input
                    id="res-mobile"
                    type="tel"
                    required
                    maxLength={15}
                    placeholder="10-digit mobile number"
                    value={guestMobile}
                    onChange={(e) => setGuestMobile(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#D4C9B8] bg-white px-3 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="res-notes" className="block text-xs font-bold text-[#3B3026] mb-1">Special Request (Optional)</label>
                <input
                  id="res-notes"
                  type="text"
                  maxLength={200}
                  placeholder="e.g. High chair needed, birthday seating, window side"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#D4C9B8] bg-white px-3 text-sm"
                />
              </div>

              {error && (
                <p className="rounded-lg bg-[#FDF2F2] border border-[#E5B8B8] px-3 py-2 text-xs text-[#8B1E1E]">
                  {error}
                </p>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#EAE0D2]">
                <p className="text-xs text-[#635243]">
                  Selected: <strong>{selectedTable?.label || tableId}</strong> · {date} · {timeSlot}
                </p>
                <button
                  type="submit"
                  disabled={submitting || isSlotTaken(tableId, timeSlot)}
                  className="min-h-[44px] px-6 rounded-xl bg-[#1B5E38] hover:bg-[#14472A] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Booking…' : 'Confirm Pre-Booking'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
