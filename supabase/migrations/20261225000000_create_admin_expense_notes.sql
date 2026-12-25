-- Isolated Admin Expense Notes table (does NOT affect store revenue, kassa, or reports)
CREATE TABLE IF NOT EXISTS admin_expense_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0,
  category TEXT DEFAULT '',
  note TEXT DEFAULT '',
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_paid BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_expense_notes_user_date
  ON admin_expense_notes(user_id, expense_date DESC);

ALTER TABLE admin_expense_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own admin expense notes" ON admin_expense_notes;
CREATE POLICY "Users can manage own admin expense notes" ON admin_expense_notes
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
