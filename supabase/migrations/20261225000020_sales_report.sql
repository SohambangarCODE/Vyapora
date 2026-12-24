-- Phase 3b (3/3): the sales report, totalled in the database so it stays quick and light on data.
-- Spec: docs/superpowers/specs/2026-12-25-phase-3b-billing-design.md ("Reports").

-- Sales and GST by invoice date (active invoices), collections by payment date (active payments), purchases by
-- bill date (active purchases), what customers owe now (not bound to the range), a per-day series (per-month
-- when the range is over 62 days) with every bucket present, and the top 10 items by amount billed.
create function public.sales_report(p_business_id uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_days int;
  v_bucket text;
  v_result jsonb;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'reports');
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'INVALID_RANGE' using errcode = 'P0001';
  end if;
  v_days := p_to - p_from + 1;
  if v_days > 366 then
    raise exception 'INVALID_RANGE' using errcode = 'P0001';
  end if;
  v_bucket := case when v_days > 62 then 'month' else 'day' end;

  with inv as (
    select * from public.invoices
    where business_id = p_business_id and status = 'active' and invoice_date between p_from and p_to
  ),
  pay as (
    select * from public.payments
    where business_id = p_business_id and voided_at is null and paid_on between p_from and p_to
  ),
  buckets as (
    select g::date as period
    from generate_series(
      case when v_bucket = 'month' then date_trunc('month', p_from) else p_from end,
      case when v_bucket = 'month' then date_trunc('month', p_to) else p_to end,
      case when v_bucket = 'month' then interval '1 month' else interval '1 day' end) g
  ),
  series as (
    select b.period,
           coalesce((select sum(i.grand_total) from inv i
                     where (case when v_bucket = 'month' then date_trunc('month', i.invoice_date)::date
                                 else i.invoice_date end) = b.period), 0) as sales,
           coalesce((select sum(p.amount) from pay p
                     where (case when v_bucket = 'month' then date_trunc('month', p.paid_on)::date
                                 else p.paid_on end) = b.period), 0) as collected
    from buckets b
  ),
  top as (
    select l.item_id, it.name, sum(l.qty) as qty, sum(l.line_total) as amount
    from public.invoice_lines l
    join inv i on i.id = l.invoice_id
    join public.items it on it.id = l.item_id
    where l.item_id is not null
    group by l.item_id, it.name
    order by amount desc, it.name
    limit 10
  )
  select jsonb_build_object(
    'sales', coalesce((select sum(grand_total) from inv), 0),
    'invoice_count', (select count(*) from inv),
    'collected', coalesce((select sum(amount) from pay), 0),
    'cgst', coalesce((select sum(cgst) from inv), 0),
    'sgst', coalesce((select sum(sgst) from inv), 0),
    'purchases', coalesce((select sum(total) from public.purchases
                           where business_id = p_business_id and status = 'active'
                             and bill_date between p_from and p_to), 0),
    'owed_now', coalesce((select sum(balance_due) from public.invoices
                          where business_id = p_business_id and status = 'active'), 0),
    'bucket', v_bucket,
    'series', coalesce((select jsonb_agg(jsonb_build_object(
                          'period', to_char(period, 'YYYY-MM-DD'), 'sales', sales, 'collected', collected)
                          order by period) from series), '[]'::jsonb),
    'top_items', coalesce((select jsonb_agg(jsonb_build_object(
                             'item_id', item_id, 'name', name, 'qty', qty, 'amount', amount)
                             order by amount desc, name) from top), '[]'::jsonb))
  into v_result;
  return v_result;
end;
$$;

revoke execute on function public.sales_report(uuid, date, date) from public, anon;
grant execute on function public.sales_report(uuid, date, date) to authenticated;
