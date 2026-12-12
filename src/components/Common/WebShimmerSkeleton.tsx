import React from 'react';

export type WebSkeletonVariant = 'reports' | 'table' | 'cards' | 'grid' | 'timeline' | 'page';

interface WebShimmerSkeletonProps {
  variant?: WebSkeletonVariant;
  rows?: number;
  cols?: number;
  withKpi?: boolean;
  className?: string;
}

/**
 * Shared web Shimmer skeleton using CSS `.shimmer-element` keyframe animation from `src/index.css`.
 */
export const WebShimmerSkeleton: React.FC<WebShimmerSkeletonProps> = ({
  variant = 'table',
  rows = 6,
  cols = 5,
  withKpi = false,
  className = '',
}) => {
  const rowItems = Array.from({ length: rows }, (_, i) => i);
  const colItems = Array.from({ length: cols }, (_, i) => i);

  if (variant === 'reports') {
    return (
      <div className={`w-full space-y-5 p-4 sm:p-5 bg-white rounded-xl border border-gray-100 ${className}`}>
        {/* 4 KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-4 rounded-2xl border border-gray-100 bg-slate-50/40 space-y-3">
              <div className="flex items-center justify-between">
                <div className="h-3 w-24 rounded shimmer-element" />
                <div className="w-8 h-8 rounded-xl shimmer-element" />
              </div>
              <div className="h-7 w-28 rounded-lg shimmer-element" />
              <div className="h-2.5 w-20 rounded shimmer-element opacity-75" />
            </div>
          ))}
        </div>

        {/* Main Chart + Payment Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 p-5 rounded-2xl border border-gray-100 space-y-4">
            <div className="flex items-center justify-between">
              <div className="h-4 w-44 rounded shimmer-element" />
              <div className="h-7 w-28 rounded-lg shimmer-element" />
            </div>
            <div className="h-52 flex items-end gap-3 pt-4">
              {[42, 74, 55, 92, 68, 84, 48, 76, 62, 88].map((pct, idx) => (
                <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div
                    className="w-full max-w-[34px] rounded-t-lg shimmer-element"
                    style={{ height: `${pct}%` }}
                  />
                  <div className="h-2 w-8 rounded shimmer-element opacity-75" />
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-2xl border border-gray-100 space-y-3.5">
            <div className="h-4 w-36 rounded shimmer-element" />
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-2 py-1">
                <div className="flex items-center justify-between">
                  <div className="h-3 w-28 rounded shimmer-element" />
                  <div className="h-3 w-16 rounded shimmer-element" />
                </div>
                <div className="h-2 w-full rounded-full shimmer-element" />
              </div>
            ))}
          </div>
        </div>

        {/* Table rows preview */}
        <div className="p-5 rounded-2xl border border-gray-100 space-y-3">
          <div className="h-4 w-48 rounded shimmer-element" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between py-2.5 border-b border-gray-50 last:border-0 gap-4">
              <div className="h-3.5 w-1/3 rounded shimmer-element" />
              <div className="h-3.5 w-1/5 rounded shimmer-element" />
              <div className="h-3.5 w-20 rounded shimmer-element" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'grid') {
    return (
      <div className={`w-full space-y-4 ${className}`}>
        {withKpi && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-100 p-4 flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl shimmer-element shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-2.5 w-20 rounded shimmer-element" />
                  <div className="h-5 w-16 rounded shimmer-element" />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {rowItems.map((idx) => (
            <div key={idx} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full shimmer-element shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-3/4 rounded shimmer-element" />
                  <div className="h-2.5 w-1/2 rounded shimmer-element opacity-75" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-gray-50">
                <div className="h-5 w-20 rounded-full shimmer-element" />
                <div className="h-6 w-16 rounded-lg shimmer-element" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'timeline') {
    return (
      <div className={`space-y-3 ${className}`}>
        {rowItems.map((idx) => (
          <div key={idx} className="flex gap-3 p-3 rounded-xl border border-gray-100 bg-white">
            <div className="w-9 h-9 rounded-full shimmer-element shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between gap-4">
                <div className="h-3.5 w-40 rounded shimmer-element" />
                <div className="h-3.5 w-20 rounded shimmer-element" />
              </div>
              <div className="h-2.5 w-2/3 rounded shimmer-element opacity-75" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'cards') {
    return (
      <div className={`space-y-3 ${className}`}>
        {rowItems.map((idx) => (
          <div key={idx} className="bg-white border border-gray-100 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1">
                <div className="w-9 h-9 rounded-lg shimmer-element shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-48 max-w-full rounded shimmer-element" />
                  <div className="h-2.5 w-32 rounded shimmer-element opacity-75" />
                </div>
              </div>
              <div className="h-6 w-20 rounded-lg shimmer-element shrink-0" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'page') {
    return (
      <div className={`w-full p-4 space-y-4 ${className}`}>
        <div className="h-12 w-full rounded-2xl shimmer-element" />
        <WebShimmerSkeleton variant="reports" />
      </div>
    );
  }

  // Default: 'table'
  return (
    <div className={`w-full overflow-hidden ${className}`}>
      <div className="divide-y divide-gray-100">
        {/* Header bar placeholder */}
        <div className="bg-gray-50/80 px-5 py-3.5 flex items-center gap-4">
          {colItems.map((c) => (
            <div
              key={c}
              className="h-2.5 rounded shimmer-element flex-1"
              style={{ maxWidth: c === 0 ? '26%' : undefined }}
            />
          ))}
        </div>
        {/* Rows */}
        {rowItems.map((r) => (
          <div key={r} className="px-5 py-4 flex items-center gap-4 bg-white">
            {colItems.map((c) => (
              <div key={c} className="flex-1">
                <div
                  className={`rounded-md shimmer-element ${c === 0 ? 'h-4 w-4/5' : 'h-3.5 w-3/5'}`}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export default WebShimmerSkeleton;
