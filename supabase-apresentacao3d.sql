-- ============================================================
-- APRESENTAÇÃO 3D INTERATIVA (app "Caeté 3D")
-- Cole e execute no painel Supabase: SQL Editor > New query
-- (seguro rodar mais de uma vez)
--
-- Não mexe nas apresentações do Canva (tabela "arquivos", categoria visual_3d):
-- elas continuam aparecendo para os clientes como antes.
-- ============================================================

create table if not exists apresentacoes3d (
  cliente_id        uuid primary key references profiles(id) on delete cascade,
  projeto           text,
  versao            text,                 -- versão publicada (o cliente vê esta)
  arquivos          jsonb not null default '{}'::jsonb,   -- { nome: {chave, sha256, tamanho, tipo, gzip} }
  tamanho_bytes     bigint not null default 0,
  publicado_em      timestamptz,
  pendente_versao   text,                 -- envio em andamento (ainda não publicado)
  pendente_arquivos jsonb,
  pendente_em       timestamptz
);

-- RLS ligado e SEM nenhuma política: o navegador do cliente não lê nem altera.
-- Só o servidor do portal (service_role) acessa.
alter table apresentacoes3d enable row level security;
