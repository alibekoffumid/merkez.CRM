import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Search,
  CheckCircle2,
  Circle,
  Info,
  Calendar,
  Download,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { useUser } from '../../core/UserContext';
import DatePicker from '../../components/Common/DatePicker';
import { downloadNoteDocx } from '../../utils/docxExport';

const isMissingTableError = (err) => {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    err.status === 404 ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
};

const todayISO = () => new Date().toISOString().slice(0, 10);

const AdminExpenseNotes = () => {
  const { i18n } = useTranslation();
  const { user, profile, refreshProfile } = useUser();
  const isAz = i18n.language === 'az';
  const isRu = i18n.language === 'ru';

  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [useProfileFallback, setUseProfileFallback] = useState(false);
  const [activeSection, setActiveSection] = useState('expenses'); // 'expenses' | 'notes'
  const [entryMode, setEntryMode] = useState('expense'); // 'expense' | 'note'

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'paid'

  // Add form state
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [noteText, setNoteText] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({
    title: '',
    amount: '',
    category: '',
    note: '',
    expense_date: todayISO(),
  });

  const ownerId = user?.id || profile?.id;

  const loadFromProfile = async () => {
    if (!ownerId) return [];
    const { data, error } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', ownerId)
      .maybeSingle();
    if (error) throw error;
    const list = data?.role_permissions?.__admin_expense_notes;
    return Array.isArray(list) ? list : [];
  };

  const saveToProfile = async (nextList) => {
    if (!ownerId) return;
    const { data: currentRow, error: readErr } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', ownerId)
      .maybeSingle();
    if (readErr) throw readErr;

    const currentPerms = (currentRow?.role_permissions && typeof currentRow.role_permissions === 'object')
      ? currentRow.role_permissions
      : {};
    const nextPerms = {
      ...currentPerms,
      __admin_expense_notes: nextList,
    };

    const { error: updErr } = await supabase
      .from('profiles')
      .update({ role_permissions: nextPerms })
      .eq('id', ownerId);
    if (updErr) throw updErr;
    if (typeof refreshProfile === 'function') refreshProfile();
  };

  const fetchNotes = async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('admin_expense_notes')
        .select('*')
        .eq('user_id', ownerId)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) {
        if (isMissingTableError(error)) {
          setUseProfileFallback(true);
          const fallbackList = await loadFromProfile();
          setNotes(fallbackList);
          return;
        }
        throw error;
      }

      setUseProfileFallback(false);
      setNotes(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load admin expense notes:', err);
      toast.error(isAz ? 'Qeydlər yüklənmədi' : 'Не удалось загрузить заметки');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotes();
  }, [ownerId]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error(isAz ? 'Başlıq daxil edin' : 'Введите название расхода');
      return;
    }

    setSaving(true);
    const payload = {
      user_id: ownerId,
      title: cleanTitle,
      amount: entryMode === 'note' ? 0 : (Number(amount) || 0),
      category: category.trim(),
      note: noteText.trim(),
      expense_date: expenseDate || todayISO(),
      is_paid: false,
    };

    try {
      if (useProfileFallback) {
        const newItem = {
          ...payload,
          id: (typeof crypto !== 'undefined' && crypto.randomUUID)
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          created_at: new Date().toISOString(),
        };
        const nextList = [newItem, ...notes];
        await saveToProfile(nextList);
        setNotes(nextList);
      } else {
        const { data, error } = await supabase
          .from('admin_expense_notes')
          .insert([payload])
          .select()
          .single();
        if (error) {
          if (isMissingTableError(error)) {
            setUseProfileFallback(true);
            const newItem = { ...payload, id: `${Date.now()}`, created_at: new Date().toISOString() };
            const nextList = [newItem, ...notes];
            await saveToProfile(nextList);
            setNotes(nextList);
          } else {
            throw error;
          }
        } else if (data) {
          setNotes((prev) => [data, ...prev]);
        }
      }

      toast.success(isAz ? 'Qeyd əlavə edildi' : 'Заметка добавлена');
      setTitle('');
      setAmount('');
      setCategory('');
      setNoteText('');
      setExpenseDate(todayISO());
      setShowForm(false);
    } catch (err) {
      console.error('Add expense note error:', err);
      toast.error(err.message || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaid = async (item) => {
    const nextPaid = !item.is_paid;
    try {
      if (useProfileFallback) {
        const nextList = notes.map((n) => (n.id === item.id ? { ...n, is_paid: nextPaid } : n));
        await saveToProfile(nextList);
        setNotes(nextList);
      } else {
        const { error } = await supabase
          .from('admin_expense_notes')
          .update({ is_paid: nextPaid })
          .eq('id', item.id);
        if (error) throw error;
        setNotes((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_paid: nextPaid } : n)));
      }
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const handleSaveEdit = async (item) => {
    const cleanTitle = editDraft.title.trim();
    if (!cleanTitle) return;
    const updatedFields = {
      title: cleanTitle,
      amount: Number(editDraft.amount) || 0,
      category: editDraft.category.trim(),
      note: editDraft.note.trim(),
      expense_date: editDraft.expense_date || todayISO(),
    };

    try {
      if (useProfileFallback) {
        const nextList = notes.map((n) => (n.id === item.id ? { ...n, ...updatedFields } : n));
        await saveToProfile(nextList);
        setNotes(nextList);
      } else {
        const { error } = await supabase
          .from('admin_expense_notes')
          .update(updatedFields)
          .eq('id', item.id);
        if (error) throw error;
        setNotes((prev) => prev.map((n) => (n.id === item.id ? { ...n, ...updatedFields } : n)));
      }
      setEditingId(null);
      toast.success(isAz ? 'Yeniləndi' : 'Сохранено');
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const handleDelete = async (item) => {
    try {
      if (useProfileFallback) {
        const nextList = notes.filter((n) => n.id !== item.id);
        await saveToProfile(nextList);
        setNotes(nextList);
      } else {
        const { error } = await supabase
          .from('admin_expense_notes')
          .delete()
          .eq('id', item.id);
        if (error) throw error;
        setNotes((prev) => prev.filter((n) => n.id !== item.id));
      }
      toast.success(isAz ? 'Silindi' : 'Удалено');
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const sectionCounts = useMemo(() => {
    let expenses = 0;
    let plainNotes = 0;
    for (const n of notes) {
      if (Number(n.amount || 0) > 0) expenses += 1;
      else plainNotes += 1;
    }
    return { expenses, notes: plainNotes };
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return notes
      .filter((n) => {
        const isExpense = Number(n.amount || 0) > 0;
        if (activeSection === 'expenses' && !isExpense) return false;
        if (activeSection === 'notes' && isExpense) return false;
        if (statusFilter === 'pending' && n.is_paid) return false;
        if (statusFilter === 'paid' && !n.is_paid) return false;
        if (!q) return true;
        return (
          String(n.title || '').toLowerCase().includes(q) ||
          String(n.category || '').toLowerCase().includes(q) ||
          String(n.note || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(b.expense_date || '').localeCompare(String(a.expense_date || '')));
  }, [notes, activeSection, searchTerm, statusFilter]);

  const totals = useMemo(() => {
    return notes.reduce(
      (acc, n) => {
        const val = Number(n.amount) || 0;
        if (val > 0) {
          acc.all += val;
          if (n.is_paid) acc.paid += val;
          else acc.pending += val;
        } else {
          acc.noteAll += 1;
          if (n.is_paid) acc.noteDone += 1;
          else acc.notePending += 1;
        }
        return acc;
      },
      { all: 0, paid: 0, pending: 0, noteAll: 0, noteDone: 0, notePending: 0 }
    );
  }, [notes]);

  const handleDownloadSingleWord = (item) => {
    try {
      downloadNoteDocx(item, { isAz, isRu });
      toast.success(isAz ? 'Word (.docx) yükləndi' : 'Word (.docx) скачан');
    } catch (err) {
      console.error('DOCX export error:', err);
      toast.error(isAz ? 'Word faylı yaradıla bilmədi' : 'Не удалось создать Word файл');
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
      <div className="w-full space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 border border-amber-100">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black text-gray-900">
                {isAz ? 'Xərclər və Qeydlər' : isRu ? 'Расходы и Заметки' : 'Expenses & Notes'}
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                {isAz
                  ? 'Yalnız yadda saxlamaq üçün şəxsi xərc və sadə qeydlər'
                  : 'Личные заметки и расходы — чтобы не забыть'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const nextOpen = !showForm;
              if (nextOpen) {
                const mode = activeSection === 'notes' ? 'note' : 'expense';
                setEntryMode(mode);
                if (mode === 'note') setAmount('');
              }
              setShowForm(nextOpen);
            }}
            className="px-4 py-2.5 rounded-xl bg-gray-900 hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            {activeSection === 'notes'
              ? (isAz ? 'Yeni qeyd əlavə et' : isRu ? 'Добавить заметку' : 'Add Note')
              : (isAz ? 'Yeni xərc əlavə et' : isRu ? 'Добавить расход' : 'Add Expense')}
          </button>
        </div>

        {/* Section Switcher: Expenses vs Notes */}
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-xl border border-gray-200 w-fit">
          <button
            type="button"
            onClick={() => {
              setActiveSection('expenses');
              setEntryMode('expense');
            }}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 ${
              activeSection === 'expenses'
                ? 'bg-gray-900 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span>{isAz ? 'Xərclər' : isRu ? 'Расходы' : 'Expenses'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
              activeSection === 'expenses' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
            }`}>
              {sectionCounts.expenses}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSection('notes');
              setEntryMode('note');
              setAmount('');
            }}
            className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 ${
              activeSection === 'notes'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span>{isAz ? 'Qeydlər' : isRu ? 'Заметки' : 'Notes'}</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
              activeSection === 'notes' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
            }`}>
              {sectionCounts.notes}
            </span>
          </button>
        </div>

        {/* Isolation Notice */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 text-blue-900">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <p className="text-xs font-semibold leading-relaxed">
            {isAz
              ? 'Bu bölmədə yazılan xərclər mağazanın kassa, gəlir, xərc və hesabatlarına heç bir təsir göstərmir — yalnız adminin özü üçün qeyd dəftəridir.'
              : 'Записи в этом разделе никак не влияют на кассу, доходы, расходы и отчёты магазина — это только личные заметки администратора в базе данных.'}
          </p>
        </div>

        {/* Summary Cards */}
        {activeSection === 'expenses' ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                {isAz ? 'Ümumi xərclər' : 'Всего по расходам'}
              </div>
              <div className="text-2xl font-black text-gray-900">₼{totals.all.toFixed(2)}</div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-500 mb-1">
                {isAz ? 'Gözləyir / Ödənilməyib' : 'Ожидает / Не оплачено'}
              </div>
              <div className="text-2xl font-black text-amber-600">₼{totals.pending.toFixed(2)}</div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 mb-1">
                {isAz ? 'Tamamlanıb / Ödənilib' : 'Выполнено / Оплачено'}
              </div>
              <div className="text-2xl font-black text-emerald-600">₼{totals.paid.toFixed(2)}</div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                {isAz ? 'Ümumi qeydlər' : 'Всего заметок'}
              </div>
              <div className="text-2xl font-black text-gray-900">{totals.noteAll} {isAz ? 'ədəd' : 'шт.'}</div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-500 mb-1">
                {isAz ? 'Aktiv / Gözləyir' : 'Активные'}
              </div>
              <div className="text-2xl font-black text-amber-600">{totals.notePending} {isAz ? 'ədəd' : 'шт.'}</div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 mb-1">
                {isAz ? 'Tamamlanıb' : 'Выполнено'}
              </div>
              <div className="text-2xl font-black text-emerald-600">{totals.noteDone} {isAz ? 'ədəd' : 'шт.'}</div>
            </div>
          </div>
        )}

        {/* Add Form */}
        {showForm && (
          <form onSubmit={handleAdd} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-gray-900">
                  {entryMode === 'note'
                    ? (isAz ? 'Yeni sadə qeyd' : 'Новая заметка')
                    : (isAz ? 'Yeni xərc qeydi' : 'Новая заметка о расходе')}
                </h3>
                <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setEntryMode('expense')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      entryMode === 'expense' ? 'bg-gray-900 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {isAz ? 'Xərc qeydi' : 'Расход'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEntryMode('note');
                      setAmount('');
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      entryMode === 'note' ? 'bg-gray-900 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {isAz ? 'Sadə qeyd' : 'Просто заметка'}
                  </button>
                </div>
              </div>
              <button type="button" onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className={entryMode === 'note' ? 'sm:col-span-2 lg:col-span-3' : 'sm:col-span-2'}>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                  {entryMode === 'note'
                    ? (isAz ? 'Qeyd başlığı *' : 'Заголовок заметки *')
                    : (isAz ? 'Nə üçün *' : 'Название / За что *')}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={entryMode === 'note'
                    ? (isAz ? 'Məs: Sabah zəng etmək, sifariş yoxlamaq...' : 'Напр.: Позвонить завтра, проверить заказ...')
                    : (isAz ? 'Məs: İcarə, Kommunal, Şəxsi...' : 'Напр.: Аренда, Коммунальные, Личное...')}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold outline-none focus:ring-2 focus:ring-gray-900"
                />
              </div>
              {entryMode === 'expense' && (
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">
                    {isAz ? 'Məbləğ (₼) — istəyə bağlı' : 'Сумма (₼) — необяз.'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold outline-none focus:ring-2 focus:ring-gray-900"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                  {isAz ? 'Tarix' : 'Дата'}
                </label>
                <DatePicker
                  value={expenseDate}
                  onChange={(val) => setExpenseDate(val)}
                  buttonClassName="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm font-bold"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                  {isAz ? 'Kateqoriya (istəyə bağlı)' : 'Категория (необязательно)'}
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder={isAz ? 'Məs: Ofis, Yol, Şəxsi' : 'Напр.: Офис, Дорога, Личное'}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium outline-none focus:ring-2 focus:ring-gray-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                  {isAz ? 'Əlavə qeyd / Əsas mətn' : 'Основной текст / Комментарий'}
                </label>
                <textarea
                  rows={4}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={isAz ? 'Ətraflı qeyd və ya xatırlatma yazın...' : 'Введите подробную заметку или текст...'}
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm font-medium outline-none focus:ring-2 focus:ring-gray-900 resize-y min-h-[100px]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-100"
              >
                {isAz ? 'Ləğv et' : 'Отмена'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? '...' : (isAz ? 'Yadda saxla' : 'Сохранить')}
              </button>
            </div>
          </form>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={isAz ? 'Qeydlərdə axtar...' : 'Поиск по заметкам...'}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-gray-200">
            {[
              { id: 'all', label: isAz ? 'Hamısı' : 'Все' },
              { id: 'pending', label: isAz ? 'Gözləyir' : 'Ожидает' },
              { id: 'paid', label: activeSection === 'notes' ? (isAz ? 'Tamamlanıb' : 'Выполнено') : (isAz ? 'Ödənilib' : 'Оплачено') },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  statusFilter === tab.id
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Notes List */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm divide-y divide-gray-100">
          {loading ? (
            <div className="p-8 text-center text-xs font-semibold text-gray-400">
              {isAz ? 'Yüklənir...' : 'Загрузка...'}
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400 font-medium">
              {isAz ? 'Hələ heç bir xərc qeydi yoxdur.' : 'Заметок о расходах пока нет.'}
            </div>
          ) : (
            filteredNotes.map((item) => {
              const isEditing = editingId === item.id;

              if (isEditing) {
                return (
                  <div key={item.id} className="p-4 bg-gray-50/70 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={editDraft.title}
                        onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                        className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={editDraft.amount}
                        onChange={(e) => setEditDraft({ ...editDraft, amount: e.target.value })}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold"
                      />
                      <DatePicker
                        value={editDraft.expense_date}
                        onChange={(val) => setEditDraft({ ...editDraft, expense_date: val })}
                        buttonClassName="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold"
                      />
                    </div>
                    <div className="space-y-2">
                      <input
                        type="text"
                        placeholder={isAz ? 'Kateqoriya' : 'Категория'}
                        value={editDraft.category}
                        onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium"
                      />
                      <textarea
                        rows={3}
                        placeholder={isAz ? 'Əlavə qeyd / Əsas mətn' : 'Основной текст / Комментарий'}
                        value={editDraft.note}
                        onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-medium resize-y min-h-[76px]"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-gray-500 hover:bg-gray-200"
                      >
                        {isAz ? 'Ləğv et' : 'Отмена'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(item)}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isAz ? 'Yadda saxla' : 'Сохранить'}
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className={`p-4 flex items-center justify-between gap-4 hover:bg-gray-50/70 transition-colors ${
                    item.is_paid ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePaid(item)}
                      className="mt-0.5 text-gray-400 hover:text-emerald-600 transition-colors shrink-0"
                    >
                      {item.is_paid ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadSingleWord(item)}
                      title={isAz ? 'Word (.docx) yüklə' : 'Скачать Word (.docx)'}
                      className="p-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors shrink-0"
                    >
                      <Download className="w-4 h-4" />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-sm font-bold text-gray-900 ${item.is_paid ? 'line-through' : ''}`}>
                          {item.title}
                        </span>
                        {item.category && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                            {item.category}
                          </span>
                        )}
                      </div>
                      {item.note && (
                        <p className="text-xs text-gray-500 mt-1 break-words whitespace-pre-wrap leading-relaxed">{item.note}</p>
                      )}
                      <div className="flex items-center gap-1.5 text-[11px] text-gray-400 font-medium mt-1">
                        <Calendar className="w-3 h-3" />
                        <span>{item.expense_date}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {Number(item.amount || 0) > 0 ? (
                      <span className="text-base font-black text-gray-900">
                        ₼{Number(item.amount).toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                        {isAz ? 'Qeyd' : isRu ? 'Заметка' : 'Note'}
                      </span>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditDraft({
                            title: item.title || '',
                            amount: String(item.amount ?? ''),
                            category: item.category || '',
                            note: item.note || '',
                            expense_date: item.expense_date || todayISO(),
                          });
                        }}
                        className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminExpenseNotes;
