# WMS — base operacional e continuação

## Continuação: parte 1 de 3

Adicionados nesta continuação:

- Etiqueta interna de identificação 100 × 150 mm, disponível nos detalhes de pedidos conferidos e despachados. Inclui pedido, nota, destinatário, canal, transportadora, rastreio quando informado, unidades e conferente.
- Code128 com checksum, quiet zones e compactação de identificadores numéricos pares pelo conjunto C. Usa a chave NF-e quando disponível, senão o número do pedido. O código pode ser lido na busca existente.
- Pré-visualização, impressão pelo navegador e opção de salvar PDF no diálogo de impressão. Imprimir ou reimprimir não altera status, estoque ou número de volumes. Não há confirmação automática de impressão física.
- Exportação CSV dos pedidos da aba e filtros atuais, disponível para supervisor/admin, com UTF-8 BOM, separador ponto e vírgula e proteção contra fórmulas em campos externos. Chaves NF-e recebem apóstrofo para preservar seus 44 dígitos em planilhas.
- Declaração dos tipos de ambiente do Vite.

As etiquetas são internas, não etiquetas de postagem. No modo demonstração isso aparece também na impressão. Identificadores incompatíveis com Code128 bloqueiam o botão de impressão em vez de gerar código incorreto.

A ausência de src/routeTree.gen.ts na lista de arquivos versionados não comprova erro de build: vite.config.ts já inclui o plugin gerador do TanStack. O arquivo deve ser produzido automaticamente em dev/build e não deve ser escrito manualmente.

### Continuação operacional: parte 1 de 3

Esta continuação acrescenta recursos completos no ambiente compartilhado, sem simular integração com transportadoras ou ERP:

- Despacho manual nos detalhes de pedidos conferidos, restrito a supervisor/admin. Exige transportadora e confirmação de entrega física; rastreio é opcional. Atualiza status, transportadora, rastreio e updated_at, sem uma segunda baixa de estoque. Repetir os mesmos dados de um despacho já registrado não duplica a operação; dados diferentes são recusados após despacho.
- Histórico de conferência com as 100 ocorrências mais recentes de cada categoria: sessões, leituras/desfazimentos e divergências. Conferentes veem apenas os registros permitidos pela RLS existente; gestores podem consultar todos os operadores. A consulta de novos bipes é manual pelo botão Atualizar histórico.
- Abertura dos detalhes de pedidos divergentes e cancelados sem iniciar conferência. A liberação de divergências continua na lista, restrita a gestores.
- Módulo Usuários para administradores, com paginação de 25 perfis e alteração de papel de contas existentes. Não permite alterar o próprio acesso, preserva ao menos um administrador e recusa sobrescrita quando o papel foi alterado desde a leitura. Não cria senhas nem consulta credenciais.

Aplique, pelo fluxo administrativo de migrations e após revisão, 20260302000000_wms_operations.sql depois da migration principal. Não há evidência de execução de migrations, build ou testes nesta entrega. As novas telas compartilhadas usam as tabelas e colunas declaradas no SQL versionado; isso não comprova o esquema aplicado.

O despacho é um registro manual, sem emissão de frete, notificação, confirmação de entrega ao destinatário ou sincronização. Não há campo dedicado de autor/data de despacho nem histórico de mudanças de papéis nesta etapa; updated_at não deve ser apresentado como comprovante de transporte. O histórico exibido é o da conferência.

A mudança de papel é aplicada às validações do servidor; não revoga a sessão. Os menus são atualizados ao sair e entrar novamente. Usuários não permite bloquear, excluir ou convidar contas. O primeiro administrador continua sendo promovido pelo procedimento administrativo descrito abaixo. Demonstração local não apresenta estes novos módulos compartilhados nem gera registros fictícios para eles.

### Trabalho restante

Parte 2: integração Bling v3 com OAuth e tokens protegidos, Edge Functions, filas/retry, importação e sincronização, configurações de estoque mestre e etiquetas reais da transportadora. O despacho manual não substitui esta integração.

Parte 3: edição de produtos, recebimento por bipagem, inventário e estornos, Storage e fotos, auditoria ampliada de transporte e administração, notificações, relatórios e paginação operacional dos pedidos e catálogo. Esses recursos ainda não estão implementados. A paginação de perfis não remove os limites de carga existentes em loadStore.

A configuração existente continua necessária para o ambiente compartilhado. Esta continuação não modifica o SQL nem pressupõe migrations aplicadas. Não houve execução de build ou testes. Antes de produção, validar também a leitura das etiquetas na impressora e leitor usados na bancada, a impressão de uma única página, o fechamento do diálogo por Escape, a navegação por teclado e a abertura dos CSV em planilhas sem execução de fórmulas.

O repositório originalmente continha somente um README de campanha. A aplicação adicionada usa React, TypeScript, Vite, TanStack Router e Tailwind. O README original foi preservado.

## Entregas e limites

1. Esta entrega: base executável, modo de demonstração, Auth Supabase, roles, produtos, códigos alternativos no cadastro, Expedição, importação de XML, bipagem unitária, pausa, desfazer, divergência textual, liberação por supervisor, baixa transacional e consulta básica de movimentações.
2. Disponíveis na continuação: etiqueta interna Code128 com impressão e CSV de pedidos filtrados. Ainda pendentes: etiquetas de transportadora/QR, editor de modelos, inventário completo, recebimento por bipagem, estornos, demais exportações CSV, edição de produtos, fotos e políticas do Storage, zerar item com auditoria, vincular código durante conferência, lote permitido por perfil e configurações de finalização.
3. Integração: ErpConnector, Bling v3, OAuth, secrets, fila/retry, importação de produtos, cron, webhook validado, logs, situações configuráveis e fonte da verdade do estoque.
4. Disponíveis nesta continuação: registro manual de rastreio/despacho, consulta de histórico de conferência e administração de papéis pela interface. Permanecem pendentes notificações, acompanhamento de entregas, templates, relatórios avançados e gestão do ciclo de vida das contas.

Não existem chamadas Bling nem mensagens simuladas apresentadas como enviadas. As páginas das etapas futuras não foram adicionadas como botões sem função.

## Executar a aplicação

- Instale as dependências com `npm install`.
- Execute `npm run dev`.
- Para gerar a aplicação e verificar tipos: `npm run build`.
- O plugin do TanStack gera `src/routeTree.gen.ts` durante dev/build; esse arquivo não é editado manualmente.
- Nenhum destes comandos foi executado como parte desta entrega.

Sem as duas variáveis Supabase, a aplicação abre a demonstração local. Ela usa localStorage, mostra uma faixa explícita e não oferece garantias multiusuário. Use apenas dados fictícios; XML importado na demonstração permanece no navegador. Restaurar exemplos apaga os dados locais desse modo. O tempo da demonstração é o intervalo desde o início; no backend é a soma das sessões, sem pausas.

## Preparar Supabase

A migration é uma proposta versionada para um projeto novo. Não pressupõe um banco aplicado e não deve ser executada sobre tabelas existentes com os mesmos nomes sem revisão.

1. Aplique `supabase/migrations/20260301000000_wms_core.sql` pelo fluxo de migrations do projeto ou pelo editor SQL do Supabase.
2. Configure `.env` usando `.env.example`, com URL e chave pública/anon do projeto. Jamais use `service_role`, Client Secret do Bling ou tokens de provedores em variáveis VITE.
3. Configure a URL do site e URLs de redirecionamento permitidas em Supabase Auth. O cadastro usa `signUp`; login usa `signInWithPassword`; saída usa `signOut`; a sessão usa `getSession` e `onAuthStateChange`.
4. Crie a primeira conta pela aplicação e confirme o e-mail quando exigido. O trigger cria o perfil como `conferente`, ignorando qualquer role enviada nos metadados.
5. No editor SQL administrativo, promova uma conta real:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'EMAIL_REAL_DO_ADMIN');
```

Para supervisores, use `supervisor`. Para remover privilégios, use `conferente`. A interface recarrega a role na próxima sessão; permissões de escrita são verificadas em cada RPC, independentemente da interface.

6. Em homologação, execute opcionalmente `supabase/seed.sql`. Não cria senhas nem contas. Não é aplicado automaticamente e não deve alimentar produção.
7. Para hospedagem estática, mantenha fallback de rotas para `index.html`.

## Fluxos disponíveis

- Bipe `1042`, `3512` ou a chave fictícia de 44 dígitos `1` para abrir o primeiro exemplo. Busca exata consulta os pedidos carregados independentemente dos filtros; códigos ambíguos nunca abrem um pedido arbitrário.
- Bipe `7891000000015` cinco vezes e `7891000000022` duas vezes. Também são aceitos `LAPIS-HB` e `CADERNO-80`.
- Uma sexta unidade de lápis deve ser recusada; código desconhecido e produto fora do pedido geram alerta e evento persistido no backend.
- A confirmação é explícita: botão ou F9. Depois da conclusão, o botão Imprimir etiqueta interna abre a pré-visualização. A impressão é manual e não constitui despacho ou emissão de etiqueta de transportadora.
- F2 foca leitor, F4 desfaz o último bipe da sessão ativa, F8 pausa preservando quantidades. O foco retorna após leituras e cliques no fundo da bancada, sem impedir o acesso aos botões.
- Leituras são enfileiradas no navegador e processadas individualmente. Sem conexão não há confirmação otimista nem bipagem offline. Após erro de rede, confira o contador antes de repetir a leitura, pois uma resposta pode se perder depois de o servidor confirmar a transação.
- Supervisor/admin podem liberar um pedido travado ou com divergência; a sessão anterior é encerrada e o operador antigo não consegue continuar escrevendo.
- Produtos novos de XML iniciam com saldo zero. Um supervisor registra a entrada em Estoque antes da finalização.
- O ajuste de saldo exige motivo e sempre gera movimentação. Estoque negativo é bloqueado. Cancelamento com estorno e seleção de estoque mestre ainda não estão disponíveis.

## XML

Até 20 arquivos por seleção, 5 MB por arquivo, uma NF-e por arquivo. Lê produtos, EAN, quantidade, unidade, destinatário, documento, contato, endereço, emissão, número/série, chave, transportadora, valor total e observações. O número da NF é usado como identificador inicial do pedido quando não há ERP.

Rejeita XML inválido, DTD/entidades, chave fora do formato de 44 dígitos, itens sem identificação e quantidades não inteiras. Não verifica assinatura digital ou autorização fiscal: a importação é operacional, não substitui validação na SEFAZ. Itens repetidos pelo mesmo SKU são agrupados quando os códigos coincidem.

A chave é única. Reimportar só atualiza pedido aguardando sem unidades já bipadas. Pedido em conferência, divergente ou concluído não é sobrescrito. Arquivo com conflito de cadastro é revertido inteiro; outros arquivos da seleção podem ser importados e têm resultado individual informado.

## Garantias do backend proposto

- RLS habilitada em todas as tabelas desta migration.
- Sem escrita direta para anon/authenticated; alterações operacionais passam por `wms_command`, despacho por `wms_dispatch` e mudanças de papéis por `wms_set_role`. Todas validam a sessão e as permissões no servidor.
- Auth e role são obtidos da sessão, nunca do payload.
- Lock de linha do pedido serializa bipagem, desfazer, pausa, liberação e finalização.
- Uma sessão ativa por pedido, com conferente e início/fim.
- Finalização valida quantidades no servidor e bloqueia produtos em ordem determinística.
- Estoque, kardex, encerramento e status são atualizados numa única transação; falha em qualquer produto reverte tudo.
- Índice único impede duas saídas por produto/pedido; repetir finalização após conclusão é recusado, sem nova baixa.
- EAN/alias não pode colidir com SKU ou alias de outro produto através da RPC.
- Erros de leitura são retornos normais da função para que o evento de tentativa não seja perdido por rollback.
- Realtime publica pedidos, itens e produtos; há atualização periódica como apoio. Os cadastros complementares são recarregados junto com os pedidos.

A aplicação inicial é limitada a menos de 500 pedidos e menos de 1.000 produtos, códigos e itens carregados. Ao atingir um limite, bloqueia a visão operacional em vez de apresentar itens incompletos. Paginação e busca exata server-side precisam ser adicionadas antes de aumentar o volume ou implantar numa operação de grande porte. O kardex mostra as 200 movimentações mais recentes.

## Roteiro de validação pendente

Nenhum build, teste automatizado ou SQL foi executado nesta entrega. Antes de produção, validar:

- Compilação e geração de rotas.
- Cadastro, confirmação de e-mail, login, logout e promoção administrativa.
- Dois usuários tentando reservar o mesmo pedido.
- Conferente tentando chamar diretamente ações administrativas e escrever nas tabelas.
- Bipectagem excedente, código desconhecido, código de outro pedido e desfazer.
- Finalizações concorrentes de pedidos que compartilham um produto.
- Saldo insuficiente no último produto: nenhum saldo anterior deve permanecer alterado.
- Repetição de finalização: não pode duplicar movimentações.
- XML duplicado, namespace, XML inválido e SKU/EAN conflitantes.
- Realtime em duas sessões e perda de conexão durante um bipe.
- Leitor físico, som, foco, tablet, atalhos e acessibilidade.
- Aplicação sequencial das duas migrations em homologação.
- Despacho recusado para conferentes e pedidos não conferidos, inclusive via RPC direta.
- Dois gestores despachando o mesmo pedido: apenas uma transição e nenhuma movimentação adicional de estoque.
- Repetição do despacho com dados iguais após perda da resposta; rejeição de alteração de dados em pedido já despachado.
- Histórico com leituras recusadas, desfazimentos, sessões pausadas e divergências resolvidas; RLS de conferente versus gestor.
- Administração de papéis recusada para supervisor/conferente, alteração do próprio acesso bloqueada e conflito de edição detectado.
- Paginação dos perfis, atualização de menus após novo login e negação de escritas administrativas após rebaixamento do papel.
