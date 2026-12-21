-- Pedidos no prazo "extra" (não cadastrados um a um) de cada mês.
-- Antes ficavam só na tela e zeravam ao recarregar. Uma linha por mês/ano.
create table if not exists public.no_prazo_extra (
  ano integer not null,
  mes text not null,
  quantidade integer not null default 0 check (quantidade >= 0),
  updated_at timestamptz not null default now(),
  primary key (ano, mes)
);

alter table public.no_prazo_extra enable row level security;

-- Mesmo acesso público (sem login) da tabela de pedidos.
create policy "Leitura pública do no prazo extra"
  on public.no_prazo_extra for select
  using (true);

create policy "Inserção pública do no prazo extra"
  on public.no_prazo_extra for insert
  with check (true);

create policy "Atualização pública do no prazo extra"
  on public.no_prazo_extra for update
  using (true);
