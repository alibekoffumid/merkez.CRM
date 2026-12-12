import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
} from 'react-native';
import { Calendar, ChevronLeft, ChevronRight, X, Check } from 'lucide-react-native';

interface DateRangePickerModalProps {
  visible: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  onClose: () => void;
  onApply: (start: string, end: string) => void;
  onSelectAllTime?: () => void;
}

const AZ_MONTHS = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun',
  'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr',
];

const AZ_MONTHS_SHORT = [
  'Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn',
  'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek',
];

const WEEKDAYS = ['B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B'];

function parseLocalDate(str: string): Date | null {
  if (!str) return null;
  const parts = str.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatAzDateShort(str: string): string {
  const d = parseLocalDate(str);
  if (!d) return '';
  return `${d.getDate()} ${AZ_MONTHS_SHORT[d.getMonth()]}`;
}

export function formatAzDateRangeLabel(start: string, end?: string): string {
  if (!start) return '';
  const startLabel = formatAzDateShort(start);
  if (!end || end === start) {
    const d = parseLocalDate(start);
    return d ? `${d.getDate()} ${AZ_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}` : startLabel;
  }
  return `${startLabel} - ${formatAzDateShort(end)}`;
}

export const DateRangePickerModal: React.FC<DateRangePickerModalProps> = ({
  visible,
  startDate,
  endDate,
  onClose,
  onApply,
  onSelectAllTime,
}) => {
  const now = new Date();
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [tempStart, setTempStart] = useState(startDate);
  const [tempEnd, setTempEnd] = useState(endDate);

  useEffect(() => {
    if (visible) {
      setTempStart(startDate);
      setTempEnd(endDate);
      const parsed = parseLocalDate(startDate);
      if (parsed) {
        setMonthIndex(parsed.getMonth());
        setYear(parsed.getFullYear());
      } else {
        const cur = new Date();
        setMonthIndex(cur.getMonth());
        setYear(cur.getFullYear());
      }
    }
  }, [visible, startDate, endDate]);

  const getDaysInMonth = (m: number, y: number) => new Date(y, m + 1, 0).getDate();
  const firstDayOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const daysInMonth = getDaysInMonth(monthIndex, year);

  const changeMonth = (offset: number) => {
    let nextMonth = monthIndex + offset;
    let nextYear = year;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setMonthIndex(nextMonth);
    setYear(nextYear);
  };

  const handleDayPress = (day: number) => {
    const clickedStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const clickedDate = new Date(year, monthIndex, day, 0, 0, 0, 0);

    if (!tempStart || (tempStart && tempEnd)) {
      setTempStart(clickedStr);
      setTempEnd('');
      return;
    }

    const startD = parseLocalDate(tempStart);
    if (startD && clickedDate < startD) {
      setTempStart(clickedStr);
      setTempEnd('');
    } else {
      setTempEnd(clickedStr);
    }
  };

  const startTime = parseLocalDate(tempStart)?.getTime() ?? null;
  const endTime = parseLocalDate(tempEnd)?.getTime() ?? null;
  const todayStr = toDateStr(new Date());

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDayOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Header matching ReportsScreen dark header accent */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <Calendar size={18} color="#fff" />
              </View>
              <View>
                <Text style={styles.headerTitle}>Tarix / Dövr Seçimi</Text>
                <Text style={styles.headerSub}>1 gün seçin və ya aralıq təyin edin</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <X size={18} color="#9CA3AF" />
            </TouchableOpacity>
          </View>

          {/* Selected Range Summary Pill */}
          <View style={styles.selectionBanner}>
            <Text style={styles.selectionBannerText}>
              {tempStart
                ? tempEnd && tempEnd !== tempStart
                  ? `Aralıq: ${formatAzDateRangeLabel(tempStart, tempEnd)}`
                  : `Seçilmiş gün: ${formatAzDateRangeLabel(tempStart)}`
                : 'Təqvimdən tarix seçin'}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setTempStart(todayStr);
                setTempEnd('');
                const t = new Date();
                setMonthIndex(t.getMonth());
                setYear(t.getFullYear());
              }}
              style={styles.todayChip}
            >
              <Text style={styles.todayChipText}>Bugün</Text>
            </TouchableOpacity>
          </View>

          {/* Month Navigation */}
          <View style={styles.monthRow}>
            <TouchableOpacity style={styles.navBtn} onPress={() => changeMonth(-1)}>
              <ChevronLeft size={18} color="#111827" />
            </TouchableOpacity>
            <Text style={styles.monthTitle}>
              {AZ_MONTHS[monthIndex]} {year}
            </Text>
            <TouchableOpacity style={styles.navBtn} onPress={() => changeMonth(1)}>
              <ChevronRight size={18} color="#111827" />
            </TouchableOpacity>
          </View>

          {/* Weekday Headers */}
          <View style={styles.weekdaysRow}>
            {WEEKDAYS.map((w) => (
              <Text key={w} style={styles.weekdayLabel}>
                {w}
              </Text>
            ))}
          </View>

          {/* Days Grid */}
          <View style={styles.grid}>
            {weeks.map((week, wIdx) => (
              <View key={`week-${wIdx}`} style={styles.weekRow}>
                {week.map((day, idx) => {
                  if (!day) {
                    return <View key={`empty-${wIdx}-${idx}`} style={styles.daySlot} />;
                  }

                  const cellDate = new Date(year, monthIndex, day, 0, 0, 0, 0);
                  const cellTime = cellDate.getTime();
                  const isStart = startTime !== null && startTime === cellTime;
                  const isEnd = endTime !== null && endTime === cellTime;
                  const isInRange =
                    startTime !== null &&
                    endTime !== null &&
                    cellTime > startTime &&
                    cellTime < endTime;
                  const isToday =
                    `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` === todayStr;

                  return (
                    <View key={`day-${day}`} style={styles.daySlot}>
                      <TouchableOpacity
                        style={[
                          styles.dayCell,
                          isInRange && styles.dayCellInRange,
                          (isStart || isEnd) && styles.dayCellSelected,
                          !isStart && !isEnd && isToday && styles.dayCellToday,
                        ]}
                        onPress={() => handleDayPress(day)}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            isInRange && styles.dayTextInRange,
                            (isStart || isEnd) && styles.dayTextSelected,
                          ]}
                        >
                          {day}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Footer Buttons */}
          <View style={styles.footer}>
            {onSelectAllTime && (
              <TouchableOpacity
                style={styles.allTimeBtn}
                onPress={() => {
                  onSelectAllTime();
                  onClose();
                }}
              >
                <Text style={styles.allTimeBtnText}>Bütün dövr</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => {
                setTempStart('');
                setTempEnd('');
              }}
            >
              <Text style={styles.clearBtnText}>Təmizlə</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.applyBtn, !tempStart && styles.applyBtnDisabled]}
              disabled={!tempStart}
              onPress={() => {
                if (!tempStart) return;
                onApply(tempStart, tempEnd || tempStart);
                onClose();
              }}
            >
              <Check size={15} color="#fff" />
              <Text style={styles.applyBtnText}>Tətbiq et</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 370,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    backgroundColor: '#111827',
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  headerSub: {
    fontSize: 11,
    color: '#9CA3AF',
    fontWeight: '600',
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#1F2937',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F3F4F6',
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  selectionBannerText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#111827',
    flex: 1,
  },
  todayChip: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  todayChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#111827',
  },
  weekdaysRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    color: '#9CA3AF',
    textTransform: 'uppercase',
  },
  grid: {
    paddingHorizontal: 12,
    gap: 4,
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  daySlot: {
    flex: 1,
    height: 44,
    padding: 2,
  },
  dayCell: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  dayCellSelected: {
    backgroundColor: '#111827',
  },
  dayCellInRange: {
    backgroundColor: '#DBEAFE',
    borderRadius: 8,
  },
  dayCellToday: {
    borderWidth: 1.5,
    borderColor: '#10B981',
  },
  dayText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1F2937',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  dayTextInRange: {
    color: '#1D4ED8',
    fontWeight: '800',
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    padding: 14,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    backgroundColor: '#F9FAFB',
  },
  allTimeBtn: {
    marginRight: 'auto',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
  },
  allTimeBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#374151',
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
  },
  applyBtnDisabled: {
    opacity: 0.45,
  },
  applyBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
