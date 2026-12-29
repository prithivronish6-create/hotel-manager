export type DishCategory = 'tiffin' | 'dosa' | 'rice' | 'snacks' | 'beverages' | 'sweets';

export interface DishItem {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  category: DishCategory;
  price: number;
  prepMinutes: number;
  spice: 'mild' | 'medium' | 'spicy';
  descriptionEn: string;
  descriptionTa: string;
  voiceTextTa: string;
  voiceTextEn: string;
  image?: string;
  illustrationKey?: string;
  popular?: boolean;
  available: boolean;
}

export interface TableConfig {
  id: string;
  number: number;
  label: string;
  seats: number;
  zone: string;
  position: { x: number; z: number };
}

export interface SignedTableInfo extends TableConfig {
  qrSig: string;
  qrPath: string;
}

export type OrderStatus = 'queued' | 'cooking' | 'ready' | 'picked_up' | 'served';

export interface OrderItem {
  dishId: string;
  nameEn: string;
  nameTa: string;
  price: number;
  qty: number;
}

export interface TableOrder {
  orderId: string;
  tableId: string;
  tableLabel: string;
  sessionId: string;
  guestName: string;
  guestMobileMasked: string;
  items: OrderItem[];
  notes: string;
  status: OrderStatus;
  subtotal: number;
  createdAt: number;
  updatedAt: number;
}

export interface ActiveTableSession {
  sessionId: string;
  tableId: string;
  tableLabel: string;
  guestName: string;
  guestMobileMasked: string;
  startedAt: number;
  lastActivityAt: number;
  orderCount: number;
  runningSubtotal: number;
  cgst: number;
  sgst: number;
  runningTotal: number;
}

export interface ArchivedBill {
  billId: string;
  tableId: string;
  tableLabel: string;
  items: OrderItem[];
  subtotal: number;
  cgst: number;
  sgst: number;
  total: number;
  paymentMethod: 'cash' | 'upi' | 'card';
  settledAt: number;
  settledBy: string;
  guestSummaryMasked: string;
  encryptedCustomer: string; // AES-256-GCM ciphertext (iv:tag:data)
  guestName?: string; // Only returned when Reception explicitly decrypts a bill
  guestMobile?: string;
  rating?: number; // 1-5 guest dining rating
  review?: string; // Short guest feedback/review saved with bill
}

export type StaffRole = 'kitchen' | 'waiter' | 'reception' | 'admin';

export interface AuthState {
  needsSetup: boolean;
  envControlled: boolean;
  authenticated: boolean;
  role: StaffRole | null;
  token: string | null;
}

export interface SystemMetrics {
  activeConnections: number;
  activeTables: number;
  openOrders: number;
  archivedBillsCount: number;
  storageMode: string;
  retentionPolicy: string;
  serverTime: number;
}

export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'cancelled';

export interface TableReservation {
  reservationId: string;
  tableId: string;
  tableLabel: string;
  date: string; // YYYY-MM-DD
  timeSlot: string;
  partySize: number;
  notes: string;
  status: ReservationStatus;
  guestSummaryMasked: string;
  guestName?: string;
  guestMobile?: string;
  createdAt: number;
  updatedAt: number;
}

export type ServerMessage =
  | { type: 'init'; tables: TableConfig[]; orders: TableOrder[]; sessions: ActiveTableSession[]; metrics: SystemMetrics }
  | { type: 'catalog:updated'; catalog: DishItem[] }
  | { type: 'order:created'; order: TableOrder; session: ActiveTableSession; metrics: SystemMetrics }
  | { type: 'order:updated'; order: TableOrder; session?: ActiveTableSession; metrics: SystemMetrics }
  | { type: 'order:deleted'; orderId: string; tableId: string; session: ActiveTableSession; metrics: SystemMetrics }
  | { type: 'table:purged'; tableId: string; billId: string; metrics: SystemMetrics }
  | { type: 'bill:archived'; bill: ArchivedBill; metrics: SystemMetrics }
  | { type: 'bill:updated'; bill: ArchivedBill }
  | { type: 'reservation:created'; reservation: TableReservation }
  | { type: 'reservation:updated'; reservation: TableReservation }
  | { type: 'reservation:deleted'; reservationId: string }
  | { type: 'table:availability'; activeTableIds: string[] }
  | { type: 'metrics:update'; metrics: SystemMetrics }
  | { type: 'pong'; ts: number };
