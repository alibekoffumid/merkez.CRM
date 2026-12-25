import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Plus, Trash2, Check, Pencil, X, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { supabase } from '../../supabaseClient';
import { BANK_LIST, BANK_RATES } from './paymentCalculators';

const CreditBanksManager = () => {
  const { i18n } = useTranslation();
  const isAz = i18n.language === 'az';
  const isRu = i18n.language === 'ru';

  const [tariffs, setTariffs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedBanks, setExpandedBanks] = useState({});

  // New Bank form state
  const [showAddBank, setShowAddBank] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [newRows, setNewRows] = useState([
    { months: 3, bank_percent: '4.0', tax_percent: '4.0', store_percent: '1.5' },
    { months: 6, bank_percent: '8.0', tax_percent: '4.0', store_percent: '1.5' },
    { months: 12, bank_percent: '14.0', tax_percent: '4.0', store_percent: '1.5' },
  ]);
  const [savingNewBank, setSavingNewBank] = useState(false);

  // Inline edit existing tariff row
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState({ bank_percent: '', tax_percent: '', store_percent: '' });

  // Add month to existing bank
  const [addingMonthForBank, setAddingMonthForBank] = useState(null);
  const [newMonthRow, setNewMonthRow] = useState({ months: '', bank_percent: '', tax_percent: '4.0', store_percent: '1.5' });

  const fetchTariffs = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('bank_credit_tariffs')
        .select('*')
        .order('bank_name', { ascending: true })
        .order('months', { ascending: true });
      if (error) throw error;
      setTariffs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching bank tariffs:', err);
      toast.error(isAz ? 'Bank tarifləri yüklənmədi' : 'Не удалось загрузить тарифы банков');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTariffs();
  }, []);

  const groupedBanks = useMemo(() => {
    const map = new Map();
    for (const row of tariffs) {
      const name = String(row.bank_name || '').trim();
      if (!name) continue;
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(row);
    }
    return Array.from(map.entries()).map(([bankName, rows]) => ({
      bankName,
      rows: rows.sort((a, b) => Number(a.months) - Number(b.months)),
    }));
  }, [tariffs]);

  const toggleExpand = (bankName) => {
    setExpandedBanks((prev) => ({ ...prev, [bankName]: !prev[bankName] }));
  };

  const handleSeedDefaults = async () => {
    const rowsToInsert = [];
    for (const bankName of BANK_LIST) {
      const rates = BANK_RATES[bankName] || {};
      const storeDefault = bankName.toLowerCase().includes('ferrum') ? 1.65 : 1.5;
      for (const [mStr, dec] of Object.entries(rates)) {
        rowsToInsert.push({
          bank_name: bankName,
          months: Number(mStr),
          bank_percent: Number((Number(dec) * 100).toFixed(2)),
          tax_percent: 4.0,
          store_percent: storeDefault,
        });
      }
    }
    if (rowsToInsert.length === 0) return;

    try {
      const { error } = await supabase
        .from('bank_credit_tariffs')
        .upsert(rowsToInsert, { onConflict: 'bank_name,months' });
      if (error) throw error;
      toast.success(isAz ? 'Standart banklar əlavə edildi' : 'Стандартные банки загружены');
      fetchTariffs();
    } catch (err) {
      console.error('Seed defaults error:', err);
      toast.error(err.message || 'Error');
    }
  };

  const handleAddNewBank = async () => {
    const cleanName = newBankName.trim();
    if (!cleanName) {
      toast.error(isAz ? 'Bank adını daxil edin' : 'Введите название банка');
      return;
    }
    const validRows = newRows
      .filter((r) => Number(r.months) > 0)
      .map((r) => ({
        bank_name: cleanName,
        months: Number(r.months),
        bank_percent: Number(r.bank_percent) || 0,
        tax_percent: Number(r.tax_percent) || 0,
        store_percent: Number(r.store_percent) || 0,
      }));

    if (validRows.length === 0) {
      toast.error(isAz ? 'Ən azı 1 müddət (ay) əlavə edin' : 'Добавьте хотя бы 1 срок (в месяцах)');
      return;
    }

    setSavingNewBank(true);
    try {
      const { error } = await supabase
        .from('bank_credit_tariffs')
        .upsert(validRows, { onConflict: 'bank_name,months' });
      if (error) throw error;

      toast.success(isAz ? `${cleanName} əlavə edildi` : `Банк "${cleanName}" добавлен`);
      setNewBankName('');
      setNewRows([
        { months: 3, bank_percent: '4.0', tax_percent: '4.0', store_percent: '1.5' },
        { months: 6, bank_percent: '8.0', tax_percent: '4.0', store_percent: '1.5' },
        { months: 12, bank_percent: '14.0', tax_percent: '4.0', store_percent: '1.5' },
      ]);
      setShowAddBank(false);
      setExpandedBanks((prev) => ({ ...prev, [cleanName]: true }));
      fetchTariffs();
    } catch (err) {
      console.error('Add bank error:', err);
      toast.error(err.message || 'Error');
    } finally {
      setSavingNewBank(false);
    }
  };

  const handleSaveEditRow = async (row) => {
    try {
      const { error } = await supabase
        .from('bank_credit_tariffs')
        .update({
          bank_percent: Number(editValues.bank_percent) || 0,
          tax_percent: Number(editValues.tax_percent) || 0,
          store_percent: Number(editValues.store_percent) || 0,
        })
        .eq('id', row.id);
      if (error) throw error;
      toast.success(isAz ? 'Yeniləndi' : 'Сохранено');
      setEditingId(null);
      fetchTariffs();
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const handleDeleteRow = async (row) => {
    try {
      const { error } = await supabase
        .from('bank_credit_tariffs')
        .delete()
        .eq('id', row.id);
      if (error) throw error;
      toast.success(isAz ? 'Silindi' : 'Удалено');
      fetchTariffs();
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const handleDeleteBank = async (bankName) => {
    const confirmText = isAz
      ? `"${bankName}" bankını və bütün tariflərini silmək istədiyinizə əminsiniz?`
      : `Удалить банк "${bankName}" и все его тарифы?`;
    if (!window.confirm(confirmText)) return;

    try {
      const { error } = await supabase
        .from('bank_credit_tariffs')
        .delete()
        .eq('bank_name', bankName);
      if (error) throw error;
      toast.success(isAz ? 'Bank silindi' : 'Банк удалён');
      fetchTariffs();
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  const handleAddMonthToBank = async (bankName) => {
    const m = Number(newMonthRow.months);
    if (!m || m <= 0) {
      toast.error(isAz ? 'Müddət (ay) daxil edin' : 'Укажите срок в месяцах');
      return;
    }
    try {
      const { error } = await supabase
        .from('bank_credit_tariffs')
        .upsert([{
          bank_name: bankName,
          months: m,
          bank_percent: Number(newMonthRow.bank_percent) || 0,
          tax_percent: Number(newMonthRow.tax_percent) || 0,
          store_percent: Number(newMonthRow.store_percent) || 0,
        }], { onConflict: 'bank_name,months' });
      if (error) throw error;
      toast.success(isAz ? 'Müddət əlavə edildi' : 'Срок добавлен');
      setAddingMonthForBank(null);
      setNewMonthRow({ months: '', bank_percent: '', tax_percent: '4.0', store_percent: '1.5' });
      fetchTariffs();
    } catch (err) {
      toast.error(err.message || 'Error');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-gray-900">
              {isAz ? 'Kredit Bankları və Tariflər' : isRu ? 'Банки и тарифы кредита' : 'Credit Banks & Tariffs'}
            </h3>
            <p className="text-xs text-gray-500 font-medium">
              {isAz
                ? 'Yeni banklar əlavə edin, ay müddətlərini və faizləri tənzimləyin (Veb + Mobil)'
                : isRu
                  ? 'Добавляйте новые банки, настраивайте сроки и проценты (Веб + Мобильное)'
                  : 'Add custom banks and configure installment months and rates (Web + Mobile)'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {groupedBanks.length === 0 && !loading && (
            <button
              onClick={handleSeedDefaults}
              className="px-3.5 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold flex items-center gap-1.5 transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isAz ? 'Standartları yüklə' : 'Загрузить стандартные'}
            </button>
          )}
          <button
            onClick={() => setShowAddBank(!showAddBank)}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            {isAz ? 'Yeni Bank' : isRu ? 'Добавить банк' : 'Add Bank'}
          </button>
        </div>
      </div>

      {/* Add New Bank Panel */}
      {showAddBank && (
        <div className="p-6 bg-indigo-50/40 border-b border-indigo-100 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black text-indigo-950">
              {isAz ? 'Yeni Kredit Bankı' : 'Новый банк кредитования'}
            </h4>
            <button onClick={() => setShowAddBank(false)} className="text-gray-400 hover:text-gray-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
              {isAz ? 'Bank / Kart adı' : 'Название банка / карты'}
            </label>
            <input
              type="text"
              placeholder="Например: Leocard, Ucard, Worldcard..."
              value={newBankName}
              onChange={(e) => setNewBankName(e.target.value)}
              className="w-full sm:max-w-sm px-3.5 py-2.5 rounded-lg border border-gray-200 bg-white text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                {isAz ? 'Tariflər (Ay / Bank % / Vergi % / Mağaza %)' : 'Тарифы (Месяцы / Банк % / Налог % / Магазин %)'}
              </span>
              <button
                type="button"
                onClick={() =>
                  setNewRows((prev) => [
                    ...prev,
                    { months: '', bank_percent: '0', tax_percent: '4.0', store_percent: '1.5' },
                  ])
                }
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAz ? 'Sətir əlavə et' : 'Добавить срок'}
              </button>
            </div>

            <div className="space-y-2">
              {newRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-5 gap-2 items-center bg-white p-2.5 rounded-lg border border-gray-200">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 mb-0.5">{isAz ? 'Ay' : 'Мес'}</label>
                    <input
                      type="number"
                      min="1"
                      value={row.months}
                      onChange={(e) => {
                        const copy = [...newRows];
                        copy[idx].months = e.target.value;
                        setNewRows(copy);
                      }}
                      className="w-full px-2 py-1.5 rounded bg-gray-50 border border-gray-200 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 mb-0.5">{isAz ? 'Bank %' : 'Банк %'}</label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.bank_percent}
                      onChange={(e) => {
                        const copy = [...newRows];
                        copy[idx].bank_percent = e.target.value;
                        setNewRows(copy);
                      }}
                      className="w-full px-2 py-1.5 rounded bg-gray-50 border border-gray-200 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 mb-0.5">{isAz ? 'Vergi %' : 'Налог %'}</label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.tax_percent}
                      onChange={(e) => {
                        const copy = [...newRows];
                        copy[idx].tax_percent = e.target.value;
                        setNewRows(copy);
                      }}
                      className="w-full px-2 py-1.5 rounded bg-gray-50 border border-gray-200 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 mb-0.5">{isAz ? 'Mağaza %' : 'Магазин %'}</label>
                    <input
                      type="number"
                      step="0.01"
                      value={row.store_percent}
                      onChange={(e) => {
                        const copy = [...newRows];
                        copy[idx].store_percent = e.target.value;
                        setNewRows(copy);
                      }}
                      className="w-full px-2 py-1.5 rounded bg-gray-50 border border-gray-200 text-xs font-bold"
                    />
                  </div>
                  <div className="flex justify-end pt-3">
                    <button
                      type="button"
                      onClick={() => setNewRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-red-500 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddBank(false)}
              className="px-4 py-2 rounded-lg text-xs font-bold text-gray-600 hover:bg-gray-200/60"
            >
              {isAz ? 'Ləğv et' : 'Отмена'}
            </button>
            <button
              type="button"
              disabled={savingNewBank}
              onClick={handleAddNewBank}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {savingNewBank ? '...' : (isAz ? 'Yadda saxla' : 'Сохранить банк')}
            </button>
          </div>
        </div>
      )}

      {/* Existing Banks List */}
      <div className="p-6 space-y-3">
        {loading ? (
          <div className="text-xs font-medium text-gray-400 py-4">
            {isAz ? 'Yüklənir...' : 'Загрузка...'}
          </div>
        ) : groupedBanks.length === 0 ? (
          <div className="text-sm text-gray-500 py-4">
            {isAz
              ? 'Verilənlər bazasında bank tarifi tapılmadı. Yeni bank əlavə edin və ya standartları yükləyin.'
              : 'В базе данных пока нет тарифов банков. Добавьте новый банк или загрузите стандартные.'}
          </div>
        ) : (
          groupedBanks.map(({ bankName, rows }) => {
            const isExpanded = !!expandedBanks[bankName];
            return (
              <div key={bankName} className="border border-gray-200 rounded-xl overflow-hidden">
                <div
                  onClick={() => toggleExpand(bankName)}
                  className="px-4 py-3.5 bg-gray-50/70 hover:bg-gray-100/70 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-black text-gray-900">{bankName}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                      {rows.map((r) => `${r.months} ay`).join(', ')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteBank(bankName);
                      }}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title={isAz ? 'Bankı sil' : 'Удалить банк'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-4 bg-white space-y-3">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-gray-400 uppercase tracking-wider border-b border-gray-100">
                            <th className="py-2 pr-3 font-bold">{isAz ? 'Müddət' : 'Срок'}</th>
                            <th className="py-2 px-3 font-bold">{isAz ? 'Bank %' : 'Банк %'}</th>
                            <th className="py-2 px-3 font-bold">{isAz ? 'Vergi %' : 'Налог %'}</th>
                            <th className="py-2 px-3 font-bold">{isAz ? 'Mağaza %' : 'Магазин %'}</th>
                            <th className="py-2 pl-3 text-right font-bold">{isAz ? 'Əməliyyat' : 'Действия'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {rows.map((row) => {
                            const isEditing = editingId === row.id;
                            return (
                              <tr key={row.id} className="hover:bg-gray-50/50">
                                <td className="py-2.5 pr-3 font-black text-gray-900">{row.months} ay</td>
                                <td className="py-2.5 px-3">
                                  {isEditing ? (
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={editValues.bank_percent}
                                      onChange={(e) => setEditValues({ ...editValues, bank_percent: e.target.value })}
                                      className="w-20 px-2 py-1 border rounded text-xs font-bold"
                                    />
                                  ) : (
                                    <span className="font-bold text-indigo-700">{row.bank_percent}%</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  {isEditing ? (
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={editValues.tax_percent}
                                      onChange={(e) => setEditValues({ ...editValues, tax_percent: e.target.value })}
                                      className="w-20 px-2 py-1 border rounded text-xs font-bold"
                                    />
                                  ) : (
                                    <span className="font-medium text-gray-700">{row.tax_percent}%</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  {isEditing ? (
                                    <input
                                      type="number"
                                      step="0.01"
                                      value={editValues.store_percent}
                                      onChange={(e) => setEditValues({ ...editValues, store_percent: e.target.value })}
                                      className="w-20 px-2 py-1 border rounded text-xs font-bold"
                                    />
                                  ) : (
                                    <span className="font-medium text-gray-700">{row.store_percent}%</span>
                                  )}
                                </td>
                                <td className="py-2.5 pl-3 text-right">
                                  {isEditing ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleSaveEditRow(row)}
                                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded"
                                      >
                                        <Check className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingId(null)}
                                        className="p-1.5 text-gray-400 hover:bg-gray-100 rounded"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingId(row.id);
                                          setEditValues({
                                            bank_percent: String(row.bank_percent ?? 0),
                                            tax_percent: String(row.tax_percent ?? 4.0),
                                            store_percent: String(row.store_percent ?? 1.5),
                                          });
                                        }}
                                        className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRow(row)}
                                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {addingMonthForBank === bankName ? (
                      <div className="grid grid-cols-5 gap-2 items-center bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                        <input
                          type="number"
                          placeholder={isAz ? 'Ay' : 'Мес'}
                          value={newMonthRow.months}
                          onChange={(e) => setNewMonthRow({ ...newMonthRow, months: e.target.value })}
                          className="px-2 py-1.5 rounded bg-white border border-gray-200 text-xs font-bold"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder={isAz ? 'Bank %' : 'Банк %'}
                          value={newMonthRow.bank_percent}
                          onChange={(e) => setNewMonthRow({ ...newMonthRow, bank_percent: e.target.value })}
                          className="px-2 py-1.5 rounded bg-white border border-gray-200 text-xs font-bold"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder={isAz ? 'Vergi %' : 'Налог %'}
                          value={newMonthRow.tax_percent}
                          onChange={(e) => setNewMonthRow({ ...newMonthRow, tax_percent: e.target.value })}
                          className="px-2 py-1.5 rounded bg-white border border-gray-200 text-xs font-bold"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder={isAz ? 'Mağaza %' : 'Магазин %'}
                          value={newMonthRow.store_percent}
                          onChange={(e) => setNewMonthRow({ ...newMonthRow, store_percent: e.target.value })}
                          className="px-2 py-1.5 rounded bg-white border border-gray-200 text-xs font-bold"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleAddMonthToBank(bankName)}
                            className="p-1.5 bg-indigo-600 text-white rounded hover:bg-indigo-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingMonthForBank(null)}
                            className="p-1.5 text-gray-500 hover:bg-gray-200 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAddingMonthForBank(bankName);
                          setNewMonthRow({
                            months: '',
                            bank_percent: '',
                            tax_percent: '4.0',
                            store_percent: bankName.toLowerCase().includes('ferrum') ? '1.65' : '1.5',
                          });
                        }}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 pt-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isAz ? 'Müddət (ay) əlavə et' : 'Добавить срок (месяцы)'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default CreditBanksManager;
