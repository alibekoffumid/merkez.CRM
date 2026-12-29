import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface DateRangePickerProps {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  onChange: (start: string, end: string) => void;
  label?: string;
  placeholder?: string;
  position?: 'top' | 'bottom' | 'auto';
  className?: string;
  variant?: 'default' | 'pill';
  active?: boolean;
  onSelectAllTime?: () => void;
  allTimeLabel?: string;
  customTrigger?: (opts: {
    isOpen: boolean;
    toggle: () => void;
    startDate: string;
    endDate: string;
  }) => React.ReactNode;
}

const parseLocalDateStr = (dateStr: string): Date | null => {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
};

const DateRangePicker: React.FC<DateRangePickerProps> = ({ 
  startDate, 
  endDate, 
  onChange, 
  label, 
  placeholder = 'Select date range',
  position = 'auto',
  className,
  variant = 'default',
  active = false,
  onSelectAllTime,
  allTimeLabel,
  customTrigger
}) => {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [monthIndex, setMonthIndex] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  
  // Internal state to hold temporary selection before "Apply"
  const [tempStart, setTempStart] = useState(startDate);
  const [tempEnd, setTempEnd] = useState(endDate);

  useEffect(() => {
    setTempStart(startDate);
    setTempEnd(endDate);
    const parsed = parseLocalDateStr(startDate);
    if (parsed) {
      setMonthIndex(parsed.getMonth());
      setYear(parsed.getFullYear());
    }
  }, [startDate, endDate]);

  const [coords, setCoords] = useState({ top: 0, left: 0, isTop: false });
  const popupRef = useRef<HTMLDivElement>(null);

  const updateCoords = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const shouldOpenTop = position === 'top' || (position === 'auto' && spaceBelow < 340 && spaceAbove > spaceBelow);
      
      const popupWidth = 300;
      let left = rect.left;
      if (left + popupWidth > window.innerWidth - 12) {
        left = Math.max(12, rect.right - popupWidth);
      }

      setCoords({
        top: shouldOpenTop ? rect.top : rect.bottom,
        left: Math.max(12, left),
        isTop: shouldOpenTop
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      updateCoords();
      window.addEventListener('scroll', updateCoords, true);
      window.addEventListener('resize', updateCoords);

      const handleClickOutside = (event: MouseEvent) => {
        const target = event.target as Node;
        if (
          containerRef.current && !containerRef.current.contains(target) &&
          popupRef.current && !popupRef.current.contains(target)
        ) {
          setIsOpen(false);
        }
      };

      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        window.removeEventListener('scroll', updateCoords, true);
        window.removeEventListener('resize', updateCoords);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [isOpen]);

  const monthsList = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december'
  ];

  const getDaysInMonth = (m: number, y: number) => {
    if (m === 1) return (y % 4 === 0) ? 29 : 28;
    return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];
  };

  const changeMonth = (offset: number) => {
    let newMonth = monthIndex + offset;
    let newYear = year;
    if (newMonth < 0) {
      newMonth = 11;
      newYear--;
    } else if (newMonth > 11) {
      newMonth = 0;
      newYear++;
    }
    setMonthIndex(newMonth);
    setYear(newYear);
  };

  const handleDateClick = (day: number) => {
    const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const clickedDate = new Date(year, monthIndex, day);
    clickedDate.setHours(0, 0, 0, 0);

    if (!tempStart || (tempStart && tempEnd)) {
      setTempStart(dateStr);
      setTempEnd('');
    } else {
      const start = parseLocalDateStr(tempStart);
      if (start && clickedDate < start) {
        setTempStart(dateStr);
        setTempEnd('');
      } else {
        setTempEnd(dateStr);
      }
    }
  };

  const formatDateDisplay = (dateStr: string) => {
    const date = parseLocalDateStr(dateStr);
    if (!date) return '';
    const monthKey = monthsList[date.getMonth()];
    const monthName = t(`common.months.${monthKey}`).slice(0, 3);
    const day = date.getDate();
    return `${day} ${monthName}`;
  };

  const daysInCurrentMonth = getDaysInMonth(monthIndex, year);
  const firstDayOfMonth = (new Date(year, monthIndex, 1).getDay() + 6) % 7;

  return (
    <div className={variant === 'pill' ? 'relative inline-block' : 'relative w-full'} ref={containerRef}>
      {label && variant !== 'pill' && (
        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-2 mb-2 block">
          {label}
        </label>
      )}
      <div className="relative group">
        {customTrigger ? (
          customTrigger({
            isOpen,
            toggle: () => setIsOpen(!isOpen),
            startDate,
            endDate
          })
        ) : variant === 'pill' ? (
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
              active
                ? 'bg-merkez-blue text-white shadow-sm font-black'
                : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100/70'
            } ${className || ''}`}
          >
            <CalendarIcon className={`w-3.5 h-3.5 ${active ? 'text-blue-600' : 'text-gray-400'}`} />
            <span>
              {active && startDate
                ? (endDate && endDate !== startDate
                    ? `${formatDateDisplay(startDate)} - ${formatDateDisplay(endDate)}`
                    : formatDateDisplay(startDate))
                : placeholder}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              className={`w-full px-4 pl-12 bg-gray-50 border border-gray-100 rounded-lg hover:border-merkez-blue hover:bg-white focus:border-merkez-blue focus:ring-4 focus:ring-merkez-blue/10 outline-none transition-all font-bold text-gray-900 text-left flex items-center justify-between shadow-sm group ${className || 'py-2.5 text-sm'}`}
            >
              <CalendarIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 group-hover:text-merkez-blue transition-colors" />
              <span className={startDate ? 'text-gray-900' : 'text-gray-400 font-medium'}>
                {startDate ? (
                  endDate ? (startDate === endDate ? formatDateDisplay(startDate) : `${formatDateDisplay(startDate)} - ${formatDateDisplay(endDate)}`) : `${formatDateDisplay(startDate)}...`
                ) : placeholder}
              </span>
            </button>
            {(startDate || endDate) && (
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('', '');
                  setTempStart('');
                  setTempEnd('');
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-1 hover:bg-gray-100 rounded-full text-gray-400 hover:text-red-500 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </>
        )}
        {isOpen && createPortal(
          <div 
            ref={popupRef}
            className={`fixed z-[99999] bg-white border border-gray-100 rounded-2xl shadow-[0_16px_48px_-8px_rgba(0,0,0,0.22)] p-4 w-[295px] animate-in fade-in duration-150 ${coords.isTop ? 'slide-in-from-bottom-2 origin-bottom' : 'slide-in-from-top-2 origin-top'} zoom-in-95`}
            style={{
              top: coords.isTop ? 'auto' : `${coords.top + 6}px`,
              bottom: coords.isTop ? `${window.innerHeight - coords.top + 6}px` : 'auto',
              left: `${coords.left}px`,
            }}
          >
            <div className="flex justify-between items-center mb-2.5">
              <span className="text-xs font-black text-gray-900 uppercase tracking-tight">
                {t(`common.months.${monthsList[monthIndex]}`)} {year}
              </span>
              <div className="flex gap-0.5">
                <button onClick={() => changeMonth(-1)} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => changeMonth(1)} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-black text-gray-400 mb-2 uppercase tracking-widest">
              {['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => (
                <div key={d}>{t(`common.weekdays.${d}`)}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstDayOfMonth }).map((_, i) => (
                <div key={`empty-${i}`} />
              ))}
              {Array.from({ length: daysInCurrentMonth }, (_, i) => i + 1).map(day => {
                const cellDate = new Date(year, monthIndex, day);
                cellDate.setHours(0, 0, 0, 0);
                const cellTime = cellDate.getTime();
                
                const startD = parseLocalDateStr(tempStart);
                const endD = parseLocalDateStr(tempEnd);

                const isStart = startD && startD.getTime() === cellTime;
                const isEnd = endD && endD.getTime() === cellTime;
                const isInRange = startD && endD && cellTime > startD.getTime() && cellTime < endD.getTime();
                
                let classes = 'h-[30px] w-full flex items-center justify-center text-xs font-bold rounded-lg transition-all cursor-pointer ';
                if (isStart || isEnd) {
                  classes += 'bg-merkez-blue text-white shadow-lg shadow-merkez-blue/20';
                } else if (isInRange) {
                  classes += 'bg-blue-50 text-merkez-blue';
                } else {
                  classes += 'text-gray-700 hover:bg-gray-100';
                }

                return (
                  <div 
                    key={day}
                    onClick={() => handleDateClick(day)}
                    className={classes}
                  >
                    {day}
                  </div>
                );
              })}
            </div>

            <div className="mt-3.5 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button 
                  type="button"
                  onClick={() => {
                    setTempStart('');
                    setTempEnd('');
                  }}
                  className="text-xs font-bold text-gray-400 hover:text-red-500 transition-colors"
                >
                  {t('restaurant.clear') || 'Təmizlə'}
                </button>
                {onSelectAllTime && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAllTime();
                      setIsOpen(false);
                    }}
                    className="text-[11px] font-bold px-2 py-1 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
                  >
                    {allTimeLabel || 'Bütün dövr'}
                  </button>
                )}
              </div>
              <button 
                type="button"
                disabled={variant === 'pill' && !tempStart}
                onClick={() => {
                  const finalEnd = variant === 'pill' ? (tempEnd || tempStart) : tempEnd;
                  onChange(tempStart, finalEnd);
                  setIsOpen(false);
                }}
                className="bg-merkez-blue text-white px-4 py-2 rounded-xl text-xs font-bold shadow-lg shadow-merkez-blue/20 hover:bg-blue-600 transition-all active:scale-95 disabled:opacity-40"
              >
                {t('restaurant.applyRange') || 'Tətbiq et'}
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
};

export default DateRangePicker;
