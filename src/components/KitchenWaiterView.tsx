import React from 'react';
import { Bell, CheckCircle2, ChefHat, Clock, Utensils } from 'lucide-react';
import type { TableOrder } from '../types/hotel';
import { getTableTheme, STATUS_COLUMN_THEMES } from '../utils/zoneColors';

interface KitchenWaiterViewProps {
  mode: 'kitchen' | 'waiter';
  orders: TableOrder[];
  onUpdateStatus: (orderId: string, nextStatus: TableOrder['status']) => Promise<void>;
}

function formatElapsed(ts: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export const KitchenWaiterView: React.FC<KitchenWaiterViewProps> = ({
  mode,
  orders,
  onUpdateStatus,
}) => {
  const isKitchen = mode === 'kitchen';
  const columns: TableOrder['status'][] = isKitchen
    ? ['queued', 'cooking', 'ready']
    : ['ready', 'picked_up', 'served'];

  return (
    <div className="lg:h-[calc(100vh-88px)] grid grid-cols-1 md:grid-cols-3 gap-4 overflow-hidden">
      {columns.map((status) => {
        const colTheme = STATUS_COLUMN_THEMES[status];
        const colOrders = orders.filter((o) => o.status === status);

        return (
          <div
            key={status}
            className={`rounded-2xl border overflow-hidden flex flex-col min-h-[280px] lg:min-h-0 bg-[#FFFDF9] ${colTheme.cardBorder}`}
          >
            {/* Rich Distinct Color Column Header */}
            <div className={`${colTheme.headerBg} text-white px-4 py-3 flex items-center justify-between shrink-0`}>
              <div>
                <h3 className="font-display text-lg font-bold leading-tight">{colTheme.label}</h3>
                <p className="font-tamil text-[11px] text-white/85">{colTheme.tamil}</p>
              </div>
              <span className="font-mono text-2xl font-bold tabular-nums bg-white/18 rounded-lg px-2.5 py-0.5">
                {colOrders.length}
              </span>
            </div>

            {/* Scrollable Tickets inside Column */}
            <div className={`flex-1 overflow-y-auto slim-scroll p-3 space-y-3 ${colTheme.softBg}`}>
              {colOrders.length === 0 ? (
                <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center text-xs text-[#6B5A4C] px-4">
                  <p className="font-semibold">No tickets here</p>
                  <p className="mt-0.5 opacity-80">New updates arrive automatically.</p>
                </div>
              ) : (
                colOrders.map((order) => {
                  const tblTheme = getTableTheme(order.tableId);
                  return (
                    <div
                      key={order.orderId}
                      className="rounded-xl bg-white border border-[#E0D6C6] overflow-hidden shadow-sm"
                    >
                      {/* Color-coded Table Banner */}
                      <div className={`${tblTheme.headerBg} text-white px-3 py-2 flex items-center justify-between`}>
                        <div>
                          <span className="font-display text-base font-bold">{order.tableLabel}</span>
                          <span className="text-[11px] text-white/85 ml-2">{order.guestName}</span>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums bg-black/20 px-1.5 py-0.5 rounded">
                          <Clock className="w-3 h-3" />
                          {formatElapsed(order.createdAt)}
                        </span>
                      </div>

                      <div className="p-3 space-y-2.5">
                        <ul className="space-y-1.5">
                          {order.items.map((item) => (
                            <li key={item.dishId} className="flex items-start justify-between gap-2 text-xs">
                              <div>
                                <p className="font-bold text-[#1A1410]">{item.nameEn}</p>
                                <p className="font-tamil text-[11px] text-[#665649]">{item.nameTa}</p>
                              </div>
                              <span className="font-mono text-sm font-bold text-[#1A1410] tabular-nums bg-[#F4EFE6] px-1.5 rounded">
                                ×{item.qty}
                              </span>
                            </li>
                          ))}
                        </ul>

                        {order.notes && (
                          <p className="rounded-md bg-[#FEF5E2] border border-[#E6CE9B] px-2.5 py-1.5 text-[11px] text-[#5C4312]">
                            Note: {order.notes}
                          </p>
                        )}

                        {isKitchen && order.status === 'queued' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.orderId, 'cooking')}
                            className="w-full min-h-[38px] rounded-lg bg-[#B36B08] hover:bg-[#915605] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <ChefHat className="w-3.5 h-3.5" />
                            Start Cooking
                          </button>
                        )}
                        {isKitchen && order.status === 'cooking' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.orderId, 'ready')}
                            className="w-full min-h-[38px] rounded-lg bg-[#1B5E38] hover:bg-[#14472A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            Mark Ready
                          </button>
                        )}
                        {isKitchen && order.status === 'ready' && (
                          <div className="min-h-[34px] rounded-lg bg-[#ECF6F0] text-[#14472A] text-xs font-semibold flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Waiter Notified
                          </div>
                        )}

                        {!isKitchen && order.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.orderId, 'picked_up')}
                            className="w-full min-h-[38px] rounded-lg bg-[#1C3D6B] hover:bg-[#152E52] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Utensils className="w-3.5 h-3.5" />
                            Pick Up Tray
                          </button>
                        )}
                        {!isKitchen && order.status === 'picked_up' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(order.orderId, 'served')}
                            className="w-full min-h-[38px] rounded-lg bg-[#1B5E38] hover:bg-[#14472A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Served at {order.tableLabel}
                          </button>
                        )}
                        {!isKitchen && order.status === 'served' && (
                          <div className="min-h-[34px] rounded-lg bg-[#F4EFE6] text-[#4A3B32] text-[11px] font-semibold flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1B5E38]" />
                            Delivered · Billing Open
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
