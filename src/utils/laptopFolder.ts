import type { ArchivedBill, DishItem, TableConfig } from '../types/hotel';

// Minimal typing for browser File System Access API (Chrome / Edge desktop)
interface DirHandle {
  name: string;
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<DirHandle>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
}

export function supportsLocalFolderSync(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickLocalHotelFolder(): Promise<{ handle: DirHandle; name: string } | null> {
  if (!supportsLocalFolderSync()) return null;
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { mode?: 'readwrite'; id?: string }) => Promise<DirHandle>;
  }).showDirectoryPicker;
  const handle = await picker({ mode: 'readwrite', id: 'crown-hotel-db' });
  return { handle, name: handle.name };
}

export async function writeJsonToDir(dir: DirHandle, filename: string, content: unknown): Promise<void> {
  const fh = await dir.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  await writable.write(JSON.stringify(content, null, 2));
  await writable.close();
}

export async function writeTextToDir(dir: DirHandle, filename: string, content: string): Promise<void> {
  const fh = await dir.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  await writable.write(content);
  await writable.close();
}

export function buildBillsCsv(bills: ArchivedBill[]): string {
  const header = ['Bill ID', 'Table', 'Date & Time', 'Items Count', 'Subtotal (INR)', 'CGST 2.5%', 'SGST 2.5%', 'Total (INR)', 'Payment Mode', 'Customer', 'Rating (1-5)', 'Review'];
  const rows = bills.map((b) => {
    const dt = new Date(b.settledAt).toLocaleString('en-IN');
    const itemCount = b.items.reduce((s, i) => s + i.qty, 0);
    const customer = b.guestName ? `${b.guestName} (${b.guestMobile || ''})` : b.guestSummaryMasked;
    const reviewSafe = (b.review || '').replace(/"/g, '""');
    return [
      b.billId,
      b.tableLabel,
      `"${dt}"`,
      String(itemCount),
      b.subtotal.toFixed(2),
      b.cgst.toFixed(2),
      b.sgst.toFixed(2),
      b.total.toFixed(2),
      b.paymentMethod.toUpperCase(),
      `"${customer.replace(/"/g, '""')}"`,
      b.rating ? String(b.rating) : '',
      `"${reviewSafe}"`,
    ].join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

export async function syncEverythingToLaptopFolder(
  rootHandle: unknown,
  payload: { catalog: DishItem[]; tables: TableConfig[]; bills: ArchivedBill[] }
): Promise<{ filesWritten: number }> {
  const dir = rootHandle as DirHandle;
  const catalogSub = await dir.getDirectoryHandle('catalog', { create: true });
  const billsSub = await dir.getDirectoryHandle('bills', { create: true });
  const backupsSub = await dir.getDirectoryHandle('backups', { create: true });

  await writeJsonToDir(catalogSub, 'catalog.json', payload.catalog);
  await writeJsonToDir(catalogSub, 'tables.json', payload.tables);
  await writeJsonToDir(billsSub, 'all_bills.json', payload.bills);
  await writeTextToDir(billsSub, 'bills_ledger.csv', buildBillsCsv(payload.bills));

  let filesWritten = 4;
  for (const bill of payload.bills.slice(0, 50)) {
    await writeJsonToDir(billsSub, `${bill.billId}.json`, bill);
    filesWritten += 1;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeJsonToDir(backupsSub, `backup_${stamp}.json`, {
    exportedAt: new Date().toISOString(),
    folder: dir.name,
    ...payload,
  });
  filesWritten += 1;

  return { filesWritten };
}

export async function writeSingleBillToLaptopFolder(rootHandle: unknown, bill: ArchivedBill, allBills: ArchivedBill[]): Promise<void> {
  const dir = rootHandle as DirHandle;
  const billsSub = await dir.getDirectoryHandle('bills', { create: true });
  await writeJsonToDir(billsSub, `${bill.billId}.json`, bill);
  await writeJsonToDir(billsSub, 'all_bills.json', allBills);
  await writeTextToDir(billsSub, 'bills_ledger.csv', buildBillsCsv(allBills));
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
