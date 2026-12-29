import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, LogOut, QrCode, ShieldCheck } from 'lucide-react';
import type {
  ActiveTableSession,
  ArchivedBill,
  AuthState,
  DishItem,
  ReservationStatus,
  ServerMessage,
  SignedTableInfo,
  StaffRole,
  SystemMetrics,
  TableOrder,
  TableReservation,
} from './types/hotel';
import { BrandLogo } from './components/BrandLogo';
import { CinematicHotelHero } from './components/CinematicHotelHero';
import { CustomerOrderView } from './components/CustomerOrderView';
import { KitchenWaiterView } from './components/KitchenWaiterView';
import type { DishPayload } from './components/MenuManagerTab';
import { PreBookModal } from './components/PreBookModal';
import { ReceptionBillingView } from './components/ReceptionBillingView';
import { StaffAuthGate } from './components/StaffAuthGate';
import { playKitchenBell } from './utils/audio';
import { triggerFileDownload } from './utils/laptopFolder';
import { getZoneTheme, ZONE_THEMES } from './utils/zoneColors';

type AppView = 'tour' | 'order' | 'admin' | 'kitchen' | 'waiter' | 'reception';

function readInitialQrParams(): { view: AppView; tableId: string; sig: string; locked: boolean; fromQr: boolean } {
  if (typeof window === 'undefined') return { view: 'tour', tableId: 'T01', sig: '', locked: false, fromQr: false };
  const params = new URLSearchParams(window.location.search);
  const v = params.get('view');
  const tbl = (params.get('table') || '').toUpperCase();
  const sig = params.get('sig') || '';
  if (tbl) return { view: 'tour', tableId: tbl, sig, locked: Boolean(sig), fromQr: true };
  if (v === 'order' || v === 'admin' || v === 'kitchen' || v === 'waiter' || v === 'reception') {
    return { view: v, tableId: 'T01', sig: '', locked: false, fromQr: false };
  }
  return { view: 'tour', tableId: 'T01', sig: '', locked: false, fromQr: false };
}

async function safeJson<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return {} as T;
  }
}

export default function App() {
  const initialParams = useRef(readInitialQrParams());
  const [view, setView] = useState<AppView>(initialParams.current.view);

  const [catalog, setCatalog] = useState<DishItem[]>([]);
  const [tables, setTables] = useState<SignedTableInfo[]>([]);
  const [activeTableIds, setActiveTableIds] = useState<string[]>([]);
  const [orders, setOrders] = useState<TableOrder[]>([]);
  const [sessions, setSessions] = useState<ActiveTableSession[]>([]);
  const [bills, setBills] = useState<ArchivedBill[]>([]);
  const [reservations, setReservations] = useState<TableReservation[]>([]);
  const [preBookOpen, setPreBookOpen] = useState(false);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [qrTableId, setQrTableId] = useState(initialParams.current.tableId);
  const [qrSig, setQrSig] = useState(initialParams.current.sig);
  const [qrLocked, setQrLocked] = useState(initialParams.current.locked);
  const [scannedTableId, setScannedTableId] = useState<string | null>(
    initialParams.current.fromQr ? initialParams.current.tableId : null
  );
  const [autoEnterPaused, setAutoEnterPaused] = useState(false);
  const [guestSession, setGuestSession] = useState<ActiveTableSession | null>(null);
  const [guestMobileRaw, setGuestMobileRaw] = useState('');

  const [auth, setAuth] = useState<AuthState>({
    needsSetup: false,
    envControlled: false,
    authenticated: false,
    role: null,
    token: null,
  });

  const viewRef = useRef<AppView>(view);
  const guestSessionRef = useRef<ActiveTableSession | null>(guestSession);
  const authRef = useRef<AuthState>(auth);
  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => { guestSessionRef.current = guestSession; }, [guestSession]);
  useEffect(() => { authRef.current = auth; }, [auth]);

  const loadInitialData = useCallback(async () => {
    try {
      const [catRes, tblRes, authRes] = await Promise.all([
        fetch('/api/catalog'),
        fetch('/api/tables'),
        fetch('/api/auth/status'),
      ]);
      if (!catRes.ok || !tblRes.ok) throw new Error('Server unreachable');
      const catJson = (await catRes.json()) as { catalog: DishItem[] };
      const tblJson = (await tblRes.json()) as { tables: SignedTableInfo[]; activeTableIds: string[] };
      const authJson = (await authRes.json()) as { needsSetup: boolean; envControlled: boolean };
      setCatalog(catJson.catalog);
      setTables(tblJson.tables);
      setActiveTableIds(tblJson.activeTableIds);
      setAuth((prev) => ({
        ...prev,
        needsSetup: authJson.needsSetup,
        envControlled: authJson.envControlled,
      }));
      setLoadError(null);
    } catch {
      setLoadError('Unable to reach hotel server. Please refresh.');
    }
  }, []);

  useEffect(() => { void loadInitialData(); }, [loadInitialData]);

  // Always decrypt bills for authorized Reception staff so WhatsApp & review work immediately
  const refreshBills = useCallback(async (overrideToken?: string) => {
    const tkn = overrideToken || authRef.current.token;
    if (!tkn) return;
    const res = await fetch('/api/staff/bills?decrypt=1', {
      headers: { Authorization: `Bearer ${tkn}` },
    });
    if (res.ok) {
      const data = await safeJson<{ bills?: ArchivedBill[] }>(res);
      if (data.bills) setBills(data.bills);
    }
  }, []);

  const refreshReservations = useCallback(async (overrideToken?: string) => {
    const tkn = overrideToken || authRef.current.token;
    if (!tkn) return;
    const res = await fetch('/api/staff/reservations', {
      headers: { Authorization: `Bearer ${tkn}` },
    });
    if (res.ok) {
      const data = await safeJson<{ reservations?: TableReservation[] }>(res);
      if (data.reservations) setReservations(data.reservations);
    }
  }, []);

  const refreshStaffSnapshot = useCallback(async (overrideToken?: string) => {
    const tkn = overrideToken || authRef.current.token;
    if (!tkn) return;
    const res = await fetch('/api/staff/snapshot', {
      headers: { Authorization: `Bearer ${tkn}` },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        orders: TableOrder[];
        sessions: ActiveTableSession[];
        metrics: SystemMetrics;
      };
      setOrders(data.orders);
      setSessions(data.sessions);
      setActiveTableIds(data.sessions.map((s) => s.tableId));
      setMetrics(data.metrics);
    }
  }, []);

  const wsRef = useRef<WebSocket | null>(null);

  // Real-time WebSocket sync (strictly scoped: staff authenticate, guests subscribe only to their own table)
  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer = 0;
    let closedByUnmount = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${proto}://${window.location.host}/ws`);
      wsRef.current = socket;
      socket.onopen = () => {
        if (authRef.current.token) {
          socket?.send(JSON.stringify({ type: 'auth', token: authRef.current.token }));
        }
        if (guestSessionRef.current) {
          socket?.send(JSON.stringify({
            type: 'subscribe_table',
            tableId: guestSessionRef.current.tableId,
            sessionId: guestSessionRef.current.sessionId,
          }));
        }
      };
      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'init') {
            setOrders(msg.orders);
            setSessions(msg.sessions);
            setActiveTableIds(msg.sessions.map((s) => s.tableId));
            setMetrics(msg.metrics);
          } else if (msg.type === 'order:created') {
            setOrders((prev) => (prev.some((o) => o.orderId === msg.order.orderId) ? prev : [...prev, msg.order]));
            setSessions((prev) => {
              const idx = prev.findIndex((s) => s.tableId === msg.session.tableId);
              if (idx === -1) return [...prev, msg.session];
              const copy = [...prev];
              copy[idx] = msg.session;
              return copy;
            });
            setActiveTableIds((prev) => (prev.includes(msg.session.tableId) ? prev : [...prev, msg.session.tableId]));
            setMetrics(msg.metrics);
            if (guestSessionRef.current?.tableId === msg.session.tableId) setGuestSession(msg.session);
            if (viewRef.current === 'kitchen' || viewRef.current === 'waiter') playKitchenBell();
          } else if (msg.type === 'order:updated') {
            setOrders((prev) => prev.map((o) => (o.orderId === msg.order.orderId ? msg.order : o)));
            if (msg.session) {
              const updatedSess = msg.session;
              setSessions((prev) => {
                const idx = prev.findIndex((s) => s.tableId === updatedSess.tableId);
                if (idx === -1) return [...prev, updatedSess];
                const copy = [...prev];
                copy[idx] = updatedSess;
                return copy;
              });
              if (guestSessionRef.current?.tableId === updatedSess.tableId) {
                setGuestSession(updatedSess);
              }
            }
            setMetrics(msg.metrics);
            if (viewRef.current === 'waiter' && msg.order.status === 'ready') playKitchenBell();
          } else if (msg.type === 'order:deleted') {
            setOrders((prev) => prev.filter((o) => o.orderId !== msg.orderId));
            setSessions((prev) => {
              const idx = prev.findIndex((s) => s.tableId === msg.session.tableId);
              if (idx === -1) return prev;
              const copy = [...prev];
              copy[idx] = msg.session;
              return copy;
            });
            if (guestSessionRef.current?.tableId === msg.session.tableId) {
              setGuestSession(msg.session);
            }
            setMetrics(msg.metrics);
          } else if (msg.type === 'bill:archived') {
            setMetrics(msg.metrics);
            if (authRef.current.token) void refreshBills();
          } else if (msg.type === 'bill:updated') {
            setBills((prev) =>
              prev.map((b) =>
                b.billId === msg.bill.billId
                  ? { ...b, rating: msg.bill.rating, review: msg.bill.review }
                  : b
              )
            );
          } else if (msg.type === 'table:purged') {
            setOrders((prev) => prev.filter((o) => o.tableId !== msg.tableId));
            setSessions((prev) => prev.filter((s) => s.tableId !== msg.tableId));
            setActiveTableIds((prev) => prev.filter((id) => id !== msg.tableId));
            setMetrics(msg.metrics);
            if (guestSessionRef.current?.tableId === msg.tableId) {
              setGuestSession(null);
              setGuestMobileRaw('');
            }
          } else if (msg.type === 'catalog:updated') {
            setCatalog(msg.catalog);
          } else if (msg.type === 'reservation:created') {
            setReservations((prev) =>
              prev.some((r) => r.reservationId === msg.reservation.reservationId)
                ? prev
                : [msg.reservation, ...prev]
            );
          } else if (msg.type === 'reservation:updated') {
            setReservations((prev) =>
              prev.map((r) => (r.reservationId === msg.reservation.reservationId ? msg.reservation : r))
            );
          } else if (msg.type === 'reservation:deleted') {
            setReservations((prev) => prev.filter((r) => r.reservationId !== msg.reservationId));
          } else if (msg.type === 'table:availability') {
            setActiveTableIds(msg.activeTableIds);
          } else if (msg.type === 'metrics:update') {
            setMetrics(msg.metrics);
          }
        } catch {
          // Ignore invalid socket packet
        }
      };
      socket.onclose = () => {
        if (!closedByUnmount) reconnectTimer = window.setTimeout(connect, 2200);
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      clearTimeout(reconnectTimer);
      socket?.close();
      wsRef.current = null;
    };
  }, [refreshBills]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (auth.token) {
        ws.send(JSON.stringify({ type: 'auth', token: auth.token }));
      } else {
        ws.send(JSON.stringify({ type: 'unauth' }));
      }
    }
  }, [auth.token]);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && guestSession) {
      ws.send(JSON.stringify({
        type: 'subscribe_table',
        tableId: guestSession.tableId,
        sessionId: guestSession.sessionId,
      }));
    }
  }, [guestSession?.tableId, guestSession?.sessionId]);

  const handleCustomerCheckIn = async (
    tableId: string,
    guestName: string,
    guestMobile: string,
    sig: string
  ): Promise<string | null> => {
    try {
      const res = await fetch('/api/customer/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableId, guestName, guestMobile, sig }),
      });
      const data = await safeJson<{ error?: string; session?: ActiveTableSession; orders?: TableOrder[] }>(res);
      if (!res.ok || !data.session) return data.error || 'Could not start table check-in.';
      setGuestSession(data.session);
      setGuestMobileRaw(guestMobile);
      if (data.orders) {
        setOrders((prev) => [...prev.filter((o) => o.tableId !== data.session!.tableId), ...data.orders!]);
      }
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handlePlaceOrder = async (items: { dishId: string; qty: number }[], notes: string): Promise<string | null> => {
    if (!guestSession) return 'Please check in first.';
    try {
      const res = await fetch('/api/customer/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableId: guestSession.tableId, sessionId: guestSession.sessionId, items, notes }),
      });
      const data = await safeJson<{ error?: string; order?: TableOrder; session?: ActiveTableSession }>(res);
      if (!res.ok || !data.session) return data.error || 'Order failed.';
      setGuestSession(data.session);
      if (data.order) {
        setOrders((prev) => (prev.some((o) => o.orderId === data.order!.orderId) ? prev : [...prev, data.order!]));
      }
      return null;
    } catch {
      return 'Connection error. Please try placing your order again.';
    }
  };

  const handleUpdateOrder = async (
    orderId: string,
    items: { dishId: string; qty: number }[],
    notes: string
  ): Promise<string | null> => {
    if (!guestSession) return 'Please check in first.';
    try {
      const res = await fetch(`/api/customer/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableId: guestSession.tableId, sessionId: guestSession.sessionId, items, notes }),
      });
      const data = await safeJson<{
        error?: string;
        deleted?: boolean;
        order?: TableOrder;
        session?: ActiveTableSession;
      }>(res);
      if (!res.ok) return data.error || 'Could not update order.';
      if (data.session) setGuestSession(data.session);
      if (data.deleted) {
        setOrders((prev) => prev.filter((o) => o.orderId !== orderId));
      } else if (data.order) {
        setOrders((prev) => prev.map((o) => (o.orderId === orderId ? data.order! : o)));
      }
      return null;
    } catch {
      return 'Connection error. Please try updating again.';
    }
  };

  const handleCancelOrder = async (orderId: string): Promise<string | null> => {
    if (!guestSession) return 'Please check in first.';
    try {
      const res = await fetch(`/api/customer/orders/${encodeURIComponent(orderId)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-table-id': guestSession.tableId,
          'x-session-id': guestSession.sessionId,
        },
        body: JSON.stringify({ tableId: guestSession.tableId, sessionId: guestSession.sessionId }),
      });
      const data = await safeJson<{ error?: string; session?: ActiveTableSession }>(res);
      if (!res.ok) return data.error || 'Could not cancel order.';
      if (data.session) setGuestSession(data.session);
      setOrders((prev) => prev.filter((o) => o.orderId !== orderId));
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleStaffSetup = async (passcode: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await safeJson<{ error?: string; token?: string; role?: StaffRole }>(res);
      if (res.status === 409) {
        setAuth((prev) => ({ ...prev, needsSetup: false }));
        return 'Your passcode is already saved. Please enter it below to sign in.';
      }
      if (!res.ok || !data.token) return data.error || 'Setup failed.';
      setAuth({ needsSetup: false, envControlled: false, authenticated: true, role: data.role || 'admin', token: data.token });
      await Promise.all([
        refreshStaffSnapshot(data.token),
        refreshBills(data.token),
        refreshReservations(data.token),
      ]);
      if (viewRef.current === 'admin') setView('reception');
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleStaffLogin = async (passcode: string, role: StaffRole): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode, role }),
      });
      const data = await safeJson<{ error?: string; token?: string; role?: StaffRole }>(res);
      if (!res.ok || !data.token) return data.error || 'Login failed.';
      setAuth((prev) => ({ ...prev, authenticated: true, role: data.role || role, token: data.token || null }));
      await Promise.all([
        refreshStaffSnapshot(data.token),
        refreshBills(data.token),
        refreshReservations(data.token),
      ]);
      if (viewRef.current === 'admin') setView('reception');
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleStaffLogout = async () => {
    if (auth.token) {
      await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${auth.token}` } }).catch(() => undefined);
    }
    setAuth((prev) => ({ ...prev, authenticated: false, role: null, token: null }));
    setBills([]);
    setReservations([]);
    setSessions((prev) => (guestSessionRef.current ? prev.filter((s) => s.tableId === guestSessionRef.current!.tableId) : []));
    setOrders((prev) => (guestSessionRef.current ? prev.filter((o) => o.tableId === guestSessionRef.current!.tableId) : []));
    if (viewRef.current === 'kitchen' || viewRef.current === 'waiter' || viewRef.current === 'reception' || viewRef.current === 'admin') {
      setView('tour');
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: TableOrder['status']) => {
    if (!auth.token) return;
    await fetch(`/api/staff/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ status }),
    });
  };

  const clearTableLocally = useCallback((tableId: string) => {
    setOrders((prev) => prev.filter((o) => o.tableId !== tableId));
    setSessions((prev) => prev.filter((s) => s.tableId !== tableId));
    setActiveTableIds((prev) => prev.filter((id) => id !== tableId));
    if (guestSessionRef.current?.tableId === tableId) {
      setGuestSession(null);
      setGuestMobileRaw('');
    }
  }, []);

  const handleSettleTable = async (
    tableId: string,
    paymentMethod: 'cash' | 'upi' | 'card',
    rating?: number,
    review?: string
  ): Promise<ArchivedBill | null> => {
    if (!auth.token) return null;
    const res = await fetch(`/api/staff/tables/${encodeURIComponent(tableId)}/settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ paymentMethod, rating, review }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { bill: ArchivedBill | null; purgedEmpty?: boolean };
    if (data.bill) {
      setBills((prev) => (prev.some((b) => b.billId === data.bill!.billId) ? prev : [data.bill!, ...prev]));
    }
    clearTableLocally(tableId);
    return data.bill;
  };

  const handleClearTable = useCallback(async (tableId: string) => {
    clearTableLocally(tableId);
    const tkn = authRef.current.token;
    if (!tkn) return;
    await fetch(`/api/staff/tables/${encodeURIComponent(tableId)}/session`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tkn}` },
    }).catch(() => undefined);
  }, [clearTableLocally]);

  const handleSaveBillReview = async (
    billId: string,
    rating?: number,
    review?: string
  ): Promise<ArchivedBill | null> => {
    if (!auth.token) return null;
    const res = await fetch(`/api/staff/bills/${encodeURIComponent(billId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ rating, review }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { bill: ArchivedBill };
    setBills((prev) => prev.map((b) => (b.billId === billId ? data.bill : b)));
    return data.bill;
  };

  const handleDownloadWindowsBat = async () => {
    if (!auth.token) return;
    const res = await fetch('/api/staff/windows-setup-script', { headers: { Authorization: `Bearer ${auth.token}` } });
    if (!res.ok) return;
    triggerFileDownload('Setup_C_Hotel_Folder.bat', await res.text(), 'text/plain');
  };

  const handleAddDish = async (payload: DishPayload): Promise<string | null> => {
    if (!auth.token) return 'Please sign in first.';
    try {
      const res = await fetch('/api/staff/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify(payload),
      });
      const data = await safeJson<{ error?: string; dish?: DishItem }>(res);
      if (!res.ok || !data.dish) return data.error || 'Could not add dish.';
      setCatalog((prev) => (prev.some((d) => d.id === data.dish!.id) ? prev : [...prev, data.dish!]));
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleUpdateDish = async (dishId: string, payload: Partial<DishPayload>): Promise<string | null> => {
    if (!auth.token) return 'Please sign in first.';
    try {
      const res = await fetch(`/api/staff/catalog/${encodeURIComponent(dishId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify(payload),
      });
      const data = await safeJson<{ error?: string; dish?: DishItem }>(res);
      if (!res.ok || !data.dish) return data.error || 'Could not update dish.';
      setCatalog((prev) => prev.map((d) => (d.id === dishId ? data.dish! : d)));
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleDeleteDish = async (dishId: string): Promise<string | null> => {
    if (!auth.token) return 'Please sign in first.';
    try {
      const res = await fetch(`/api/staff/catalog/${encodeURIComponent(dishId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${auth.token}` },
      });
      const data = await safeJson<{ error?: string }>(res);
      if (!res.ok) return data.error || 'Could not remove dish.';
      setCatalog((prev) => prev.filter((d) => d.id !== dishId));
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleUpdateReservation = async (reservationId: string, status: ReservationStatus): Promise<string | null> => {
    if (!auth.token) return 'Please sign in first.';
    try {
      const res = await fetch(`/api/staff/reservations/${encodeURIComponent(reservationId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify({ status }),
      });
      const data = await safeJson<{ error?: string; reservation?: TableReservation }>(res);
      if (!res.ok || !data.reservation) return data.error || 'Could not update reservation.';
      setReservations((prev) => prev.map((r) => (r.reservationId === reservationId ? data.reservation! : r)));
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const handleDeleteReservation = async (reservationId: string): Promise<string | null> => {
    if (!auth.token) return 'Please sign in first.';
    try {
      const res = await fetch(`/api/staff/reservations/${encodeURIComponent(reservationId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${auth.token}` },
      });
      const data = await safeJson<{ error?: string }>(res);
      if (!res.ok) return data.error || 'Could not delete reservation.';
      setReservations((prev) => prev.filter((r) => r.reservationId !== reservationId));
      return null;
    } catch {
      return 'Connection error. Please try again.';
    }
  };

  const openTableAsGuest = (tableId: string, sig = '') => {
    setAutoEnterPaused(true);
    setQrTableId(tableId);
    setQrSig(sig);
    setQrLocked(Boolean(sig));
    setGuestSession(null);
    setGuestMobileRaw('');
    setView('order');
  };

  // When a customer scans a table QR code, show the Home Page first, then smoothly enter their seated table
  useEffect(() => {
    if (!scannedTableId || autoEnterPaused || view !== 'tour') return;
    if (tables.length === 0) return;
    const matched = tables.find((t) => t.id === scannedTableId);
    if (!matched) return;
    const timer = window.setTimeout(() => {
      setQrTableId(matched.id);
      setQrSig(qrSig || matched.qrSig);
      setQrLocked(Boolean(qrSig || matched.qrSig));
      setView('order');
    }, 2600);
    return () => clearTimeout(timer);
  }, [scannedTableId, autoEnterPaused, view, tables, qrSig]);

  const guestTableOrders = guestSession ? orders.filter((o) => o.tableId === guestSession.tableId) : [];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col heritage-canvas text-[#1D1510]">
      {/* Rich Teakwood 3-Zone Top Bar */}
      <header className="no-print bg-[#1D140F] text-[#FAF3E3] border-b border-[#C28A1C]/50 shrink-0 shadow-[0_6px_24px_-12px_rgba(16,10,6,0.85)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-5 h-15 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setView('tour')}
            className="whitespace-nowrap shrink-0 cursor-pointer hover:opacity-95 transition-opacity"
            aria-label="Crown Hotel Home"
          >
            <BrandLogo variant="light" compact subtitle="Pure Tamil Veg" />
          </button>

          <nav className="hidden md:flex items-center gap-1.5 text-xs font-semibold">
            {(auth.authenticated
              ? ([
                  ['tour', '3D Tour', 'bg-[#C28A1C] text-[#14110F]'],
                  ['order', 'Your Order', 'bg-[#1B5E38] text-white'],
                  ['kitchen', 'Kitchen', 'bg-[#A63D1C] text-white'],
                  ['waiter', 'Waiter', 'bg-[#1C3D6B] text-white'],
                  ['reception', 'Reception', 'bg-[#6E1F2E] text-white'],
                ] as const)
              : ([
                  ['tour', '3D Tour', 'bg-[#C28A1C] text-[#14110F]'],
                  ['order', 'Your Order', 'bg-[#1B5E38] text-white'],
                ] as const)
            ).map(([id, label, activeCls]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === id ? activeCls : 'text-[#E3D8C8] hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            {auth.authenticated ? (
              <button
                type="button"
                onClick={handleStaffLogout}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/12 hover:bg-white/20 px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Lock Admin
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = scannedTableId || qrTableId || 'T01';
                    const matched = tables.find((t) => t.id === targetId);
                    openTableAsGuest(matched?.id || targetId, matched?.qrSig || '');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E38] hover:bg-[#14472A] text-white px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Your Order
                </button>
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    view === 'admin' ? 'bg-[#6E1F2E] text-white' : 'bg-white/12 hover:bg-white/22 text-[#FCE4A2]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin
                </button>
              </>
            )}
          </div>
        </div>

        {/* Compact Mobile Nav Strip */}
        <div className="md:hidden border-t border-white/10 px-2 py-1 flex items-center gap-1 overflow-x-auto">
          {(auth.authenticated
            ? ([
                ['tour', '3D Tour'],
                ['order', 'Your Order'],
                ['kitchen', 'Kitchen'],
                ['waiter', 'Waiter'],
                ['reception', 'Reception'],
              ] as const)
            : ([
                ['tour', '3D Tour'],
                ['order', 'Your Order'],
                ['admin', 'Admin'],
              ] as const)
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap ${
                view === id ? 'bg-[#C28A1C] text-[#14110F]' : 'text-[#DFD4C4]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Single-Screen Workspace */}
      <main className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-3">
        {loadError && (
          <div className="mb-3 rounded-lg bg-[#FCEEEE] border border-[#E3B0B0] px-4 py-2 text-xs text-[#8A1C1C]">
            {loadError}
          </div>
        )}

        {/* VIEW 1: ZERO-SCROLL REAL-CAMERA CINEMA + INTERACTIVE 3D + TABLE LAUNCHER */}
        {view === 'tour' && (
          <div className="lg:h-[calc(100vh-92px)] grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
            {/* Left 8-Col: Real-Camera 5-Shot Hotel Film with One-Click 3D Walkthrough Toggle */}
            <div className="lg:col-span-8 min-h-0">
              <CinematicHotelHero
                tables={tables}
                activeTableIds={activeTableIds}
                compactHeightClass="h-[420px] sm:h-[500px] lg:h-full"
                onOrderAtTable={(tid) => {
                  const found = tables.find((t) => t.id === tid);
                  openTableAsGuest(tid, found?.qrSig || '');
                }}
              />
            </div>

            {/* Right 4-Col: Heritage Table Selection Card */}
            <div className="lg:col-span-4 flex flex-col gap-3 min-h-0">
              <div className="heritage-card rounded-2xl p-4 sm:p-5 flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="pb-3 border-b border-[#E3D7C3] shrink-0">
                  <BrandLogo variant="dark" compact subtitle="Est. South Indian Dining" />
                  <h1 className="font-display text-[28px] font-bold text-[#1D1510] leading-[1.08] mt-3">
                    Select Your Table to Order
                  </h1>
                  <p className="text-xs text-[#635243] mt-1 leading-relaxed">
                    Choose your seat below for Tamil &amp; English voice-guided ordering and WhatsApp billing.
                  </p>
                </div>

                {scannedTableId && tables.some((t) => t.id === scannedTableId) && (
                  <div className="mt-3 rounded-xl bg-[#1D140F] border border-[#C28A1C]/70 px-3.5 py-2.5 text-[#FAF3E3] shrink-0 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-[#FCE4A2] font-bold">
                        Welcome · Your Table
                      </p>
                      <p className="font-display text-lg font-bold leading-tight truncate">
                        {tables.find((t) => t.id === scannedTableId)?.label}
                      </p>
                      <p className="text-[10px] text-[#DFD4C4]">
                        {autoEnterPaused ? 'Tap below when ready to order.' : 'Opening your table menu…'}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const matched = tables.find((t) => t.id === scannedTableId)!;
                          openTableAsGuest(matched.id, qrSig || matched.qrSig);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1B5E38] hover:bg-[#14472A] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        Order Now
                      </button>
                      {!autoEnterPaused && (
                        <button
                          type="button"
                          onClick={() => setAutoEnterPaused(true)}
                          className="text-[10px] text-[#FCE4A2] hover:underline cursor-pointer"
                        >
                          Stay on home
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Color-coded Zone Legend */}
                <div className="mt-3 flex flex-wrap gap-1.5 shrink-0">
                  {Object.values(ZONE_THEMES).map((z) => (
                    <span key={z.name} className={`text-[10px] font-semibold tracking-wide px-2 py-0.5 rounded ${z.chipBg}`}>
                      {z.name}
                    </span>
                  ))}
                </div>

                {/* Tactile Interactive Table Tiles Grid */}
                <div className="mt-3 flex-1 overflow-y-auto slim-scroll grid grid-cols-3 gap-2 content-start pr-0.5">
                  {tables.map((t) => {
                    const zTheme = getZoneTheme(t.zone);
                    const occ = activeTableIds.includes(t.id);
                    const isScanned = scannedTableId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => openTableAsGuest(t.id, t.qrSig)}
                        className={`group rounded-xl py-2.5 px-2 text-center text-white font-semibold text-xs border shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${zTheme.headerBg} ${
                          isScanned ? 'ring-3 ring-[#F6C86B] border-[#FCE4A2] scale-[1.02]' : 'border-white/15'
                        }`}
                      >
                        <div className="font-display text-lg font-bold leading-tight tracking-wide">
                          {t.label.replace('Table ', 'T-')}
                        </div>
                        <div className="text-[9px] uppercase tracking-[0.12em] text-[#FCEEC8] mt-0.5">
                          {isScanned ? 'Your Table' : occ ? 'Seated' : 'Open QR'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 pt-3 border-t border-[#E3D7C3] flex flex-col gap-2 shrink-0">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = scannedTableId || qrTableId || 'T01';
                        const matched = tables.find((t) => t.id === targetId);
                        openTableAsGuest(matched?.id || targetId, matched?.qrSig || '');
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#1B5E38] hover:bg-[#14472A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      {scannedTableId ? `Order · ${scannedTableId}` : 'Order Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoEnterPaused(true);
                        setPreBookOpen(true);
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#8A4B14] hover:bg-[#6E3B0F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-colors"
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      Pre-Book Table
                    </button>
                  </div>
                  {auth.authenticated && (
                    <button
                      type="button"
                      onClick={() => setView('reception')}
                      className="w-full min-h-[38px] rounded-xl bg-[#6E1F2E] text-white text-xs font-bold cursor-pointer"
                    >
                      Open Admin Desk
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: CUSTOMER QR ORDERING */}
        {view === 'order' && (
          <CustomerOrderView
            catalog={catalog}
            tables={tables}
            initialTableId={qrTableId}
            initialQrSig={qrSig}
            qrLocked={qrLocked}
            session={guestSession}
            guestMobileRaw={guestMobileRaw}
            tableOrders={guestTableOrders}
            onCheckIn={handleCustomerCheckIn}
            onPlaceOrder={handlePlaceOrder}
            onUpdateOrder={handleUpdateOrder}
            onCancelOrder={handleCancelOrder}
            onSwitchTable={() => {
              setQrLocked(false);
              setGuestSession(null);
              setGuestMobileRaw('');
            }}
          />
        )}

        {/* ADMIN PORTAL LOGIN / HUB */}
        {view === 'admin' && (
          auth.authenticated ? (
            <div className="h-[calc(100vh-88px)] flex items-center justify-center p-4">
              <div className="w-full max-w-lg rounded-2xl bg-[#FFFDF9] border border-[#DED4C4] p-6 shadow-md text-center space-y-4">
                <h2 className="font-display text-2xl font-bold text-[#1A1410]">Admin Control Center</h2>
                <p className="text-xs text-[#6B5A4C]">Open any staff desk below. Customers only see 3D Tour and Your Order.</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setView('kitchen')}
                    className="min-h-[48px] rounded-xl bg-[#A63D1C] text-white text-sm font-bold cursor-pointer"
                  >
                    Kitchen
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('waiter')}
                    className="min-h-[48px] rounded-xl bg-[#1C3D6B] text-white text-sm font-bold cursor-pointer"
                  >
                    Waiter
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('reception')}
                    className="min-h-[48px] rounded-xl bg-[#6E1F2E] text-white text-sm font-bold cursor-pointer"
                  >
                    Reception
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <StaffAuthGate areaLabel="Admin Control Center" targetRole="admin" needsSetup={auth.needsSetup} onSetup={handleStaffSetup} onLogin={handleStaffLogin} />
          )
        )}

        {/* VIEW 3: KITCHEN DISPLAY BOARD (Admin Only) */}
        {view === 'kitchen' && (
          auth.authenticated ? (
            <KitchenWaiterView mode="kitchen" orders={orders} onUpdateStatus={handleUpdateOrderStatus} />
          ) : (
            <StaffAuthGate areaLabel="Admin Access — Kitchen" targetRole="admin" needsSetup={auth.needsSetup} onSetup={handleStaffSetup} onLogin={handleStaffLogin} />
          )
        )}

        {/* VIEW 4: WAITER DISPATCH BOARD (Admin Only) */}
        {view === 'waiter' && (
          auth.authenticated ? (
            <KitchenWaiterView mode="waiter" orders={orders} onUpdateStatus={handleUpdateOrderStatus} />
          ) : (
            <StaffAuthGate areaLabel="Admin Access — Waiter" targetRole="admin" needsSetup={auth.needsSetup} onSetup={handleStaffSetup} onLogin={handleStaffLogin} />
          )
        )}

        {/* VIEW 5: RECEPTION BILLING, REVIEWS, WHATSAPP & C:\HOTEL SYNC (Admin Only) */}
        {view === 'reception' && (
          auth.authenticated && auth.token ? (
            <ReceptionBillingView
              token={auth.token}
              catalog={catalog}
              tables={tables}
              sessions={sessions}
              orders={orders}
              bills={bills}
              reservations={reservations}
              metrics={metrics}
              onSettleTable={handleSettleTable}
              onClearTable={handleClearTable}
              onSaveBillReview={handleSaveBillReview}
              onDownloadWindowsBat={handleDownloadWindowsBat}
              onAddDish={handleAddDish}
              onUpdateDish={handleUpdateDish}
              onDeleteDish={handleDeleteDish}
              onUpdateReservation={handleUpdateReservation}
              onDeleteReservation={handleDeleteReservation}
              onOpenGuestTable={openTableAsGuest}
            />
          ) : (
            <StaffAuthGate areaLabel="Admin Access — Reception" targetRole="admin" needsSetup={auth.needsSetup} onSetup={handleStaffSetup} onLogin={handleStaffLogin} />
          )
        )}
      </main>

      {preBookOpen && (
        <PreBookModal
          tables={tables}
          initialTableId={qrTableId || 'T01'}
          onClose={() => setPreBookOpen(false)}
        />
      )}
    </div>
  );
}
