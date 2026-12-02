import type { Payload } from './model';

export interface XmlItem { sku: string; description: string; ean: string; quantity: number; unit: string }
const node = (parent: Element | Document, name: string) => parent.getElementsByTagNameNS('*', name)[0];
const text = (parent: Element | Document | undefined, name: string) => parent ? node(parent, name)?.textContent?.trim() || '' : '';

export async function parseInvoice(file: File): Promise<Payload> {
  if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name}: limite de 5 MB por XML.`);
  const source = await file.text();
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error('XML com DTD ou entidades externas não é permitido.');
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`${file.name}: XML inválido.`);
  const invoices = doc.getElementsByTagNameNS('*', 'infNFe');
  if (invoices.length !== 1) throw new Error('Cada arquivo deve conter exatamente uma NF-e.');
  const invoice = invoices[0];
  const key = (invoice.getAttribute('Id') || '').replace(/^NFe/, '');
  if (!/^\d{44}$/.test(key)) throw new Error('Chave da NF-e ausente ou inválida.');
  const ide = node(invoice, 'ide');
  const customer = node(invoice, 'dest');
  const address = customer && node(customer, 'enderDest');
  const grouped = new Map<string, XmlItem>();
  for (const det of Array.from(invoice.getElementsByTagNameNS('*', 'det'))) {
    const prod = node(det, 'prod');
    if (!prod) throw new Error('Item sem dados de produto.');
    const sku = text(prod, 'cProd');
    const description = text(prod, 'xProd');
    const quantity = Number(text(prod, 'qCom'));
    if (!sku || !description || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000) throw new Error(`Quantidade ou produto inválido no SKU ${sku || '(vazio)'}. Esta etapa aceita apenas unidades inteiras.`);
    const rawEan = text(prod, 'cEAN');
    const ean = /^\d{8,14}$/.test(rawEan) ? rawEan : '';
    const previous = grouped.get(sku);
    if (previous && previous.ean !== ean) throw new Error(`O SKU ${sku} tem códigos diferentes no mesmo XML.`);
    grouped.set(sku, { sku, description, ean, unit: text(prod, 'uCom') || 'UN', quantity: quantity + (previous?.quantity || 0) });
  }
  if (!grouped.size) throw new Error('NF-e sem itens.');
  const number = text(ide, 'nNF');
  const date = (text(ide, 'dhEmi') || text(ide, 'dEmi')).slice(0, 10);
  if (!number || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !text(customer, 'xNome')) throw new Error('NF-e sem número, data ou destinatário.');
  return {
    number, invoice_number: number, invoice_series: text(ide, 'serie'), invoice_key: key, order_date: date,
    customer_name: text(customer, 'xNome'), customer_document: text(customer, 'CPF') || text(customer, 'CNPJ'),
    customer_email: text(customer, 'email'), customer_phone: text(address, 'fone'),
    customer_address: { street: text(address, 'xLgr'), number: text(address, 'nro'), complement: text(address, 'xCpl'), district: text(address, 'xBairro'), city: text(address, 'xMun'), state: text(address, 'UF'), postal_code: text(address, 'CEP') },
    carrier: text(node(invoice, 'transporta'), 'xNome') || 'Não informada', channel: 'XML NF-e',
    total: Number(text(node(invoice, 'ICMSTot'), 'vNF') || 0), observations: text(node(invoice, 'infAdic'), 'infCpl'),
    items: Array.from(grouped.values()),
  };
}
