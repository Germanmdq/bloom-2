-- Aditiva: suscripciones push de los navegadores del personal (avisos de pedidos nuevos).
-- Solo el servidor las usa (clave de servicio): RLS activa y sin reglas para el navegador.
create table if not exists public.push_staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_staff enable row level security;
