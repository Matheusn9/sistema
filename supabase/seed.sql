-- Somente para desenvolvimento/homologação, após aplicar a migration.
-- Dados fictícios. Nunca executar automaticamente em produção.
begin;
insert into public.products(id,sku,description,ean,location,stock,min_stock) values
('10000000-0000-4000-8000-000000000001','LAPIS-HB','Lápis preto HB • exemplo','7891000000015','A / 01 / 01',50,10),
('10000000-0000-4000-8000-000000000002','CADERNO-80','Caderno 80 folhas • exemplo','7891000000022','A / 02 / 01',30,5)
on conflict(id) do nothing;
insert into public.product_barcodes(code,product_id) values
('7891000000015','10000000-0000-4000-8000-000000000001'),
('7891000000022','10000000-0000-4000-8000-000000000002') on conflict(code) do nothing;
insert into public.stock_movements(id,product_id,kind,quantity,balance_before,balance_after,reason) values
('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','entrada',50,0,50,'Seed de homologação'),
('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','entrada',30,0,30,'Seed de homologação') on conflict(id) do nothing;
insert into public.orders(id,number,invoice_number,invoice_key,customer_name,channel,carrier,total) values
('20000000-0000-4000-8000-000000000001','1042','3512',repeat('1',44),'Mariana Silva • exemplo','Site • exemplo','Correios',39.90),
('20000000-0000-4000-8000-000000000002','1043','3513',repeat('2',44),'João Santos • exemplo','Marketplace • exemplo','Transportadora',9.90)
on conflict(id) do nothing;
insert into public.order_items(id,order_id,product_id,description,quantity) values
('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Lápis preto HB',5),
('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Caderno 80 folhas',2),
('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Lápis preto HB',3)
on conflict(id) do nothing;
commit;
