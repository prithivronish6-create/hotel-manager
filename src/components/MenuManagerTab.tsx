import React, { useState } from 'react';
import { Check, Pencil, Plus, Search, Star, Trash2, X } from 'lucide-react';
import type { DishCategory, DishItem } from '../types/hotel';
import { CATEGORY_COLORS } from '../utils/zoneColors';
import { DishVisual } from './DishVisual';

export interface DishPayload {
  nameEn: string;
  nameTa: string;
  category: DishCategory;
  price: number;
  prepMinutes: number;
  spice: 'mild' | 'medium' | 'spicy';
  descriptionEn: string;
  descriptionTa: string;
  image?: string;
  popular?: boolean;
  available: boolean;
}

interface MenuManagerTabProps {
  catalog: DishItem[];
  onAddDish: (payload: DishPayload) => Promise<string | null>;
  onUpdateDish: (dishId: string, payload: Partial<DishPayload>) => Promise<string | null>;
  onDeleteDish: (dishId: string) => Promise<string | null>;
}

const EMPTY_FORM: {
  nameEn: string;
  nameTa: string;
  category: DishCategory;
  price: string;
  prepMinutes: string;
  spice: 'mild' | 'medium' | 'spicy';
  descriptionEn: string;
  descriptionTa: string;
  image: string;
  popular: boolean;
  available: boolean;
} = {
  nameEn: '',
  nameTa: '',
  category: 'tiffin',
  price: '',
  prepMinutes: '8',
  spice: 'mild',
  descriptionEn: '',
  descriptionTa: '',
  image: '',
  popular: false,
  available: true,
};

export const MenuManagerTab: React.FC<MenuManagerTabProps> = ({
  catalog,
  onAddDish,
  onUpdateDish,
  onDeleteDish,
}) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | DishCategory>('all');
  const [quickPrices, setQuickPrices] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startEdit = (dish: DishItem) => {
    setEditingDishId(dish.id);
    setFeedback(null);
    setForm({
      nameEn: dish.nameEn,
      nameTa: dish.nameTa,
      category: dish.category,
      price: String(dish.price),
      prepMinutes: String(dish.prepMinutes || 8),
      spice: dish.spice,
      descriptionEn: dish.descriptionEn,
      descriptionTa: dish.descriptionTa,
      image: dish.image || '',
      popular: Boolean(dish.popular),
      available: dish.available,
    });
  };

  const resetForm = () => {
    setEditingDishId(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const numPrice = Number(form.price);
    const numPrep = Number(form.prepMinutes) || 8;
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setFeedback({ kind: 'err', text: 'Please enter a valid price greater than ₹0.' });
      return;
    }
    setSaving(true);
    const payload: DishPayload = {
      nameEn: form.nameEn.trim(),
      nameTa: form.nameTa.trim() || form.nameEn.trim(),
      category: form.category,
      price: numPrice,
      prepMinutes: numPrep,
      spice: form.spice,
      descriptionEn: form.descriptionEn.trim(),
      descriptionTa: form.descriptionTa.trim(),
      image: form.image.trim(),
      popular: form.popular,
      available: form.available,
    };
    const err = editingDishId
      ? await onUpdateDish(editingDishId, payload)
      : await onAddDish(payload);
    setSaving(false);
    if (err) {
      setFeedback({ kind: 'err', text: err });
    } else {
      setFeedback({
        kind: 'ok',
        text: editingDishId
          ? `Updated "${payload.nameEn}" (₹${Math.round(payload.price)}) across all live menus.`
          : `Added "${payload.nameEn}" (₹${Math.round(payload.price)}) to the live menu.`,
      });
      resetForm();
    }
  };

  const handleQuickPriceSave = async (dish: DishItem) => {
    const raw = quickPrices[dish.id];
    const nextPrice = Number(raw);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) return;
    const err = await onUpdateDish(dish.id, { price: nextPrice });
    if (err) {
      setFeedback({ kind: 'err', text: err });
    } else {
      setQuickPrices((prev) => {
        const copy = { ...prev };
        delete copy[dish.id];
        return copy;
      });
      setFeedback({ kind: 'ok', text: `Price updated: ${dish.nameEn} is now ₹${Math.round(nextPrice)}.` });
    }
  };

  const handleToggleAvailable = async (dish: DishItem) => {
    const err = await onUpdateDish(dish.id, { available: !dish.available });
    if (err) setFeedback({ kind: 'err', text: err });
  };

  const handleConfirmDelete = async (dishId: string) => {
    const err = await onDeleteDish(dishId);
    setConfirmDeleteId(null);
    if (err) setFeedback({ kind: 'err', text: err });
    else {
      if (editingDishId === dishId) resetForm();
      setFeedback({ kind: 'ok', text: 'Dish removed from menu catalog.' });
    }
  };

  const filtered = catalog.filter((d) => {
    if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      d.nameEn.toLowerCase().includes(q) ||
      d.nameTa.toLowerCase().includes(q) ||
      d.code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
      {/* Left 4-Col: Add / Edit Dish Form */}
      <div className="lg:col-span-4 rounded-2xl bg-[#FFFDF9] border border-[#1B5E38]/30 overflow-hidden flex flex-col max-h-full">
        <div className={`${editingDishId ? 'bg-[#1C3D6B]' : 'bg-[#1B5E38]'} text-white px-4 py-3 flex items-center justify-between shrink-0`}>
          <div>
            <h3 className="font-display text-xl font-bold leading-tight">
              {editingDishId ? 'Edit Dish Details' : 'Add New Dish'}
            </h3>
            <p className="text-[11px] text-white/85">{catalog.length} dishes in live menu</p>
          </div>
          {editingDishId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" /> Cancel
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-2.5 overflow-y-auto slim-scroll flex-1">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">English Name *</label>
              <input
                required
                maxLength={60}
                placeholder="e.g. Ghee Roast"
                value={form.nameEn}
                onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))}
                className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Tamil Name</label>
              <input
                maxLength={60}
                placeholder="தமிழ் பெயர்"
                value={form.nameTa}
                onChange={(e) => setForm((f) => ({ ...f, nameTa: e.target.value }))}
                className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as DishCategory }))}
                className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2 text-xs"
              >
                <option value="tiffin">Tiffin</option>
                <option value="dosa">Dosa</option>
                <option value="rice">Rice</option>
                <option value="snacks">Snacks</option>
                <option value="beverages">Coffee/Tea</option>
                <option value="sweets">Sweets</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Price (₹) *</label>
              <input
                type="number"
                required
                min={1}
                max={10000}
                placeholder="90"
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Prep (min)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={form.prepMinutes}
                onChange={(e) => setForm((f) => ({ ...f, prepMinutes: e.target.value }))}
                className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Spice Level</label>
              <select
                value={form.spice}
                onChange={(e) => setForm((f) => ({ ...f, spice: e.target.value as 'mild' | 'medium' | 'spicy' }))}
                className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2 text-xs"
              >
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
              </select>
            </div>
            <div className="flex items-end gap-3 pb-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B3026] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.popular}
                  onChange={(e) => setForm((f) => ({ ...f, popular: e.target.checked }))}
                />
                Popular
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B3026] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={(e) => setForm((f) => ({ ...f, available: e.target.checked }))}
                />
                In Stock
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Description (English)</label>
            <input
              maxLength={180}
              placeholder="Short description shown on menu card"
              value={form.descriptionEn}
              onChange={(e) => setForm((f) => ({ ...f, descriptionEn: e.target.value }))}
              className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Description (Tamil)</label>
            <input
              maxLength={180}
              placeholder="பாரம்பரிய தமிழ் விளக்கம்"
              value={form.descriptionTa}
              onChange={(e) => setForm((f) => ({ ...f, descriptionTa: e.target.value }))}
              className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6B5A4C] mb-1">Photo URL (Optional)</label>
            <input
              placeholder="https://... or /src/assets/images/..."
              value={form.image}
              onChange={(e) => setForm((f) => ({ ...f, image: e.target.value }))}
              className="w-full min-h-[36px] rounded-lg border border-[#CFC3B0] bg-white px-2.5 text-xs font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className={`w-full min-h-[42px] rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${
              editingDishId ? 'bg-[#1C3D6B] hover:bg-[#152E52]' : 'bg-[#1B5E38] hover:bg-[#14472A]'
            }`}
          >
            {editingDishId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {saving ? 'Saving…' : editingDishId ? 'Save Dish Changes' : 'Add Dish to Menu'}
          </button>

          {feedback && (
            <p className={`rounded-lg px-3 py-2 text-xs font-semibold ${
              feedback.kind === 'ok'
                ? 'bg-[#EDF5F0] border border-[#1B5E38]/30 text-[#154A2C]'
                : 'bg-[#FDF2F2] border border-[#E5B8B8] text-[#8B1E1E]'
            }`}>
              {feedback.text}
            </p>
          )}
        </form>
      </div>

      {/* Right 8-Col: Live Catalog Table with Quick Price Edit & Full Edit/Delete */}
      <div className="lg:col-span-8 rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] flex flex-col min-h-0 overflow-hidden">
        <div className="p-3 border-b border-[#EFE7DA] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#8A7968] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              placeholder="Search dish name, Tamil name, or code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[34px] rounded-lg border border-[#CFC3B0] bg-white pl-8 pr-3 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {(['all', 'tiffin', 'dosa', 'rice', 'snacks', 'beverages', 'sweets'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold capitalize cursor-pointer ${
                  categoryFilter === cat ? CATEGORY_COLORS[cat].activeBg : 'bg-[#F3ECE2] text-[#4A3B32] hover:bg-[#E7DDD0]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto slim-scroll divide-y divide-[#EFE7DA]">
          {filtered.map((dish) => {
            const draftVal = quickPrices[dish.id];
            const isDirty = draftVal !== undefined && Number(draftVal) !== dish.price;
            return (
              <div
                key={dish.id}
                className={`px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                  editingDishId === dish.id ? 'bg-[#EDF2F9]' : 'hover:bg-[#FAF6F0]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0 border border-[#E0D6C6]">
                    <DishVisual dish={dish} className="w-full h-full !aspect-auto" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-[#7A6857]">{dish.code}</span>
                      <p className="text-xs font-bold text-[#1A1410] truncate">{dish.nameEn}</p>
                      {dish.popular && <Star className="w-3 h-3 fill-[#C28A1C] text-[#C28A1C] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#6B5A4C] truncate">{dish.nameTa} · <span className="capitalize">{dish.category}</span> · {dish.prepMinutes}m</p>
                  </div>
                </div>

                {/* Quick inline Price ₹ editor */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-bold text-[#5E4F41]">₹</span>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    aria-label={`Price for ${dish.nameEn}`}
                    value={draftVal !== undefined ? draftVal : String(dish.price)}
                    onChange={(e) => setQuickPrices((p) => ({ ...p, [dish.id]: e.target.value }))}
                    className="w-16 min-h-[32px] rounded-lg border border-[#CFC3B0] bg-white px-2 text-xs font-mono font-bold text-[#1B5E38]"
                  />
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => handleQuickPriceSave(dish)}
                      className="min-h-[32px] px-2 rounded-lg bg-[#1B5E38] text-white text-[11px] font-bold cursor-pointer"
                      title="Save price"
                    >
                      Save
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleAvailable(dish)}
                    className={`min-h-[32px] px-2 rounded-lg text-[10px] font-bold cursor-pointer ${
                      dish.available
                        ? 'bg-[#EDF5F0] text-[#154A2C] border border-[#1B5E38]/25'
                        : 'bg-[#FDF2F2] text-[#8B1E1E] border border-[#E5B8B8]'
                    }`}
                  >
                    {dish.available ? 'In Stock' : 'Sold Out'}
                  </button>

                  <button
                    type="button"
                    onClick={() => startEdit(dish)}
                    className="w-8 h-8 rounded-lg border border-[#CFC3B0] bg-white hover:bg-[#EDF2F9] text-[#1C3D6B] flex items-center justify-center cursor-pointer"
                    title="Edit all details"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {confirmDeleteId === dish.id ? (
                    <button
                      type="button"
                      onClick={() => handleConfirmDelete(dish.id)}
                      className="min-h-[32px] px-2 rounded-lg bg-[#A63D1C] text-white text-[10px] font-bold cursor-pointer"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(dish.id)}
                      className="w-8 h-8 rounded-lg border border-[#E5B8B8] bg-white hover:bg-[#FDF2F2] text-[#8B1E1E] flex items-center justify-center cursor-pointer"
                      title="Remove dish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="p-8 text-center text-xs text-[#7D6C5D]">No dishes match your filter.</p>
          )}
        </div>
      </div>
    </div>
  );
};
