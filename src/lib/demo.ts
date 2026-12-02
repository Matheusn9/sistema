import { emptyStore, today, type Store, type Payload, type Result, type Order } from './model';
import type { XmlItem } from './xml';

const KEY = 'wms-demo-v1';
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
function seed(): Store {
  const state = emptyStore();
  state.products = [
    { id: 'p1', sku: 'LAPIS-HB', description: 'Lápis preto HB • unidade', ean: '7891000000015', unit: 'UN', location: 'A / 01 / 01', stock: 50, min_stock: 10 },
    { id: 'p2', sku: 'CADERNO-80', description: 'Caderno universitário • 80 folhas', ean: '7891000000022', unit: 'UN', location: 'A / 02 / 01', stock: 30, min_stock: 5 },
  ];
  state.product_barcodes = state.products.map(p => ({ product_id: p.id, code: p.ean! }));
  state.orders = [
    { id: 'o1', number: '1042', invoice_number: '3512', invoice_key: '1'.repeat(44), order_date: today(), channel: 'Site • exemplo', customer_name: 'Mariana Silva • exemplo', carrier: 'Correios', tracking_code: '', status: 'awaiting', locked_by: null, started_at: null, finished_at: null, checked_by_name: null, duration_seconds: null, total: 39.9 },
    { id: 'o2', number: '1043', invoice_number: '3513', invoice_key: '2'.repeat(44), order_date: today(), channel: 'Marketplace • exemplo', customer_name: 'João Santos • exemplo', carrier: 'Transportadora', tracking_code: '', status: 'awaiting', locked_by: null, started_at: null, finished_at: null, checked_by_name: null, duration_seconds: null, total: 9.9 },
  ];
  state.order_items = [
    { id: 'i1', order_id: 'o1', product_id: 'p1', description: state.products[0].description, quantity: 5, scanned: 0 },
    { id: 'i2', order_id: 'o1', product_id: 'p2', description: state.products[1].description, quantity: 2, scanned: 0 },
    { id: 'i3', order_id: 'o2', product_id: 'p1', description: state.products[0].description, quantity: 3, scanned: 0 },
  ];
  state.stock_movements = state.products.map(p => ({ id: id(), product_id: p.id, kind: 'entrada', quantity: p.stock, balance_before: 0, balance_after: p.stock, reason: 'Saldo de demonstração', created_at: now() }));
  return state;
}
export function loadDemo(): Store {
  const saved = localStorage.getItem(KEY);
  if (saved) return JSON.parse(saved) as Store;
  const state = seed();
  localStorage.setItem(KEY, JSON.stringify(state));
  return state;
}
export function resetDemo() { localStorage.removeItem(KEY); return loadDemo(); }
export function demoCommand(action: string, payload: Payload): Result {
  const s = structuredClone(loadDemo());
  let result: Result = { ok: true, message: 'Operação concluída.' };
  const save = () => { localStorage.setItem(KEY, JSON.stringify(s)); return result; };
  const movement = (productId: string, delta: number, reason: string, kind: string) => {
    const p = s.products.find(p => p.id === productId);
    if (!p || !Number.isSafeInteger(delta)) throw new Error('Produto ou quantidade inválida.');
    if (p.stock + delta < 0) throw new Error(`Estoque insuficiente: ${p.description}. Registre uma entrada antes de finalizar.`);
    s.stock_movements.unshift({ id: id(), product_id: p.id, kind, quantity: delta, balance_before: p.stock, balance_after: p.stock + delta, reason, created_at: now() });
    p.stock += delta;
  };
  const addBarcode = (productId: string, code: string) => {
    if (!code) return;
    if (s.products.some(p => p.sku === code && p.id !== productId) || s.product_barcodes.some(b => b.code === code && b.product_id !== productId)) throw new Error(`Código ${code} já pertence a outro produto.`);
    if (!s.product_barcodes.some(b => b.code === code)) s.product_barcodes.push({ product_id: productId, code });
  };
  if (action === 'product') {
    const sku = String(payload.sku || '').trim();
    const description = String(payload.description || '').trim();
    if (!sku || !description || s.products.some(p => p.sku === sku) || s.product_barcodes.some(b => b.code === sku)) throw new Error('SKU inválido ou já cadastrado.');
    const p = { id: id(), sku, description, ean: String(payload.ean || '') || null, unit: 'UN', location: String(payload.location || ''), stock: 0, min_stock: Number(payload.min_stock || 0) };
    s.products.push(p);
    addBarcode(p.id, p.ean || '');
    for (const code of (payload.barcodes || []) as string[]) addBarcode(p.id, code);
    const initial = Number(payload.initial_stock || 0);
    if (initial < 0) throw new Error('Saldo inicial não pode ser negativo.');
    if (initial) movement(p.id, initial, 'Cadastro inicial', 'entrada');
    return save();
  }
  if (action === 'stock') {
    if (!String(payload.reason || '').trim() || !Number(payload.delta)) throw new Error('Informe quantidade diferente de zero e motivo.');
    movement(String(payload.product_id), Number(payload.delta), String(payload.reason), 'ajuste');
    return save();
  }
  if (action === 'import') {
    const old = s.orders.find(o => o.invoice_key === payload.invoice_key);
    if (old && (old.status !== 'awaiting' || s.order_items.some(i => i.order_id === old.id && i.scanned > 0))) throw new Error('NF já importada e com conferência iniciada. Não foi sobrescrita.');
    const order: Order = { id: old?.id || id(), number: String(payload.number), invoice_number: String(payload.invoice_number), invoice_key: String(payload.invoice_key), order_date: String(payload.order_date), channel: String(payload.channel), customer_name: String(payload.customer_name), carrier: String(payload.carrier), tracking_code: '', status: 'awaiting', locked_by: null, started_at: null, finished_at: null, checked_by_name: null, duration_seconds: null, total: Number(payload.total) };
    if (old) Object.assign(old, order); else s.orders.unshift(order);
    s.order_items = s.order_items.filter(i => i.order_id !== order.id);
    for (const item of payload.items as XmlItem[]) {
      let p = s.products.find(p => p.sku === item.sku);
      if (!p) {
        if (s.product_barcodes.some(b => b.code === item.sku)) throw new Error(`SKU ${item.sku} já é código de outro produto.`);
        p = { id: id(), sku: item.sku, description: item.description, ean: item.ean || null, unit: item.unit, location: '', stock: 0, min_stock: 0 };
        s.products.push(p);
      }
      addBarcode(p.id, item.ean);
      s.order_items.push({ id: id(), order_id: order.id, product_id: p.id, description: item.description, quantity: item.quantity, scanned: 0 });
    }
    result.message = 'NF-e importada. Produtos novos começam com estoque zero.';
    return save();
  }
  const o = s.orders.find(o => o.id === payload.order_id);
  if (!o) throw new Error('Pedido não encontrado.');
  const items = s.order_items.filter(i => i.order_id === o.id);
  if (action === 'start') {
    if (!['awaiting', 'checking'].includes(o.status)) throw new Error('Pedido indisponível para conferência.');
    o.status = 'checking'; o.locked_by = 'demo-user'; o.started_at ||= now();
    result.message = 'Conferência iniciada.';
    return save();
  }
  if (action === 'unlock') {
    if (!['checking', 'divergence'].includes(o.status)) throw new Error('Pedido não precisa de desbloqueio.');
    o.status = 'awaiting'; o.locked_by = null;
    return save();
  }
  if (o.status !== 'checking' || o.locked_by !== 'demo-user') throw new Error('Inicie a conferência antes de continuar.');
  if (action === 'scan') {
    const code = String(payload.code || '').trim();
    const p = s.products.find(p => p.sku === code || s.product_barcodes.some(b => b.product_id === p.id && b.code === code));
    const item = items.find(i => i.product_id === p?.id);
    const reason = !p ? 'unknown' : !item ? 'not_in_order' : item.scanned >= item.quantity ? 'exceeded' : 'success';
    s.events.push({ order_id: o.id, item_id: item?.id || null, code, result: reason, undone: false, created_at: now() });
    if (reason === 'success' && item) item.scanned++;
    result = { ok: reason === 'success', message: reason === 'success' ? `+1 • ${item!.description}` : reason === 'exceeded' ? 'QUANTIDADE EXCEDIDA' : reason === 'unknown' ? 'CÓDIGO NÃO CADASTRADO' : 'ITEM NÃO PERTENCE A ESTE PEDIDO' };
  } else if (action === 'undo') {
    const event = [...s.events].reverse().find(e => e.order_id === o.id && e.result === 'success' && !e.undone);
    const item = items.find(i => i.id === event?.item_id);
    if (!event || !item) throw new Error('Não há bipe para desfazer.');
    event.undone = true; item.scanned--;
    result.message = 'Último bipe desfeito.';
  } else if (action === 'pause' || action === 'divergence') {
    if (action === 'divergence' && !String(payload.reason || '').trim()) throw new Error('Descreva a divergência.');
    o.status = action === 'pause' ? 'awaiting' : 'divergence'; o.locked_by = null;
    s.events.push({ order_id: o.id, item_id: null, code: String(payload.reason || ''), result: action, undone: false, created_at: now() });
    result.message = action === 'pause' ? 'Conferência pausada; quantidades preservadas.' : 'Divergência registrada.';
  } else if (action === 'finish') {
    if (!items.length || items.some(i => i.scanned !== i.quantity)) throw new Error('Bipe todas as unidades antes de finalizar.');
    for (const item of items) movement(item.product_id, -item.quantity, `Pedido ${o.number}`, 'saida_pedido');
    o.status = 'checked'; o.finished_at = now(); o.checked_by_name = 'Operador demonstração'; o.locked_by = null;
    o.duration_seconds = Math.round((Date.now() - new Date(o.started_at!).getTime()) / 1000);
    result.message = 'PEDIDO CONFERIDO • estoque atualizado';
  } else throw new Error('Operação desconhecida.');
  return save();
}
