# PROJECT_REQUIREMENTS.md — Especificação Funcional do CRM

## 1. Objetivo geral

Evoluir a implementação atual do WACRM para uma plataforma integrada de:

CRM  
+  
WHATSAPP  
+  
TRACKING WEB  
+  
ATRIBUIÇÃO  
+  
GOOGLE ADS  
+  
META ADS  
+  
N8N  
+  
IA  
+  
AUTOMAÇÃO  
+  
VENDAS  
+  
ANALYTICS  
+  
DASHBOARDS

O objetivo comercial principal é reconstruir a jornada:

ANÚNCIO  
→ CLIQUE  
→ SITE  
→ SESSÃO  
→ PÁGINAS VISITADAS  
→ CLIQUE NO WHATSAPP  
→ CONVERSA  
→ LEAD  
→ QUALIFICAÇÃO  
→ OPORTUNIDADE  
→ AGENDAMENTO  
→ NEGOCIAÇÃO  
→ CONTRATO  
→ VENDA  
→ RECEITA

Uma das funções mais importantes do CRM será responder:

> QUAL ORIGEM, CAMPANHA E ANÚNCIO GERARAM CONTRATOS E RECEITA?

Não otimizar o sistema apenas para cliques, mensagens ou quantidade de Leads.

---

# 2. Auditoria inicial obrigatória

Antes de programar novas funcionalidades:

- identificar framework e versão;
- package manager;
- dependências;
- estrutura de pastas;
- rotas;
- APIs;
- componentes;
- design system;
- services;
- repositories;
- hooks;
- providers;
- webhooks;
- integrações;
- banco;
- migrations;
- RLS;
- storage;
- cron/jobs;
- workers;
- Edge Functions;
- autenticação;
- autorização;
- members/users;
- testes;
- env vars;
- integrações WhatsApp;
- integrações n8n;
- API pública existente;
- contatos;
- conversas;
- mensagens;
- pipelines;
- deals;
- tags;
- custom fields;
- automations;
- analytics;
- dashboards.

Criar:

- `docs/WACRM_AUDIT.md`
- `docs/DATABASE_AUDIT.md`
- `docs/WACRM_REUSE_MAP.md`
- `docs/INTEGRATION_AUDIT.md`
- `docs/ARCHITECTURE_PROPOSAL.md`
- `docs/PROJECT_PLAN.md`

O `WACRM_REUSE_MAP.md` deve classificar cada grande área como:

- REUTILIZAR;
- ESTENDER;
- REFATORAR;
- CRIAR.

Não parar o trabalho depois da auditoria se for possível continuar com segurança.

---

# 3. Tracking web

Criar ou estender tracking próprio integrado ao CRM.

Fluxo:

VISITANTE  
→ SITE  
→ TRACKING  
→ CLIQUE WHATSAPP  
→ MENSAGEM  
→ CRM  
→ LEAD  
→ CONVERSÃO

Antes de criar `tracking.js`, procurar se já existe mecanismo equivalente.

O tracking deverá considerar:

- `tracking_id`;
- `session_id`;
- `visitor_id` apenas se necessário;
- page views;
- landing page;
- first page;
- current page;
- WhatsApp click page;
- first touch;
- last touch;
- page view history quando útil.

Evitar criar múltiplos visitantes porque uma mesma pessoa navegou por várias páginas.

Relacionamento conceitual:

VISITOR  
→ SESSION  
→ PAGE VIEWS  
→ WHATSAPP CLICK  
→ CONVERSATION  
→ CONTACT/LEAD  
→ DEAL  
→ CONVERSION

Adequar essa modelagem ao banco existente.

---

# 4. Dados de página e marketing

Capturar quando existirem:

## Página

- tracking_id;
- session_id;
- título;
- URL completa;
- URL sem parâmetros;
- pathname;
- domínio;
- referrer;
- data/hora da visita;
- data/hora do clique no WhatsApp.

## UTMs

- utm_source
- utm_medium
- utm_campaign
- utm_content
- utm_term
- utm_id

## Click IDs

- gclid
- gbraid
- wbraid
- fbclid
- msclkid
- ttclid
- twclid
- dclid
- li_fat_id

Adicionar outros identificadores relevantes apenas quando realmente disponíveis.

Nunca inventar valores.

---

# 5. First Touch e Last Touch

Preservar atribuição inicial mesmo quando o usuário navega por várias páginas.

## First Touch

- source;
- medium;
- campaign;
- UTMs;
- click IDs;
- landing page;
- timestamp.

## Last Touch

- source;
- campaign;
- UTMs atuais;
- click IDs atuais;
- última página;
- página do clique no WhatsApp;
- timestamp.

Avaliar também:

- lead_creation_touch;
- whatsapp_touch;
- deal_creation_touch;
- conversion_touch.

Preparar a arquitetura para modelos futuros de atribuição, sem implementar complexidade desnecessária inicialmente.

---

# 6. Tracking ID no WhatsApp

É necessário associar com alta confiabilidade a visita do site à mensagem recebida no WhatsApp.

Exemplo conceitual:

`Olá, gostaria de falar com um advogado. [ref:X7K92ABC]`

O identificador deve ser:

- aleatório;
- difícil de adivinhar;
- curto quando possível;
- validável;
- confiável.

Analisar alternativas:

- código visível curto;
- parâmetro;
- codificação;
- outros métodos robustos.

Não utilizar cegamente caracteres Unicode invisíveis ou zero-width.

Verificar compatibilidade com:

- WhatsApp Web;
- WhatsApp Android;
- WhatsApp iOS;
- Meta Cloud API;
- Z-API;
- Evolution API;
- webhooks.

Prioridade:

CONFIABILIDADE > INVISIBILIDADE.

---

# 7. Performance do tracking

O tracking não deve deixar o site perceptivelmente lento.

Preferir quando apropriado:

- async;
- sendBeacon;
- fetch com keepalive;
- processamento assíncrono.

Se o webhook estiver indisponível:

> o botão do WhatsApp PRECISA continuar funcionando.

---

# 8. Dispositivo e navegador

Capturar apenas informações tecnicamente disponíveis e adequadas a analytics:

- user agent;
- navegador;
- versão;
- sistema operacional;
- versão aproximada quando possível;
- device type;
- screen width;
- screen height;
- devicePixelRatio;
- orientação;
- idioma;
- idiomas configurados;
- timezone;
- platform;
- deviceMemory quando disponível;
- hardwareConcurrency;
- touch support;
- User-Agent Client Hints;
- Network Information API quando disponível.

Utilizar feature detection.

Não inventar propriedades.

Evitar fingerprinting agressivo.

Classificação preferencial:

- mobile;
- tablet;
- desktop;
- unknown.

Não usar somente largura de tela.

---

# 9. Rede

Quando disponível e permitido:

- effectiveType;
- downlink;
- RTT;
- saveData;
- outras informações confiáveis da Network Information API.

Deixar claro quando a informação é aproximada ou indisponível.

---

# 10. IP e localização

Preferir obter IP no backend.

Considerar:

- Cloudflare;
- proxy;
- CDN;
- reverse proxy.

Avaliar headers:

- CF-Connecting-IP;
- X-Forwarded-For;
- X-Real-IP.

Não confiar indiscriminadamente em headers fornecidos pelo cliente.

Não solicitar GPS somente para tracking.

Localização aproximada por IP poderá ser utilizada quando apropriado.

---

# 11. LGPD e privacidade

Objetivo:

ATRIBUIÇÃO DE MARKETING, não fingerprinting oculto.

Separar:

1. dados técnicos comuns;
2. dados que podem exigir consentimento;
3. dados invasivos;
4. dados que não devem ser coletados;
5. dados com retenção limitada.

Criar/atualizar:

`docs/PRIVACY_AND_LGPD.md`

Considerar:

- minimização;
- retenção;
- anonimização;
- exportação;
- exclusão;
- consentimento;
- controle de acesso.

---

# 12. WhatsApp Providers

O CRM não deve ficar acoplado a um único provider.

Criar ou estender abstração compatível com a arquitetura atual.

Providers desejados:

- Meta Cloud API;
- Evolution API;
- Z-API.

Interface conceitual:

- sendText()
- sendMedia()
- sendTemplate()
- sendReaction()
- markAsRead()
- getMedia()
- parseWebhook()
- normalizeMessage()

Cada provider deve manter sua implementação específica isolada.

Suportar múltiplos números.

Cada conexão pode possuir:

- connection_id;
- nome;
- número;
- provider;
- status;
- configuração;
- WABA ID quando aplicável;
- Phone Number ID quando aplicável;
- webhook;
- credenciais protegidas;
- última sincronização;
- health/status.

---

# 13. Central de conversas

Evoluir a central existente.

Layout conceitual:

LISTA DE CONVERSAS  
|  
CONVERSA  
|  
DADOS DO LEAD

Exibir quando disponível:

- nome;
- telefone;
- responsável;
- equipe;
- tags;
- pipeline;
- etapa;
- origem;
- campanha;
- anúncio;
- landing page;
- tracking;
- campos personalizados;
- negócios;
- histórico;
- atividades.

Mensagens conforme capacidades reais dos providers:

- texto;
- imagem;
- áudio;
- vídeo;
- documento;
- reação;
- resposta citada;
- templates;
- enviado;
- entregue;
- lido;
- erro.

Registrar quando aplicável:

- provider_message_id;
- conversation_id;
- contact_id;
- sender_type;
- direction;
- timestamp;
- status;
- reply_to;
- media;
- metadata.

Possíveis `sender_type`:

- lead
- human
- ai
- automation
- system

---

# 14. IA via n8n

O agente principal de IA ficará no n8n.

Fluxo:

LEAD ENVIA MENSAGEM  
→ CRM RECEBE  
→ CRM SALVA MENSAGEM  
→ CRM DISPARA WEBHOOK  
→ N8N EXECUTA AGENTE  
→ N8N CONSULTA CRM/FERRAMENTAS  
→ N8N GERA RESPOSTA  
→ N8N CHAMA API DO CRM  
→ CRM REGISTRA COMO `sender_type=ai`  
→ CRM ENVIA VIA WHATSAPP PROVIDER

O CRM deve permanecer a fonte oficial do histórico.

---

# 15. Handoff IA/Humano

Estados conceituais:

- AI_ACTIVE
- HUMAN_ACTIVE
- AI_PAUSED
- WAITING_HUMAN
- CLOSED

Permitir:

- Assumir atendimento;
- Devolver para IA.

Quando humano assumir, a IA deve parar automaticamente.

Evitar IA e humano respondendo simultaneamente.

Usar mecanismo seguro compatível com a arquitetura existente:

- lock;
- lease;
- optimistic concurrency;
- version;
- idempotência;
- equivalente.

---

# 16. API pública

Todo recurso importante deve poder ser operado por API segura.

Antes de criar, analisar APIs existentes.

Preferência conceitual:

`/api/v1/`

Recursos desejados:

- contacts;
- conversations;
- conversation messages;
- messages;
- deals;
- pipelines;
- tags;
- custom fields;
- webhooks;
- analytics;
- attribution;
- campaigns;
- tracking;
- conversions;
- automations.

Recursos de segurança e operação:

- API Keys;
- scopes;
- rate limiting;
- logs;
- idempotência;
- paginação;
- versionamento;
- erros padronizados.

Gerar documentação OpenAPI/Swagger quando aplicável.

---

# 17. Webhooks

Criar/estender infraestrutura confiável.

Eventos possíveis:

- contact.created
- contact.updated
- conversation.created
- conversation.started
- message.received
- message.sent
- message.delivered
- message.read
- deal.created
- deal.stage_changed
- deal.won
- deal.lost
- tag.added
- custom_field.updated
- tracking.created
- whatsapp.clicked
- lead.qualified
- appointment.created
- proposal.sent
- contract.sent
- conversion.created
- conversion.updated

Considerar:

- assinatura HMAC;
- event_id;
- version;
- timestamp;
- retry;
- fila;
- logs;
- tentativas;
- dead-letter/reprocessamento.

---

# 18. n8n

O n8n deve conseguir:

- criar Leads/contatos;
- consultar;
- atualizar;
- consultar conversas;
- consultar mensagens;
- enviar mensagens;
- criar deals;
- mover deals;
- aplicar tags;
- remover tags;
- preencher custom fields;
- consultar tracking;
- consultar attribution;
- registrar conversões;
- executar automações;
- registrar análises de IA.

Criar/atualizar:

`docs/N8N_INTEGRATION.md`

Incluir exemplos de:

- HTTP Request;
- Webhook;
- autenticação;
- criação de Lead;
- atualização;
- movimentação no pipeline;
- consulta;
- envio de mensagem;
- tags;
- custom fields;
- registro de negócio;
- envio de conversão.

Se possível, gerar workflows n8n JSON importáveis.

---

# 19. Usuários, roles e permissões

Analisar primeiro:

- auth;
- members;
- users;
- roles;
- permissions;
- teams;
- RLS.

Não criar autenticação paralela.

Perfis desejados conceitualmente:

- OWNER
- ADMIN
- GESTOR
- SDR
- ATENDENTE
- VENDEDOR
- CLOSER
- MARKETING
- ANALISTA
- VISUALIZADOR

Preferir:

ROLE + PERMISSIONS

em vez de vários roles hardcoded.

Permitir novos perfis futuramente.

---

# 20. Permissões

## Contatos

- visualizar;
- criar;
- editar;
- excluir;
- exportar.

## Conversas

- visualizar;
- responder;
- assumir;
- transferir;
- ver próprias;
- ver equipe;
- ver todas;
- adicionar nota interna.

## Deals

- visualizar;
- criar;
- editar;
- mover;
- marcar ganho;
- marcar perdido;
- alterar valor;
- excluir.

## Pipelines

- visualizar;
- editar estrutura;
- criar;
- excluir.

## Marketing

- visualizar tracking;
- visualizar GCLID;
- visualizar CTWA;
- visualizar campanhas;
- visualizar investimento;
- visualizar ROAS;
- configurar Google;
- configurar Meta.

## Financeiro

- visualizar valores de contratos;
- receita;
- ticket médio;
- CAC;
- ROAS.

## Dashboards

- visualizar;
- exportar.

## Automações

- visualizar;
- criar;
- editar;
- ativar;
- desativar.

## Integrações

- visualizar;
- editar.

## Usuários

- convidar;
- editar;
- desativar;
- alterar função;
- alterar permissões.

## Administração

- configurações gerais;
- credenciais;
- API Keys;
- webhooks;
- backup;
- logs.

Permissões devem existir também no backend/API/banco, não apenas no frontend.

---

# 21. Escopo de visualização

Exemplos:

ATENDENTE  
→ próprias conversas.

GESTOR  
→ conversas da equipe.

ADMIN  
→ tudo.

SDR  
→ Leads atribuídos.

CLOSER  
→ oportunidades atribuídas.

MARKETING  
→ dados de campanhas e atribuição sem necessariamente acessar o conteúdo completo de todas as conversas.

---

# 22. Equipes

Equipes conceituais:

- SDR
- CLOSERS
- PREVIDENCIÁRIO
- FAMÍLIA
- CRIMINAL
- TRABALHISTA
- MARKETING

Um usuário pode pertencer a uma ou mais equipes se a arquitetura permitir.

Preparar para:

- distribuição;
- round robin;
- dashboards;
- metas;
- permissões;
- relatórios.

---

# 23. Administração de usuários

Tela:

CONFIGURAÇÕES  
→ USUÁRIOS

Mostrar:

- Nome
- Email
- Função
- Equipe
- Status
- Último acesso
- Data de criação

Permitir:

- convidar;
- alterar função;
- alterar equipe;
- ativar;
- desativar;
- revogar sessões;
- alterar permissões;
- visualizar atividade.

Não apagar histórico comercial se um usuário sair da empresa.

Preferir desativação/soft delete quando houver vínculo histórico.

---

# 24. Auditoria

Registrar ações importantes.

Exemplos:

- alteração do valor de deal;
- mudança de etapa;
- alteração de permissão;
- transferência de atendimento;
- alterações administrativas sensíveis.

Não duplicar audit log se já existir.

---

# 25. Pipelines e Kanban

Reutilizar o sistema existente.

Suportar:

- múltiplos pipelines;
- múltiplas etapas;
- drag-and-drop;
- cores;
- responsável;
- valor;
- probabilidade;
- datas;
- motivo de perda;
- tags;
- custom fields.

Registrar histórico de etapas.

Dados desejados:

- deal_id;
- stage_from;
- stage_to;
- changed_at;
- changed_by.

Permitir análises:

- tempo médio por etapa;
- mediana;
- P75;
- P90;
- tempo até fechamento;
- gargalos;
- conversão;
- velocity.

---

# 26. Custom Fields

Gerenciamento pela interface.

Entidades:

- Contato;
- Deal;
- Conversa;
- eventualmente Empresa.

Tipos:

- texto;
- texto longo;
- número;
- moeda;
- data;
- data/hora;
- boolean;
- select;
- multi-select;
- URL;
- telefone;
- email.

API e n8n devem manipular Custom Fields.

---

# 27. Tags

Permitir:

- criar;
- editar;
- excluir;
- escolher cor;
- filtrar;
- buscar;
- visualizar uso;
- aplicação manual;
- aplicação automática;
- aplicação via API/n8n;
- gatilho de automação.

Exemplos:

- Google Ads
- Meta Ads
- Orgânico
- Divórcio
- Pensão
- Previdenciário
- Lead Quente
- Lead Frio
- Consulta
- Contrato Enviado
- Cliente

---

# 28. Automações

Arquitetura conceitual:

TRIGGER  
→ CONDITION  
→ ACTION

## Triggers

- novo Lead;
- nova mensagem;
- primeira mensagem;
- palavra-chave;
- tag adicionada;
- campo alterado;
- deal criado;
- mudança de etapa;
- deal ganho;
- deal perdido;
- tempo sem resposta;
- horário;
- webhook;
- tracking event.

## Conditions

- campo;
- tag;
- origem;
- campanha;
- pipeline;
- etapa;
- responsável;
- valor;
- texto da mensagem;
- tempo;
- tracking;
- UTM;
- GCLID;
- CTWA CLID.

## Actions

- enviar mensagem;
- enviar template;
- adicionar tag;
- remover tag;
- alterar campo;
- mover deal;
- atribuir atendente;
- criar tarefa;
- criar deal;
- chamar webhook;
- HTTP Request;
- chamar n8n;
- aguardar;
- fechar conversa.

Registrar:

- logs;
- histórico;
- tentativas;
- erros;
- debug.

---

# 29. Chat interno

Chat interno deve ser separado das mensagens enviadas aos Leads.

Desejado:

- mensagens privadas;
- canais/grupos;
- @menções;
- notificações;
- respostas;
- threads quando fizer sentido;
- arquivos;
- links para contatos;
- links para deals;
- links para conversas.

Também permitir NOTA INTERNA dentro da conversa do Lead.

Nota interna NUNCA deve ser enviada ao WhatsApp.

Garantir isso no backend.

---

# 30. Google Ads — tracking

Capturar e preservar:

- gclid;
- gbraid;
- wbraid;
- UTMs.

Associar:

GCLID  
→ sessão  
→ Lead  
→ conversa  
→ deal  
→ contrato  
→ venda.

Nunca inventar relação entre GCLID e campanha.

---

# 31. Google Ads API

Criar integração desacoplada.

Antes de implementar, consultar documentação oficial atual quando houver acesso.

Avaliar capacidades atuais para:

- customer_id;
- campaign_id;
- campaign_name;
- ad_group_id;
- ad_group_name;
- ad_id;
- keyword;
- match_type;
- device;
- network;
- date;
- impressões;
- cliques;
- custo;
- conversões.

Não presumir que todo dado pode ser recuperado a partir de um GCLID.

---

# 32. Sincronização Google

Não consultar Google Ads API em tempo real para cada dashboard.

Preferir:

Google Ads API  
→ job/worker agendado  
→ banco CRM  
→ analytics.

Considerar:

- incremental sync;
- upsert;
- checkpoint;
- retry;
- rate limit;
- logs.

---

# 33. Conversões offline Google

Enviar conversões de CRM de volta ao Google quando houver identificadores válidos.

Conversões configuráveis:

- Lead Qualificado;
- Consulta Agendada;
- Contrato Enviado;
- Contrato Fechado.

Para contratos, permitir valor real quando apropriado.

Criar serviço desacoplado conceitualmente semelhante a:

`GoogleAdsConversionsService`

Avaliar Enhanced Conversions for Leads conforme documentação oficial, LGPD e requisitos de normalização/hash.

---

# 34. Meta Click to WhatsApp

Capturar tudo que webhooks/APIs realmente disponibilizarem e for útil.

Especialmente quando disponível:

- ctwa_clid;
- source_id;
- referral;
- campaign/ad information;
- placement;
- payload relevante.

Guardar payload bruto relevante para auditoria/debug quando apropriado.

Nunca inventar dados ausentes.

---

# 35. Meta Conversions

Criar integração desacoplada para eventos de conversão.

Mapear eventos CRM para Meta através de configuração.

Exemplos:

Lead Qualificado  
→ evento Meta configurável.

Contrato Fechado  
→ evento Meta configurável.

Não hardcode um único mapeamento.

Para eventos financeiros, utilizar quando apropriado:

- currency;
- value.

---

# 36. Attribution Core

Criar camada capaz de conectar:

origem  
→ campanha  
→ anúncio  
→ visita  
→ conversa  
→ Lead  
→ deal  
→ contrato  
→ receita.

Preparar estrutura para:

- First Touch;
- Last Touch;
- Linear futuramente;
- outros modelos futuramente.

O mais importante inicialmente é preservar corretamente os touchpoints.

---

# 37. Dashboard principal

Exibir quando houver dados:

- Leads
- MQL
- SAL
- Oportunidades
- Agendamentos
- Contratos enviados
- Contratos fechados
- Receita
- Ticket médio
- Investimento
- CPL
- Custo por MQL
- CAC
- ROAS
- Taxa de fechamento
- Tempo médio até fechamento

---

# 38. Dashboards de marketing

Filtros desejados:

- período;
- origem;
- Google;
- Meta;
- orgânico;
- campanha;
- adset;
- anúncio;
- source_id;
- GCLID;
- CTWA CLID;
- landing page;
- serviço;
- pipeline;
- responsável;
- equipe;
- dispositivo;
- cidade;
- tag.

Exemplo de visão Google:

- Campanha
- Investimento
- Leads
- MQL
- Contratos
- Receita
- CAC
- ROAS

Exemplo de visão Meta:

- Campanha
- Anúncio
- Source ID
- Investimento
- Conversas
- MQL
- Contratos
- Receita
- ROAS

---

# 39. Drill-down obrigatório

Todo número relevante deve ser auditável.

Exemplo:

`37 contratos`

deve permitir chegar a:

37 contratos  
→ deals  
→ contatos  
→ conversas  
→ attribution  
→ click IDs/campanha.

Quando tecnicamente razoável, cards e gráficos devem permitir drill-down aos registros que compõem a métrica.

---

# 40. Performance de dashboards

Evitar queries gigantes em cada visualização.

Avaliar conforme volume:

- indexes;
- views;
- materialized views;
- aggregations;
- daily metrics;
- background jobs;
- cache.

Não criar otimizações pesadas antes de medir necessidade.

---

# 41. Insights baseados em dados

Insights possíveis:

- campanha com melhor ROAS;
- landing page com muitos Leads e baixa conversão;
- anúncio com CPL alto e ticket superior;
- relação entre tempo de resposta e conversão;
- SDR com melhor conversão;
- objeções ligadas a perdas;
- aumento do tempo de fechamento.

A IA NÃO pode inventar conclusões.

Preferência:

SQL / Analytics Engine  
→ métricas calculadas  
→ JSON estruturado  
→ IA explica

Não usar:

banco inteiro  
→ LLM  
→ conclusão sem evidência.

Todo insight deve ter dados que sustentem a conclusão.

---

# 42. Análise de conversas via n8n

O n8n poderá retornar JSON estruturado como:

```json
{
  "summary": "",
  "lead_intent": "",
  "lead_quality": 0,
  "urgency": 0,
  "main_need": "",
  "objections": [],
  "questions": [],
  "services_interested": [],
  "sentiment": "",
  "next_best_action": "",
  "reason_not_closed": "",
  "quality_score": 0
}
```

Adaptar ao negócio e banco existentes.

Quero analisar futuramente:

- principais dúvidas;
- dores;
- objeções;
- motivos de perda;
- motivos de fechamento;
- assuntos discutidos;
- qualidade dos Leads;
- performance da qualificação.

---

# 43. Configurações

Antes de criar nova área Settings, analisar a atual.

## Empresa

- nome;
- logo;
- nome fantasia;
- CNPJ opcional;
- telefone;
- email;
- site;
- timezone;
- idioma;
- moeda;
- formato de data/hora.

## Aparência

- logo;
- nome exibido do CRM;
- tema;
- claro/escuro;
- cor principal.

## Vendas

- pipeline padrão;
- etapa inicial;
- moeda;
- probabilidade das etapas;
- motivos de perda;
- campos obrigatórios para ganho/perda.

## Leads

- responsável padrão;
- equipe padrão;
- distribuição automática;
- pipeline padrão;
- etapa padrão;
- tags padrão;
- origem padrão.

## WhatsApp

- Meta Cloud API;
- Evolution API;
- Z-API;
- múltiplos números.

## n8n

- webhook base;
- autenticação;
- webhook do agente IA;
- webhook de análise;
- webhook de automações;
- timeout;
- retries.

## IA

- ativa?;
- webhook n8n;
- tempo antes de responder;
- handoff humano;
- condições de pausa;
- condições de reativação.

## Google Ads

- Customer ID;
- Manager Account quando necessário;
- Developer Token;
- OAuth;
- Conversion Actions;
- importação;
- mapeamento evento CRM → conversão Google.

## Meta

- Business Manager;
- Ad Account;
- WABA;
- Dataset/Pixel quando aplicável;
- token;
- Conversions API;
- mapeamento de eventos.

## API

- criação de API Keys;
- nome;
- scopes;
- criação;
- último uso;
- expiração;
- revogação.

## Webhooks

- URL;
- eventos;
- secret;
- ativo/inativo;
- último disparo;
- último sucesso;
- último erro;
- tentativas;
- botão testar webhook.

---

# 44. Segurança e dados pessoais

Este sistema armazenará informações pessoais e conversas.

Considerar:

- LGPD;
- minimização;
- retenção;
- permissões;
- exportação;
- anonimização;
- exclusão;
- consentimento quando necessário;
- credenciais protegidas;
- API Keys com scopes;
- HMAC;
- rate limiting;
- auditabilidade.

---

# 45. Fases recomendadas

Ajustar após auditoria real.

### FASE 0
Baseline, Git, build e testes atuais.

### FASE 1
Auditoria WACRM + banco.

### FASE 2
Arquitetura e mapa de reutilização.

### FASE 3
Usuários, roles, permissions e teams.

### FASE 4
Custom Fields + Tags.

### FASE 5
Deals, Pipeline, Kanban e stage history.

### FASE 6
API pública versionada.

### FASE 7
Webhooks + n8n.

### FASE 8
Abstração WhatsApp Providers.

### FASE 9
Evolution / Z-API / Meta Cloud conforme necessidade.

### FASE 10
Tracking Web.

### FASE 11
Tracking → WhatsApp → Lead.

### FASE 12
Attribution Core.

### FASE 13
Google Ads tracking e sync.

### FASE 14
Meta CTWA tracking.

### FASE 15
Conversões Google.

### FASE 16
Conversões Meta.

### FASE 17
Dashboards e analytics.

### FASE 18
Agente IA via n8n + handoff.

### FASE 19
Análise estruturada de conversas.

### FASE 20
Automações.

### FASE 21
Chat interno.

### FASE 22
Hardening, testes E2E, segurança e documentação.

Não seguir cegamente a ordem se o código existente indicar dependências diferentes.

---

# 46. Prioridades em caso de conflito

1. não perder dados;
2. não perder mensagens;
3. segurança;
4. integridade da atribuição;
5. funcionamento do CRM;
6. compatibilidade;
7. API/n8n;
8. vendas/Kanban;
9. Google/Meta;
10. dashboards;
11. automações;
12. IA;
13. funcionalidades secundárias;
14. estética.

---

# 47. Testes E2E críticos

## Google

Google Ads  
→ GCLID  
→ site  
→ tracking  
→ WhatsApp  
→ conversa  
→ contato  
→ deal  
→ contrato  
→ receita  
→ conversão Google  
→ dashboard.

## Meta CTWA

Meta Click to WhatsApp  
→ CTWA CLID/referral  
→ conversa  
→ contato  
→ deal  
→ contrato  
→ receita  
→ evento Meta  
→ dashboard.

Testar também:

- eventos duplicados;
- webhooks duplicados;
- n8n offline;
- provider offline;
- Meta offline;
- Google offline;
- token expirado;
- API rate limit;
- Lead duplicado;
- telefone duplicado;
- mensagem duplicada;
- duas sessões;
- múltiplos GCLIDs;
- múltiplos CTWA;
- permission denied;
- acesso indevido;
- retries.

---

# 48. Documentação esperada

Criar ou atualizar quando apropriado:

- README.md
- docs/WACRM_AUDIT.md
- docs/DATABASE_AUDIT.md
- docs/WACRM_REUSE_MAP.md
- docs/INTEGRATION_AUDIT.md
- docs/ARCHITECTURE_PROPOSAL.md
- docs/PROJECT_PLAN.md
- docs/ARCHITECTURE.md
- docs/DATABASE.md
- docs/API.md
- docs/OPENAPI.yaml
- docs/N8N_INTEGRATION.md
- docs/WHATSAPP_PROVIDERS.md
- docs/TRACKING.md
- docs/ATTRIBUTION.md
- docs/GOOGLE_ADS_TRACKING.md
- docs/META_TRACKING.md
- docs/DASHBOARDS.md
- docs/AUTOMATIONS.md
- docs/AI_AGENT.md
- docs/PERMISSIONS.md
- docs/PRIVACY_AND_LGPD.md
- CHANGELOG.md

Não criar documentos duplicados quando já existir equivalente.

---

# 49. Resultado esperado

Quero poder responder com dados reais e auditáveis:

- Qual campanha gera mais contratos?
- Qual anúncio gera mais receita?
- Qual campanha tem melhor ROAS?
- Qual landing page converte mais?
- Qual source_id gera mais contratos?
- Qual GCLID originou determinado cliente?
- Qual CTWA originou determinada conversa?
- Qual SDR converte melhor?
- Quanto tempo o Lead demora para fechar?
- Qual a taxa de conversão por etapa?
- Quais objeções mais geram perdas?
- Qual origem gera maior ticket médio?
- Quanto foi investido para adquirir cada cliente?

Tudo deve permanecer conectado ao mesmo Lead/Contato e à mesma jornada sempre que tecnicamente possível.
