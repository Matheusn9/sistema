import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { encodeCode128 } from '@/lib/code128';
import { dateTime, type Order, type Item } from '@/lib/model';

interface Props {
  order: Order;
  items: Item[];
  demo: boolean;
  onClose: () => void;
}

export function OrderLabel({ order, items, demo, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const identifier = order.invoice_key || order.number;
  let barcode: ReturnType<typeof encodeCode128> | null = null;
  let error = '';
  try { barcode = encodeCode128(identifier); }
  catch (cause) { error = cause instanceof Error ? cause.message : 'Identificador inválido.'; }
  const printable = barcode !== null && (order.status === 'checked' || order.status === 'shipped');

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const controls = dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [onClose]);

  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 sm:p-8">
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="label-title" className="w-full max-w-xl space-y-5 rounded-2xl border border-border bg-background p-5 text-foreground shadow-xl">
      <div className="flex items-center justify-between gap-3"><h2 id="label-title" className="text-xl font-bold">Etiqueta interna de expedição</h2><Button ref={closeRef} variant="secondary" onClick={onClose}>Fechar</Button></div>
      <p className="text-sm text-muted-foreground">Papel 100 × 150 mm, escala 100%, sem cabeçalhos ou rodapés do navegador. Não é uma etiqueta de postagem. A impressão não registra despacho nem altera estoque.</p>
      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 font-semibold text-red-900">{error}</p>}
      <article id="wms-print-label" className="mx-auto flex min-h-[500px] w-full max-w-[378px] flex-col gap-4 border-2 border-black bg-white p-5 text-black">
        <div className="border-b-2 border-black pb-3"><p className="text-xs font-bold uppercase tracking-widest">{demo ? 'DEMONSTRAÇÃO • SEM VALIDADE LOGÍSTICA' : 'WMS • IDENTIFICAÇÃO INTERNA'}</p><h3 className="mt-2 break-words text-3xl font-black">Pedido #{order.number}</h3><p className="mt-1 text-lg font-bold">NF {order.invoice_number || 'Não informada'}</p></div>
        <div><p className="text-xs font-bold uppercase">Destinatário</p><p className="break-words text-xl font-bold">{order.customer_name}</p></div>
        <div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs font-bold uppercase">Canal</p><p className="break-words">{order.channel || 'Não informado'}</p></div><div><p className="text-xs font-bold uppercase">Transportadora</p><p className="break-words">{order.carrier || 'Não informada'}</p></div></div>
        {order.tracking_code && <div><p className="text-xs font-bold uppercase">Rastreio informado</p><p className="break-all font-mono text-sm">{order.tracking_code}</p></div>}
        <div className="border-y border-black py-3 text-sm"><p className="text-lg font-black">CONFERIDO • {items.reduce((sum, item) => sum + item.quantity, 0)} unidades</p><p className="break-words">{order.checked_by_name || 'Conferente'} · {dateTime(order.finished_at)}</p></div>
        {barcode && <div className="mt-auto space-y-2 pt-3"><svg role="img" aria-label={`Código de barras: ${identifier}`} viewBox={`0 0 ${barcode.width} 70`} preserveAspectRatio="none" className="h-20 w-full bg-white" shapeRendering="crispEdges"><rect width={barcode.width} height="70" fill="white" />{barcode.bars.map(bar => <rect key={bar.x} x={bar.x} y="0" width={bar.width} height="70" fill="black" />)}</svg><p className="break-all text-center font-mono text-xs">{identifier}</p><p className="text-center text-xs">Bipe na busca de pedidos para consultar a conferência.</p></div>}
      </article>
      <Button className="w-full" disabled={!printable} onClick={() => window.print()}>Imprimir etiqueta / salvar PDF</Button>
      <p className="text-xs text-muted-foreground">Imprima uma amostra e valide a leitura no equipamento da bancada. Reimprimir não cria um novo volume e não confirma entrega à transportadora.</p>
    </div>
    <style>{`@media print {
      @page { size: 100mm 150mm; margin: 5mm; }
      body { margin: 0 !important; overflow: visible !important; }
      body * { visibility: hidden !important; }
      #wms-print-label, #wms-print-label * { visibility: visible !important; }
      #wms-print-label { position: fixed !important; top: 0 !important; left: 0 !important; width: 90mm !important; max-width: none !important; min-height: 130mm !important; margin: 0 !important; padding: 4mm !important; box-sizing: border-box !important; break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    }`}</style>
  </div>;
}
