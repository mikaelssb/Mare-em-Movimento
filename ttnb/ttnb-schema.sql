-- TTNB: cole tudo no SQL Editor do Supabase e clique em RUN.
-- As senhas ficam no Supabase Auth (já criptografadas); aqui guardamos só o perfil e os bilhetes.

create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null unique,
  criado_em timestamptz not null default now()
);

create table public.bilhetes (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,                       -- ex.: TTNB-A7F29C
  usuario_id uuid not null references public.perfis(id) on delete cascade,
  destino text not null check (destino in ('mg','msp')),
  data_viagem date not null,
  horario time not null,
  adultos int not null check (adultos between 1 and 10),
  valor_total numeric(8,2) not null,
  pagamento text not null check (pagamento in ('pix','credito','debito')),
  status text not null default 'CONFIRMADA',
  criado_em timestamptz not null default now()
);

-- Cada pessoa só enxerga e cria os próprios dados
alter table public.perfis  enable row level security;
alter table public.bilhetes enable row level security;

create policy "perfil: ver o próprio"   on public.perfis  for select using (auth.uid() = id);
create policy "perfil: criar o próprio" on public.perfis  for insert with check (auth.uid() = id);
create policy "bilhete: ver os meus"    on public.bilhetes for select using (auth.uid() = usuario_id);
create policy "bilhete: criar os meus"  on public.bilhetes for insert with check (auth.uid() = usuario_id);
