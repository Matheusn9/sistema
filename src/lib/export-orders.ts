import { dateTime, statusLabels, today, type Item, type Order } from './model';

function cell(value: string | number): string {
  const raw = String(value);
  // Impede que campos externos sejam interpretados como fórmulas de planilha.
  const safe = /^[\s]*[=+@\-\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportOrders(orders: Order[], items: Item[]): void {
  const totals = new Map<string, { expected: number; scanned: number }>();
  for (const item of items) {
    const total = totals.get(item.order_id) || { expected: 0, scanned: 0 };
    total.expected += item.quantity;
    total.scanned += item.scanned;
    totals.set(item.order_id, total);
  }
  const rows: (string | number)[][] = [
    ['Pedido', 'Nota fiscal', 'Chave NF-e', 'Data de emissão', 'Cliente', 'Canal', 'Transportadora', 'Rastreio', 'Status', 'Unidades esperadas', 'Unidades bipadas', 'Valor total (R$)', 'Conferente', 'Início (São Paulo)', 'Conclusão (São Paulo)', 'Duração (segundos)'],
    ...orders.map(order => {
      const total = totals.get(order.id);
      return [order.number, order.invoice_number, order.invoice_key ? `'${order.invoice_key}` : '', order.order_date, order.customer_name, order.channel, order.carrier, order.tracking_code, statusLabels[order.status], total?.expected || 0, total?.scanned || 0, order.total.toFixed(2).replace('.', ','), order.checked_by_name || '', dateTime(order.started_at), dateTime(order.finished_at), order.duration_seconds ?? ''];
    }),
  ];
  const source = '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([source], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `expedicao-pedidos-${today()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
