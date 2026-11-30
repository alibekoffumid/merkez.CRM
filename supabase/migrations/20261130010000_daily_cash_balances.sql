-- Daily opening cash balance per warehouse & shift date (cash-only tracking)
CREATE TABLE IF NOT EXISTS public.daily_cash_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) DEFAULT auth.uid(),
  warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE CASCADE,
  shift_date DATE NOT NULL DEFAULT CURRENT_DATE,
  opening_cash NUMERIC(12, 2) NOT NULL DEFAULT 0,
  updated_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, warehouse_id, shift_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_cash_balances_lookup
  ON public.daily_cash_balances (user_id, warehouse_id, shift_date);

ALTER TABLE public.daily_cash_balances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their own daily_cash_balances" ON public.daily_cash_balances;
CREATE POLICY "Users can manage their own daily_cash_balances"
  ON public.daily_cash_balances
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

