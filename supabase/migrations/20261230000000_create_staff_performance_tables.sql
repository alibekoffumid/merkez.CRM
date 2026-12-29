-- Staff Tasks & Ratings + Fines & Bonuses tables
CREATE TABLE IF NOT EXISTS public.staff_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  due_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'rated'
  rating TEXT DEFAULT NULL, -- 'good' | 'average' | 'poor' | 'failed'
  rated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_tasks_user_staff
  ON public.staff_tasks(user_id, staff_id, due_date DESC);

ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own staff tasks" ON public.staff_tasks;
CREATE POLICY "Users can manage own staff tasks" ON public.staff_tasks
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.staff_penalties_bonuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('bonus', 'fine')),
  amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  reason TEXT DEFAULT '',
  event_date DATE NOT NULL DEFAULT CURRENT_DATE,
  synced_to_salary BOOLEAN NOT NULL DEFAULT false,
  salary_transaction_id UUID DEFAULT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_pb_user_staff
  ON public.staff_penalties_bonuses(user_id, staff_id, event_date DESC);

ALTER TABLE public.staff_penalties_bonuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own staff penalties bonuses" ON public.staff_penalties_bonuses;
CREATE POLICY "Users can manage own staff penalties bonuses" ON public.staff_penalties_bonuses
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
