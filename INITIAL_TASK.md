# INITIAL_TASK.md — Comando inicial para o Claude Code

Cole o texto abaixo no Claude Code depois de colocar `CLAUDE.md` e `PROJECT_REQUIREMENTS.md` na raiz do projeto.

---

Leia integralmente os arquivos `CLAUDE.md` e `PROJECT_REQUIREMENTS.md` deste repositório e trate as regras do `CLAUDE.md` como requisitos permanentes e obrigatórios.

O WACRM já está instalado e funcionando neste projeto.

Quero iniciar agora a evolução do CRM descrita nesses arquivos.

Comece pela auditoria e pelo baseline do projeto.

Execute nesta ordem:

1. execute `git status` e identifique a branch atual;
2. preserve alterações existentes do usuário;
3. identifique stack, framework, versões e package manager;
4. identifique como rodar build, lint e testes;
5. valide o estado atual antes de mudanças;
6. examine a arquitetura real do repositório;
7. examine o banco, migrations, RLS, functions, triggers, views, RPCs e database types;
8. identifique como o WACRM atual implementa contatos, conversas, mensagens, usuários, permissões, pipelines, deals, tags, custom fields, automações, APIs, webhooks e integrações;
9. identifique integrações existentes com WhatsApp, Evolution, Z-API, Meta Cloud API, n8n, Google e Meta;
10. classifique cada grande área como REUTILIZAR / ESTENDER / REFATORAR / CRIAR;
11. crie:
   - `docs/WACRM_AUDIT.md`
   - `docs/DATABASE_AUDIT.md`
   - `docs/WACRM_REUSE_MAP.md`
   - `docs/INTEGRATION_AUDIT.md`
   - `docs/ARCHITECTURE_PROPOSAL.md`
   - `docs/PROJECT_PLAN.md`
12. não me faça perguntas cuja resposta possa ser encontrada no código, banco, documentação ou configuração existente;
13. depois da auditoria, continue para a implementação incremental conforme as dependências reais encontradas;
14. execute testes após cada grupo lógico de mudanças;
15. documente cada fase conforme definido no `CLAUDE.md`.

Regras críticas:

- NÃO recrie o CRM.
- NÃO invente banco.
- NÃO crie estruturas paralelas.
- NÃO invente APIs.
- NÃO invente dados de marketing.
- NÃO altere partes não relacionadas.
- NÃO quebre funcionalidades existentes.
- NÃO deixe tracking ou analytics bloquear o WhatsApp.
- PESQUISE PRIMEIRO.
- REUTILIZE PRIMEIRO.
- ESTENDA DEPOIS.
- CRIE NOVO SOMENTE QUANDO REALMENTE NECESSÁRIO.

Se faltar alguma credencial externa, primeiro implemente toda a estrutura possível e identifique exatamente qual valor ainda precisa ser fornecido.

Não pare repetidamente perguntando se pode continuar. Continue nas etapas seguras e reversíveis.

Ao final de cada grande fase, informe:

- O QUE FOI FEITO
- POR QUE FOI FEITO
- ARQUIVOS ALTERADOS
- IMPACTO NO BANCO
- COMO TESTAR
- O QUE PRECISO CONFIGURAR
- POSSÍVEIS ERROS
- COMO REVERTER
