import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TrendingUp,
  Users,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Award,
  MinusCircle,
  ShoppingBag,
  RotateCcw,
  Calendar,
  Star,
  Briefcase,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { useUser } from '../../core/UserContext';
import DatePicker from '../../components/Common/DatePicker';
import DateRangePicker from '../../components/Common/DateRangePicker';
import Dropdown from '../../components/Common/Dropdown';
import { fetchDailySalesReportData } from '../../services/dailySalesReportService';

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

const toLocalISODate = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const RATING_CONFIG = {
  good: {
    az: 'Yaxşı',
    ru: 'Хорошо',
    en: 'Good',
    score: 100,
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    btnActive: 'bg-emerald-600 text-white border-emerald-600',
  },
  average: {
    az: 'Orta',
    ru: 'Средне',
    en: 'Average',
    score: 65,
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    btnActive: 'bg-amber-500 text-white border-amber-500',
  },
  poor: {
    az: 'Pis',
    ru: 'Плохо',
    en: 'Poor',
    score: 30,
    badge: 'bg-orange-50 text-orange-700 border-orange-200',
    btnActive: 'bg-orange-600 text-white border-orange-600',
  },
  failed: {
    az: 'Yerinə yetirmədi',
    ru: 'Не выполнил',
    en: 'Failed',
    score: 0,
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    btnActive: 'bg-rose-600 text-white border-rose-600',
  },
};

const StaffPerformancePanel = ({ staffList = [], onRefreshStaff }) => {
  const { i18n } = useTranslation();
  const { user, profile, refreshProfile } = useUser();
  const isAz = i18n.language === 'az';
  const isRu = i18n.language === 'ru';
  const ownerId = profile?.id || user?.id;

  const [sectionTab, setSectionTab] = useState('overview'); // 'overview' | 'tasks' | 'penalties'
  const [periodPreset, setPeriodPreset] = useState('today'); // 'today' | '7days' | 'month' | 'custom'
  const [customStart, setCustomStart] = useState(toLocalISODate());
  const [customEnd, setCustomEnd] = useState(toLocalISODate());

  const [reportTransactions, setReportTransactions] = useState([]);
  const [reportCancelled, setReportCancelled] = useState([]);
  const [loadingSales, setLoadingSales] = useState(false);

  const [tasks, setTasks] = useState([]);
  const [tasksFallback, setTasksFallback] = useState(false);
  const [pbList, setPbList] = useState([]);
  const [pbFallback, setPbFallback] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(true);

  // Task filter & form
  const [taskFilter, setTaskFilter] = useState('all'); // 'all' | 'pending' | 'overdue' | 'rated'
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [taskStaffId, setTaskStaffId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(toLocalISODate());
  const [savingTask, setSavingTask] = useState(false);

  // Penalty / Bonus form
  const [showPbForm, setShowPbForm] = useState(false);
  const [pbStaffId, setPbStaffId] = useState('');
  const [pbType, setPbType] = useState('bonus'); // 'bonus' | 'fine'
  const [pbAmount, setPbAmount] = useState('');
  const [pbReason, setPbReason] = useState('');
  const [pbDate, setPbDate] = useState(toLocalISODate());
  const [pbSyncSalary, setPbSyncSalary] = useState(true);
  const [savingPb, setSavingPb] = useState(false);

  const { rangeStart, rangeEnd } = useMemo(() => {
    const now = new Date();
    const today = toLocalISODate(now);
    if (periodPreset === 'today') return { rangeStart: today, rangeEnd: today };
    if (periodPreset === '7days') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return { rangeStart: toLocalISODate(d), rangeEnd: today };
    }
    if (periodPreset === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      return { rangeStart: toLocalISODate(first), rangeEnd: today };
    }
    return {
      rangeStart: customStart || today,
      rangeEnd: customEnd || customStart || today,
    };
  }, [periodPreset, customStart, customEnd]);

  // Fallback helpers on profiles.role_permissions
  const readFallbackKey = async (key) => {
    if (!ownerId) return [];
    const { data, error } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', ownerId)
      .maybeSingle();
    if (error) throw error;
    const arr = data?.role_permissions?.[key];
    return Array.isArray(arr) ? arr : [];
  };

  const writeFallbackKey = async (key, nextArr) => {
    if (!ownerId) return;
    const { data: row, error: rErr } = await supabase
      .from('profiles')
      .select('role_permissions')
      .eq('id', ownerId)
      .maybeSingle();
    if (rErr) throw rErr;
    const current = (row?.role_permissions && typeof row.role_permissions === 'object') ? row.role_permissions : {};
    const { error: uErr } = await supabase
      .from('profiles')
      .update({ role_permissions: { ...current, [key]: nextArr } })
      .eq('id', ownerId);
    if (uErr) throw uErr;
    if (typeof refreshProfile === 'function') refreshProfile();
  };

  const fetchTasksAndPb = async () => {
    if (!ownerId) return;
    setLoadingMeta(true);
    try {
      const [tasksRes, pbRes] = await Promise.all([
        supabase
          .from('staff_tasks')
          .select('*')
          .eq('user_id', ownerId)
          .order('due_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('staff_penalties_bonuses')
          .select('*')
          .eq('user_id', ownerId)
          .order('event_date', { ascending: false })
          .order('created_at', { ascending: false }),
      ]);

      if (tasksRes.error) {
        if (isMissingTableError(tasksRes.error)) {
          setTasksFallback(true);
          setTasks(await readFallbackKey('__staff_tasks'));
        } else {
          throw tasksRes.error;
        }
      } else {
        setTasksFallback(false);
        setTasks(Array.isArray(tasksRes.data) ? tasksRes.data : []);
      }

      if (pbRes.error) {
        if (isMissingTableError(pbRes.error)) {
          setPbFallback(true);
          setPbList(await readFallbackKey('__staff_penalties_bonuses'));
        } else {
          throw pbRes.error;
        }
      } else {
        setPbFallback(false);
        setPbList(Array.isArray(pbRes.data) ? pbRes.data : []);
      }
    } catch (err) {
      console.error('Error loading staff performance metadata:', err);
    } finally {
      setLoadingMeta(false);
    }
  };

  const fetchSalesForPeriod = async () => {
    if (!ownerId) return;
    setLoadingSales(true);
    try {
      const { data: whRows } = await supabase
        .from('warehouses')
        .select('id')
        .eq('user_id', ownerId);

      const whIds = (Array.isArray(whRows) ? whRows : []).map((w) => w.id).filter(Boolean);
      if (whIds.length === 0) {
        try {
          const activeWh = localStorage.getItem('warehouse_active_id');
          if (activeWh) whIds.push(activeWh);
        } catch {}
      }

      if (whIds.length === 0) {
        setReportTransactions([]);
        setReportCancelled([]);
        return;
      }

      const reports = await Promise.all(
        whIds.map((whId) =>
          fetchDailySalesReportData(
            supabase,
            ownerId,
            { startDate: rangeStart, endDate: rangeEnd },
            false,
            null,
            whId
          )
        )
      );

      const allTx = [];
      const allCancelled = [];
      for (const r of reports) {
        if (Array.isArray(r?.transactions)) allTx.push(...r.transactions);
        if (Array.isArray(r?.cancelledTransactions)) allCancelled.push(...r.cancelledTransactions);
      }

      setReportTransactions(allTx);
      setReportCancelled(allCancelled);
    } catch (err) {
      console.error('Error loading staff sales:', err);
      toast.error((isAz ? 'Satış statistikası yüklənmədi: ' : 'Ошибка загрузки продаж: ') + (err?.message || ''));
    } finally {
      setLoadingSales(false);
    }
  };

  useEffect(() => {
    fetchTasksAndPb();
  }, [ownerId]);

  useEffect(() => {
    fetchSalesForPeriod();
  }, [ownerId, rangeStart, rangeEnd]);

  useEffect(() => {
    if (staffList.length > 0) {
      if (!taskStaffId) setTaskStaffId(staffList[0].id);
      if (!pbStaffId) setPbStaffId(staffList[0].id);
    }
  }, [staffList]);

  // Compute per-staff sales, task ratings, bonuses/fines, and KPI score
  const staffMapByName = useMemo(() => {
    const map = new Map();
    for (const s of staffList) {
      if (s?.name) map.set(String(s.name).trim().toLowerCase(), s);
    }
    return map;
  }, [staffList]);

  const staffStats = useMemo(() => {
    const stats = {};
    for (const s of staffList) {
      stats[s.id] = {
        staff: s,
        salesTotal: 0,
        salesCount: 0,
        saleIds: new Set(),
        returnsCount: 0,
        channels: {},
        tasksTotal: 0,
        tasksPending: 0,
        ratings: { good: 0, average: 0, poor: 0, failed: 0 },
        bonuses: 0,
        fines: 0,
      };
    }

    // 1. Sales attribution from fetchDailySalesReportData
    const resolveStaffForSeller = (rawSeller) => {
      const sNorm = String(rawSeller || '').trim().toLowerCase();
      if (!sNorm) return null;
      if (staffMapByName.has(sNorm)) return staffMapByName.get(sNorm);
      for (const s of staffList) {
        const nameNorm = String(s?.name || '').trim().toLowerCase();
        if (nameNorm && (nameNorm.startsWith(sNorm) || sNorm.startsWith(nameNorm))) {
          return s;
        }
      }
      return null;
    };

    for (const tx of reportTransactions) {
      const staffObj = resolveStaffForSeller(tx.sellerName);
      if (!staffObj || !stats[staffObj.id]) continue;
      const st = stats[staffObj.id];
      st.salesTotal += Number(tx.total) || 0;
      st.salesCount += 1;
      const ch = String(tx.channel || 'Mağaza').trim();
      if (ch) st.channels[ch] = (st.channels[ch] || 0) + 1;
    }

    for (const cx of reportCancelled) {
      const staffObj = resolveStaffForSeller(cx.sellerName);
      if (!staffObj || !stats[staffObj.id]) continue;
      stats[staffObj.id].returnsCount += 1;
    }

    // 2. Tasks & ratings
    for (const t of tasks) {
      const st = stats[t.staff_id];
      if (!st) continue;
      st.tasksTotal += 1;
      if (t.rating && st.ratings[t.rating] !== undefined) {
        st.ratings[t.rating] += 1;
      } else {
        st.tasksPending += 1;
      }
    }

    // 3. Penalties & bonuses (filtered by selected period)
    for (const pb of pbList) {
      const st = stats[pb.staff_id];
      if (!st) continue;
      const dStr = String(pb.event_date || '').slice(0, 10);
      if (dStr && (dStr < rangeStart || dStr > rangeEnd)) continue;
      const amt = Number(pb.amount) || 0;
      if (pb.type === 'bonus') st.bonuses += amt;
      else st.fines += amt;
    }

    // Calculate KPI score
    return Object.values(stats)
      .map((st) => {
        const ratedCount =
          st.ratings.good + st.ratings.average + st.ratings.poor + st.ratings.failed;
        const avgTaskScore =
          ratedCount > 0
            ? (st.ratings.good * 100 +
                st.ratings.average * 65 +
                st.ratings.poor * 30) /
              ratedCount
            : null;
        return {
          ...st,
          avgCheck: st.salesCount > 0 ? st.salesTotal / st.salesCount : 0,
          avgTaskScore,
          ratedCount,
        };
      })
      .sort((a, b) => b.salesTotal - a.salesTotal || (b.avgTaskScore ?? -1) - (a.avgTaskScore ?? -1));
  }, [staffList, reportTransactions, reportCancelled, tasks, pbList, staffMapByName, rangeStart, rangeEnd]);

  const globalTotals = useMemo(() => {
    return staffStats.reduce(
      (acc, s) => {
        acc.sales += s.salesTotal;
        acc.checks += s.salesCount;
        acc.pendingTasks += s.tasksPending;
        acc.bonuses += s.bonuses;
        acc.fines += s.fines;
        acc.good += s.ratings.good;
        acc.failed += s.ratings.failed;
        return acc;
      },
      { sales: 0, checks: 0, pendingTasks: 0, bonuses: 0, fines: 0, good: 0, failed: 0 }
    );
  }, [staffStats]);

  // Task handlers
  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!taskStaffId || !taskTitle.trim()) {
      toast.error(isAz ? 'İşçi və tapşırıq adını seçin' : 'Выберите сотрудника и название задачи');
      return;
    }
    setSavingTask(true);
    const payload = {
      user_id: ownerId,
      staff_id: taskStaffId,
      title: taskTitle.trim(),
      description: taskDesc.trim(),
      due_date: taskDueDate || toLocalISODate(),
      status: 'pending',
      rating: null,
      rated_at: null,
    };
    try {
      if (tasksFallback) {
        const created = {
          ...payload,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          created_at: new Date().toISOString(),
        };
        const next = [created, ...tasks];
        await writeFallbackKey('__staff_tasks', next);
        setTasks(next);
      } else {
        const { data, error } = await supabase.from('staff_tasks').insert([payload]).select().single();
        if (error) throw error;
        if (data) setTasks((prev) => [data, ...prev]);
      }
      toast.success(isAz ? 'Tapşırıq təyin edildi' : 'Задача назначена');
      setTaskTitle('');
      setTaskDesc('');
      setShowTaskForm(false);
    } catch (err) {
      toast.error(err.message || 'Error');
    } finally {
      setSavingTask(false);
    }
  };

  const handleRateTask = async (task, ratingKey) => {
    const updated = {
      status: 'rated',
      rating: ratingKey,
      rated_at: new Date().toISOString(),
    };
    try {
      if (tasksFallback) {
        const next = tasks.map((t) => (t.id === task.id ? { ...t, ...updated } : t));
        await writeFallbackKey('__staff_tasks', next);
        setTasks(next);
      } else {
        const { error } = await supabase.from('staff_tasks').update(updated).eq('id', task.id);
        if (error) throw error;
        setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...updated } : t)));
      }
      toast.success(isAz ? 'Qiymətləndirildi' : 'Оценка сохранена');
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const handleDeleteTask = async (task) => {
    try {
      if (tasksFallback) {
        const next = tasks.filter((t) => t.id !== task.id);
        await writeFallbackKey('__staff_tasks', next);
        setTasks(next);
      } else {
        const { error } = await supabase.from('staff_tasks').delete().eq('id', task.id);
        if (error) throw error;
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
      }
      toast.success(isAz ? 'Silindi' : 'Удалено');
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  // Penalty / Bonus handlers
  const handleAddPb = async (e) => {
    e.preventDefault();
    const numAmt = Number(pbAmount);
    if (!pbStaffId || !numAmt || numAmt <= 0) {
      toast.error(isAz ? 'İşçi və məbləğ daxil edin' : 'Укажите сотрудника и сумму');
      return;
    }
    setSavingPb(true);
    let salaryTxId = null;

    try {
      if (pbSyncSalary) {
        const txType = pbType === 'bonus' ? 'bonus' : 'withdrawal';
        const txDesc = `${pbType === 'bonus' ? 'Bonus' : 'Cərimə'}: ${pbReason.trim() || '-'}`;
        const { data: txData, error: txErr } = await supabase
          .from('staff_transactions')
          .insert([{
            staff_id: pbStaffId,
            user_id: ownerId,
            type: txType,
            amount: numAmt,
            date: new Date(`${pbDate || toLocalISODate()}T12:00:00`).toISOString(),
            description: txDesc,
          }])
          .select()
          .single();
        if (txErr) throw txErr;
        salaryTxId = txData?.id || null;
        if (typeof onRefreshStaff === 'function') onRefreshStaff();
      }

      const payload = {
        user_id: ownerId,
        staff_id: pbStaffId,
        type: pbType,
        amount: numAmt,
        reason: pbReason.trim(),
        event_date: pbDate || toLocalISODate(),
        synced_to_salary: pbSyncSalary,
        salary_transaction_id: salaryTxId,
      };

      if (pbFallback) {
        const created = {
          ...payload,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          created_at: new Date().toISOString(),
        };
        const next = [created, ...pbList];
        await writeFallbackKey('__staff_penalties_bonuses', next);
        setPbList(next);
      } else {
        const { data, error } = await supabase.from('staff_penalties_bonuses').insert([payload]).select().single();
        if (error) throw error;
        if (data) setPbList((prev) => [data, ...prev]);
      }

      toast.success(
        pbType === 'bonus'
          ? (isAz ? 'Bonus əlavə edildi' : 'Бонус добавлен')
          : (isAz ? 'Cərimə əlavə edildi' : 'Штраф добавлен')
      );
      setPbAmount('');
      setPbReason('');
      setShowPbForm(false);
    } catch (err) {
      toast.error(err.message || 'Error');
    } finally {
      setSavingPb(false);
    }
  };

  const handleDeletePb = async (item) => {
    try {
      if (item.salary_transaction_id) {
        await supabase.from('staff_transactions').delete().eq('id', item.salary_transaction_id);
        if (typeof onRefreshStaff === 'function') onRefreshStaff();
      }
      if (pbFallback) {
        const next = pbList.filter((p) => p.id !== item.id);
        await writeFallbackKey('__staff_penalties_bonuses', next);
        setPbList(next);
      } else {
        const { error } = await supabase.from('staff_penalties_bonuses').delete().eq('id', item.id);
        if (error) throw error;
        setPbList((prev) => prev.filter((p) => p.id !== item.id));
      }
      toast.success(isAz ? 'Silindi' : 'Удалено');
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const todayStr = toLocalISODate();
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskFilter === 'pending') return t.status !== 'rated';
      if (taskFilter === 'rated') return t.status === 'rated';
      if (taskFilter === 'overdue') return t.status !== 'rated' && String(t.due_date || '') < todayStr;
      return true;
    });
  }, [tasks, taskFilter, todayStr]);

  const getStaffName = (id) => staffList.find((s) => s.id === id)?.name || '—';

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 space-y-5 bg-gray-50/40">
      {/* Top Controls: Period Selector + Sub-section Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-gray-100 shadow-xs">
        <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-lg w-max">
          {[
            { id: 'overview', az: 'Satış və Reytinq', ru: 'Продажи и Рейтинг' },
            { id: 'tasks', az: `Tapşırıqlar (${tasks.filter((t) => t.status !== 'rated').length})`, ru: `Задачи (${tasks.filter((t) => t.status !== 'rated').length})` },
            { id: 'penalties', az: 'Cərimə və Bonuslar', ru: 'Штрафы и Премии' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-all ${
                sectionTab === tab.id ? 'bg-merkez-blue text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {isAz ? tab.az : tab.ru}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'today', az: 'Bu gün', ru: 'Сегодня' },
            { id: '7days', az: 'Son 7 gün', ru: '7 дней' },
            { id: 'month', az: 'Bu ay', ru: 'Месяц' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriodPreset(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                periodPreset === p.id
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
              }`}
            >
              {isAz ? p.az : p.ru}
            </button>
          ))}
          <DateRangePicker
            variant="pill"
            active={periodPreset === 'custom'}
            startDate={customStart}
            endDate={customEnd}
            placeholder={isAz ? 'Tarix seç' : 'Выбрать дату'}
            onChange={(start, end) => {
              if (start) {
                setCustomStart(start);
                setCustomEnd(end || start);
                setPeriodPreset('custom');
              }
            }}
          />
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-gray-400 uppercase">
            <span>{isAz ? 'Heyət Satışı' : 'Продажи команды'}</span>
            <ShoppingBag className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-gray-900 mt-1">₼{globalTotals.sales.toFixed(2)}</div>
          <div className="text-[11px] font-semibold text-gray-400 mt-0.5">
            {globalTotals.checks} {isAz ? 'çek' : 'чеков'} • {rangeStart === rangeEnd ? rangeStart : `${rangeStart} → ${rangeEnd}`}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-gray-400 uppercase">
            <span>{isAz ? 'Gözləyən Tapşırıqlar' : 'Открытые задачи'}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1">{globalTotals.pendingTasks}</div>
          <div className="text-[11px] font-semibold text-gray-400 mt-0.5">
            {isAz ? `Yaxşı: ${globalTotals.good} | Yerinə yetirmədi: ${globalTotals.failed}` : `Хорошо: ${globalTotals.good} | Не выполнил: ${globalTotals.failed}`}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-gray-400 uppercase">
            <span>{isAz ? 'Bonuslar' : 'Премии / Бонусы'}</span>
            <Award className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-600 mt-1">+₼{globalTotals.bonuses.toFixed(2)}</div>
          <div className="text-[11px] font-semibold text-gray-400 mt-0.5">{isAz ? 'Seçilmiş dövr üzrə' : 'За выбранный период'}</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-gray-400 uppercase">
            <span>{isAz ? 'Cərimələr' : 'Штрафы'}</span>
            <MinusCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-600 mt-1">-₼{globalTotals.fines.toFixed(2)}</div>
          <div className="text-[11px] font-semibold text-gray-400 mt-0.5">{isAz ? 'Seçilmiş dövr üzrə' : 'За выбранный период'}</div>
        </div>
      </div>

      {/* SECTION 1: OVERVIEW / LEADERBOARD */}
      {sectionTab === 'overview' && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex items-center justify-between">
            <h3 className="text-sm font-black text-gray-900">
              {isAz ? 'İşçilərin Satış və KPI Göstəriciləri' : 'Показатели продаж и KPI сотрудников'}
            </h3>
            {loadingSales && <span className="text-xs font-semibold text-blue-600">{isAz ? 'Yenilənir...' : 'Загрузка...'}</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-gray-50/70 text-gray-400 uppercase tracking-wider border-b border-gray-100">
                  <th className="py-3 px-4 font-bold">{isAz ? 'İşçi' : 'Сотрудник'}</th>
                  <th className="py-3 px-4 font-bold">{isAz ? 'Satış (₼)' : 'Продажи (₼)'}</th>
                  <th className="py-3 px-4 font-bold">{isAz ? 'Çek / Orta' : 'Чеки / Средн.'}</th>
                  <th className="py-3 px-4 font-bold">{isAz ? 'Kanallar / Qaytarma' : 'Каналы / Возвраты'}</th>
                  <th className="py-3 px-4 font-bold">{isAz ? 'Tapşırıq Qiymətləri' : 'Оценки задач'}</th>
                  <th className="py-3 px-4 font-bold">{isAz ? 'Bonus / Cərimə' : 'Бонус / Штраф'}</th>
                  <th className="py-3 px-4 text-right font-bold">{isAz ? 'Əməliyyat' : 'Действия'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {staffStats.map((st, idx) => (
                  <tr key={st.staff.id} className="hover:bg-gray-50/60">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 text-[11px] font-black flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div>
                          <div className="font-black text-gray-900 text-sm">{st.staff.name}</div>
                          <div className="text-[11px] text-gray-400 font-semibold">{st.staff.role || 'Staff'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-black text-gray-900 text-sm">₼{st.salesTotal.toFixed(2)}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-gray-800">{st.salesCount} {isAz ? 'çek' : 'чек.'}</div>
                      <div className="text-[11px] text-gray-400">~₼{st.avgCheck.toFixed(2)}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(st.channels).slice(0, 3).map(([ch, cnt]) => (
                          <span key={ch} className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                            {ch}: {cnt}
                          </span>
                        ))}
                        {st.returnsCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px] font-bold">
                            {isAz ? 'Qaytarma' : 'Возврат'}: {st.returnsCount}
                          </span>
                        )}
                        {Object.keys(st.channels).length === 0 && st.returnsCount === 0 && <span className="text-gray-300">—</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-1">
                        {st.ratings.good > 0 && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px]">{RATING_CONFIG.good[isAz ? 'az' : 'ru']}: {st.ratings.good}</span>}
                        {st.ratings.average > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-bold text-[10px]">{RATING_CONFIG.average[isAz ? 'az' : 'ru']}: {st.ratings.average}</span>}
                        {st.ratings.poor > 0 && <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 font-bold text-[10px]">{RATING_CONFIG.poor[isAz ? 'az' : 'ru']}: {st.ratings.poor}</span>}
                        {st.ratings.failed > 0 && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold text-[10px]">{RATING_CONFIG.failed[isAz ? 'az' : 'ru']}: {st.ratings.failed}</span>}
                        {st.tasksPending > 0 && <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-bold text-[10px]">{isAz ? 'Gözləyir' : 'Ждёт'}: {st.tasksPending}</span>}
                        {st.tasksTotal === 0 && <span className="text-gray-300">—</span>}
                      </div>
                      {st.avgTaskScore !== null && (
                        <div className="text-[10px] font-black text-indigo-600 mt-1">KPI: {Math.round(st.avgTaskScore)}%</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col gap-0.5 font-bold">
                        {st.bonuses > 0 && <span className="text-emerald-600">+₼{st.bonuses.toFixed(2)}</span>}
                        {st.fines > 0 && <span className="text-rose-600">-₼{st.fines.toFixed(2)}</span>}
                        {st.bonuses === 0 && st.fines === 0 && <span className="text-gray-300">—</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTaskStaffId(st.staff.id);
                            setSectionTab('tasks');
                            setShowTaskForm(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px]"
                        >
                          + {isAz ? 'Tapşırıq' : 'Задача'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPbStaffId(st.staff.id);
                            setSectionTab('penalties');
                            setShowPbForm(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-[11px]"
                        >
                          + {isAz ? 'Bonus/Cərimə' : 'Бонус/Штраф'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 2: TASKS & RATINGS */}
      {sectionTab === 'tasks' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-gray-200">
              {[
                { id: 'all', az: 'Hamısı', ru: 'Все' },
                { id: 'pending', az: 'Gözləyir', ru: 'В работе' },
                { id: 'overdue', az: 'Gecikmiş', ru: 'Просрочено' },
                { id: 'rated', az: 'Qiymətləndirilib', ru: 'Оценено' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTaskFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    taskFilter === f.id ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  {isAz ? f.az : f.ru}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowTaskForm(!showTaskForm)}
              className="px-4 py-2 rounded-xl bg-merkez-blue hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {isAz ? 'Yeni Tapşırıq Ver' : 'Назначить задачу'}
            </button>
          </div>

          {showTaskForm && (
            <form onSubmit={handleAddTask} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'İşçi *' : 'Сотрудник *'}</label>
                  <Dropdown
                    value={taskStaffId}
                    onChange={(val) => setTaskStaffId(val)}
                    searchable
                    options={staffList.map((s) => ({ value: s.id, label: s.name }))}
                    className="w-full"
                    buttonClassName="rounded-lg px-3 py-2 text-sm font-bold h-[38px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Tapşırıq *' : 'Задача *'}</label>
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder={isAz ? 'Məs: Vitrin təmizliyi, Sayım...' : 'Напр.: Выкладка товара, Уборка...'}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Son tarix' : 'Срок'}</label>
                  <DatePicker
                    value={taskDueDate}
                    onChange={(val) => setTaskDueDate(val)}
                    buttonClassName="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Əlavə izah' : 'Описание'}</label>
                <input
                  type="text"
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder={isAz ? 'Detallar...' : 'Детали задания...'}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowTaskForm(false)} className="px-4 py-2 text-xs font-bold text-gray-500">
                  {isAz ? 'Ləğv et' : 'Отмена'}
                </button>
                <button type="submit" disabled={savingTask} className="px-5 py-2 rounded-lg bg-merkez-blue text-white text-xs font-bold">
                  {savingTask ? '...' : (isAz ? 'Təyin et' : 'Назначить')}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl border border-gray-100 shadow-xs divide-y divide-gray-100">
            {loadingMeta ? (
              <div className="p-8 text-center text-xs text-gray-400">{isAz ? 'Yüklənir...' : 'Загрузка...'}</div>
            ) : filteredTasks.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">{isAz ? 'Tapşırıq yoxdur.' : 'Задач пока нет.'}</div>
            ) : (
              filteredTasks.map((t) => {
                const isOverdue = t.status !== 'rated' && String(t.due_date || '') < todayStr;
                const ratingMeta = t.rating ? RATING_CONFIG[t.rating] : null;
                return (
                  <div key={t.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-gray-50/60">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 text-xs font-black">
                          {getStaffName(t.staff_id)}
                        </span>
                        <span className="text-sm font-bold text-gray-900">{t.title}</span>
                        {ratingMeta ? (
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-black ${ratingMeta.badge}`}>
                            {ratingMeta[isAz ? 'az' : 'ru']}
                          </span>
                        ) : isOverdue ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black">
                            {isAz ? 'Gecikib' : 'Просрочено'}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                            {isAz ? 'Gözləyir' : 'В работе'}
                          </span>
                        )}
                      </div>
                      {t.description && <p className="text-xs text-gray-500">{t.description}</p>}
                      <div className="text-[11px] text-gray-400 font-medium flex items-center gap-1.5">
                        <Calendar className="w-3 h-3" />
                        <span>{t.due_date}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {['good', 'average', 'poor', 'failed'].map((rk) => {
                        const cfg = RATING_CONFIG[rk];
                        const isActive = t.rating === rk;
                        return (
                          <button
                            key={rk}
                            type="button"
                            onClick={() => handleRateTask(t, rk)}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
                              isActive ? cfg.btnActive : 'bg-white border-gray-200 text-gray-600 hover:border-gray-400'
                            }`}
                          >
                            {cfg[isAz ? 'az' : 'ru']}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(t)}
                        className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg ml-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: PENALTIES & BONUSES */}
      {sectionTab === 'penalties' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowPbForm(!showPbForm)}
              className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {isAz ? 'Cərimə və ya Bonus yaz' : 'Добавить штраф / бонус'}
            </button>
          </div>

          {showPbForm && (
            <form onSubmit={handleAddPb} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'İşçi *' : 'Сотрудник *'}</label>
                  <Dropdown
                    value={pbStaffId}
                    onChange={(val) => setPbStaffId(val)}
                    searchable
                    options={staffList.map((s) => ({ value: s.id, label: s.name }))}
                    className="w-full"
                    buttonClassName="rounded-lg px-3 py-2 text-sm font-bold h-[38px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Növ' : 'Тип'}</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPbType('bonus')}
                      className={`py-2 rounded-lg text-xs font-bold border ${
                        pbType === 'bonus' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-gray-600 border-gray-200'
                      }`}
                    >
                      {isAz ? 'Bonus (+)' : 'Бонус (+)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPbType('fine')}
                      className={`py-2 rounded-lg text-xs font-bold border ${
                        pbType === 'fine' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-gray-600 border-gray-200'
                      }`}
                    >
                      {isAz ? 'Cərimə (-)' : 'Штраф (-)'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Məbləğ (₼) *' : 'Сумма (₼) *'}</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={pbAmount}
                    onChange={(e) => setPbAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Tarix' : 'Дата'}</label>
                  <DatePicker
                    value={pbDate}
                    onChange={(val) => setPbDate(val)}
                    buttonClassName="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-500 mb-1">{isAz ? 'Səbəb' : 'Причина'}</label>
                <input
                  type="text"
                  value={pbReason}
                  onChange={(e) => setPbReason(e.target.value)}
                  placeholder={isAz ? 'Məs: Gecikmə, Planı yerinə yetirmə...' : 'Напр.: Опоздание, Выполнение плана...'}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-medium"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700">
                  <input
                    type="checkbox"
                    checked={pbSyncSalary}
                    onChange={(e) => setPbSyncSalary(e.target.checked)}
                    className="rounded border-gray-300 text-merkez-blue focus:ring-merkez-blue"
                  />
                  <span>
                    {isAz
                      ? 'İşçinin maaş balansına da əlavə et (Məvaciblər)'
                      : 'Также учесть в балансе зарплаты (Məvaciblər)'}
                  </span>
                </label>

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowPbForm(false)} className="px-4 py-2 text-xs font-bold text-gray-500">
                    {isAz ? 'Ləğv et' : 'Отмена'}
                  </button>
                  <button type="submit" disabled={savingPb} className="px-5 py-2 rounded-lg bg-gray-900 text-white text-xs font-bold">
                    {savingPb ? '...' : (isAz ? 'Yadda saxla' : 'Сохранить')}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl border border-gray-100 shadow-xs divide-y divide-gray-100">
            {pbList.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                {isAz ? 'Hələ bonus və ya cərimə qeydi yoxdur.' : 'Записей о штрафах и бонусах пока нет.'}
              </div>
            ) : (
              pbList.map((item) => (
                <div key={item.id} className="p-4 flex items-center justify-between gap-4 hover:bg-gray-50/60">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 text-xs font-black">
                        {getStaffName(item.staff_id)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                        item.type === 'bonus' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}>
                        {item.type === 'bonus' ? (isAz ? 'Bonus' : 'Бонус') : (isAz ? 'Cərimə' : 'Штраф')}
                      </span>
                      {item.synced_to_salary && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                          {isAz ? 'Maaşa işlənib' : 'Учтено в зарплате'}
                        </span>
                      )}
                    </div>
                    {item.reason && <p className="text-xs text-gray-600">{item.reason}</p>}
                    <div className="text-[11px] text-gray-400 font-medium flex items-center gap-1.5">
                      <Calendar className="w-3 h-3" />
                      <span>{item.event_date}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`text-base font-black ${item.type === 'bonus' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {item.type === 'bonus' ? '+' : '-'}₼{(Number(item.amount) || 0).toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeletePb(item)}
                      className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffPerformancePanel;
