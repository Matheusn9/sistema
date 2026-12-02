export type Role = 'admin' | 'supervisor' | 'conferente';
export type Status = 'awaiting' | 'checking' | 'checked' | 'shipped' | 'divergence' | 'cancelled';
export const statusLabels: Record<Status, string> = { awaiting: 'Aguardando', checking: 'Em conferência', checked: 'Conferido', shipped: 'Despachado', divergence: 'Divergência', cancelled: 'Cancelado' };
export interface Product { id: string; sku: string; description: string; ean: string | null; unit: string; location: string; stock: number; min_stock: number }
export interface Barcode { product_id: string; code: string }
export interface Order { id: string; number: string; invoice_number: string; invoice_key: string | null; order_date: string; channel: string; customer_name: string; carrier: string; tracking_code: string; status: Status; locked_by: string | null; started_at: string | null; finished_at: string | null; checked_by_name: string | null; duration_seconds: number | null; total: number }
export interface Item { id: string; order_id: string; product_id: string; description: string; quantity: number; scanned: number }
export interface Movement { id: string; product_id: string; kind: string; quantity: number; balance_before: number; balance_after: number; reason: string; created_at: string }
export interface DemoEvent { order_id: string; item_id: string | null; code: string; result: string; undone: boolean; created_at: string }
export interface Store { products: Product[]; product_barcodes: Barcode[]; orders: Order[]; order_items: Item[]; stock_movements: Movement[]; events: DemoEvent[] }
export interface Result { ok: boolean; message: string }
export type Payload = Record<string, unknown>;
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—';
export const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
export const emptyStore = (): Store => ({ products: [], product_barcodes: [], orders: [], order_items: [], stock_movements: [], events: [] });
