import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const ShimmerProgressContext = createContext<Animated.Value | null>(null);

/**
 * Provides a single synchronized shimmer animation driver for all child SkeletonBox elements.
 */
export const ShimmerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1250,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => anim.stop();
  }, [progress]);

  return (
    <ShimmerProgressContext.Provider value={progress}>
      {children}
    </ShimmerProgressContext.Provider>
  );
};

interface SkeletonBoxProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  baseColor?: string;
  highlightColor?: string;
}

/**
 * Single rectangular/circular skeleton placeholder with a smooth SVG linear-gradient shimmer sweep.
 */
export const SkeletonBox: React.FC<SkeletonBoxProps> = ({
  width = '100%',
  height = 14,
  borderRadius = 8,
  style,
  baseColor = '#E2E8F0',
  highlightColor = '#F8FAFC',
}) => {
  const contextProgress = useContext(ShimmerProgressContext);
  const localProgress = useRef(new Animated.Value(0)).current;
  const progress = contextProgress || localProgress;
  const [measuredWidth, setMeasuredWidth] = useState<number>(typeof width === 'number' ? width : 260);

  useEffect(() => {
    if (contextProgress) return;
    const anim = Animated.loop(
      Animated.timing(localProgress, {
        toValue: 1,
        duration: 1250,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => anim.stop();
  }, [contextProgress, localProgress]);

  const beamWidth = Math.max(80, Math.round(measuredWidth * 0.6));
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-beamWidth, measuredWidth + beamWidth * 0.25],
  });

  const gradId = useRef(`shimmer_${Math.random().toString(36).slice(2, 9)}`).current;

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - measuredWidth) > 4) {
          setMeasuredWidth(w);
        }
      }}
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: baseColor,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: beamWidth,
          transform: [{ translateX }],
        }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 100 10" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={highlightColor} stopOpacity="0" />
              <Stop offset="50%" stopColor={highlightColor} stopOpacity="0.85" />
              <Stop offset="100%" stopColor={highlightColor} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="10" fill={`url(#${gradId})`} />
        </Svg>
      </Animated.View>
    </View>
  );
};

/**
 * Shimmer skeleton mirroring DailySalesReportModal (Z-Hesabat) body layout.
 */
export const ZReportSkeleton: React.FC = () => (
  <ShimmerProvider>
    <View style={styles.zContainer}>
      {/* Meta strip */}
      <View style={styles.cardRow}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ flex: 1, gap: 6 }}>
            <SkeletonBox width="70%" height={9} borderRadius={4} />
            <SkeletonBox width="88%" height={13} borderRadius={5} />
          </View>
        ))}
      </View>

      {/* KPI cards */}
      <View style={styles.twoCol}>
        {[0, 1].map((i) => (
          <View key={i} style={[styles.card, { flex: 1, gap: 8 }]}>
            <SkeletonBox width="58%" height={10} borderRadius={4} />
            <SkeletonBox width="76%" height={22} borderRadius={7} />
            <SkeletonBox width="45%" height={10} borderRadius={4} />
          </View>
        ))}
      </View>

      {/* Kassa card */}
      <View style={[styles.card, { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD', gap: 10 }]}>
        <View style={styles.spaceBetween}>
          <SkeletonBox width={130} height={14} borderRadius={6} baseColor="#BAE6FD" highlightColor="#E0F2FE" />
          <SkeletonBox width={86} height={24} borderRadius={8} baseColor="#BAE6FD" highlightColor="#E0F2FE" />
        </View>
        <View style={styles.grid2}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.miniTile}>
              <SkeletonBox width="62%" height={9} borderRadius={4} />
              <SkeletonBox width="74%" height={16} borderRadius={6} />
            </View>
          ))}
        </View>
      </View>

      {/* Payment breakdown */}
      <View style={[styles.card, { gap: 10 }]}>
        <View style={styles.spaceBetween}>
          <SkeletonBox width={150} height={14} borderRadius={6} />
          <SkeletonBox width={70} height={14} borderRadius={6} />
        </View>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.spaceBetween, { paddingVertical: 4 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <SkeletonBox width={10} height={10} borderRadius={5} />
              <SkeletonBox width={110} height={12} borderRadius={5} />
            </View>
            <SkeletonBox width={64} height={12} borderRadius={5} />
          </View>
        ))}
      </View>

      {/* Product/Receipt rows */}
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.card, { gap: 8 }]}>
          <View style={styles.spaceBetween}>
            <SkeletonBox width="64%" height={14} borderRadius={6} />
            <SkeletonBox width={66} height={15} borderRadius={6} />
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <SkeletonBox width={76} height={18} borderRadius={6} />
            <SkeletonBox width={92} height={18} borderRadius={6} />
            <SkeletonBox width={46} height={18} borderRadius={6} />
          </View>
        </View>
      ))}
    </View>
  </ShimmerProvider>
);

/**
 * Shimmer skeleton mirroring ReportsScreen analytics dashboard.
 */
export const ReportsSkeleton: React.FC = () => (
  <ShimmerProvider>
    <View style={styles.reportsContainer}>
      <SkeletonBox width={210} height={15} borderRadius={6} />

      <View style={styles.twoCol}>
        {[0, 1].map((i) => (
          <View key={i} style={[styles.card, { flex: 1, gap: 8 }]}>
            <View style={styles.spaceBetween}>
              <SkeletonBox width={30} height={30} borderRadius={9} />
              <SkeletonBox width={48} height={14} borderRadius={6} />
            </View>
            <SkeletonBox width="75%" height={20} borderRadius={6} />
            <SkeletonBox width="55%" height={10} borderRadius={4} />
          </View>
        ))}
      </View>

      <View style={styles.twoCol}>
        {[0, 1].map((i) => (
          <View key={i} style={[styles.card, { flex: 1, gap: 8 }]}>
            <SkeletonBox width="60%" height={10} borderRadius={4} />
            <SkeletonBox width="72%" height={18} borderRadius={6} />
          </View>
        ))}
      </View>

      {/* Chart placeholder card */}
      <View style={[styles.card, { gap: 12 }]}>
        <View style={styles.spaceBetween}>
          <SkeletonBox width={160} height={14} borderRadius={6} />
          <SkeletonBox width={60} height={22} borderRadius={8} />
        </View>
        <View style={styles.chartBars}>
          {[52, 86, 42, 96, 68, 78, 48].map((h, idx) => (
            <View key={idx} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <SkeletonBox width="72%" height={h} borderRadius={6} />
              <SkeletonBox width="60%" height={8} borderRadius={4} />
            </View>
          ))}
        </View>
      </View>

      {/* Channel / payment rows */}
      <View style={[styles.card, { gap: 10 }]}>
        <SkeletonBox width={170} height={14} borderRadius={6} />
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ gap: 6 }}>
            <View style={styles.spaceBetween}>
              <SkeletonBox width={120} height={12} borderRadius={5} />
              <SkeletonBox width={70} height={12} borderRadius={5} />
            </View>
            <SkeletonBox width="100%" height={7} borderRadius={4} />
          </View>
        ))}
      </View>
    </View>
  </ShimmerProvider>
);

export type ListSkeletonVariant = 'product' | 'history' | 'repair' | 'rental' | 'staff' | 'form';

interface ListCardsSkeletonProps {
  variant?: ListSkeletonVariant;
  count?: number;
  withKpiHeader?: boolean;
  noPadding?: boolean;
}

const ListCardsContent: React.FC<ListCardsSkeletonProps> = ({
  variant = 'product',
  count = 6,
  withKpiHeader = false,
  noPadding = false,
}) => {
  const items = Array.from({ length: count }, (_, i) => i);

  if (variant === 'form') {
    return (
      <View style={[styles.listContainer, noPadding && { padding: 0 }]}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[styles.card, { gap: 12, padding: 14 }]}>
            <SkeletonBox width={140} height={13} borderRadius={5} />
            <SkeletonBox width="100%" height={40} borderRadius={10} />
            <View style={styles.twoCol}>
              <SkeletonBox width="48%" height={36} borderRadius={10} />
              <SkeletonBox width="48%" height={36} borderRadius={10} />
            </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={[styles.listContainer, noPadding && { padding: 0 }]}>
      {withKpiHeader && (
        <View style={styles.twoCol}>
          {[0, 1].map((i) => (
            <View key={i} style={[styles.card, { flex: 1, gap: 8 }]}>
              <SkeletonBox width={28} height={28} borderRadius={8} />
              <SkeletonBox width="55%" height={10} borderRadius={4} />
              <SkeletonBox width="45%" height={19} borderRadius={6} />
            </View>
          ))}
        </View>
      )}

      {items.map((idx) => (
        <View key={idx} style={[styles.card, { gap: 10, padding: 14 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {(variant === 'history' || variant === 'staff' || variant === 'repair') && (
              <SkeletonBox width={40} height={40} borderRadius={variant === 'staff' ? 20 : 12} />
            )}
            <View style={{ flex: 1, gap: 7 }}>
              <View style={styles.spaceBetween}>
                <SkeletonBox width={variant === 'product' ? '66%' : '58%'} height={14} borderRadius={6} />
                <SkeletonBox width={variant === 'staff' ? 68 : 60} height={18} borderRadius={8} />
              </View>
              <View style={styles.spaceBetween}>
                <SkeletonBox width="46%" height={11} borderRadius={5} />
                {variant === 'product' ? (
                  <SkeletonBox width={54} height={18} borderRadius={7} />
                ) : variant === 'rental' || variant === 'history' ? (
                  <SkeletonBox width={72} height={12} borderRadius={5} />
                ) : null}
              </View>
            </View>
          </View>
          {(variant === 'product' || variant === 'history' || variant === 'rental') && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <SkeletonBox width={78} height={20} borderRadius={7} />
              <SkeletonBox width={90} height={20} borderRadius={7} />
              {variant === 'rental' && <SkeletonBox width={64} height={20} borderRadius={7} />}
            </View>
          )}
        </View>
      ))}
    </View>
  );
};

/**
 * Parameterized shimmer skeleton for list & settings screens (Warehouse, Operations, Repairs, Rentals, Staff, Printer).
 */
export const ListCardsSkeleton: React.FC<ListCardsSkeletonProps> = (props) => (
  <ShimmerProvider>
    <ListCardsContent {...props} />
  </ShimmerProvider>
);

/**
 * Full-screen shimmer skeleton shown during initial app authentication/bootstrap.
 */
export const AppBootstrapSkeleton: React.FC = () => (
  <ShimmerProvider>
    <View style={styles.bootstrapWrap}>
      {/* Fake top header */}
      <View style={styles.bootstrapHeader}>
        <View style={{ gap: 6 }}>
          <SkeletonBox width={150} height={16} borderRadius={6} />
          <SkeletonBox width={110} height={11} borderRadius={5} />
        </View>
        <SkeletonBox width={38} height={38} borderRadius={12} />
      </View>
      <View style={{ paddingHorizontal: 16, gap: 12, flex: 1 }}>
        <SkeletonBox width="100%" height={44} borderRadius={12} />
        <ListCardsContent variant="product" count={5} noPadding />
      </View>
    </View>
  </ShimmerProvider>
);

const styles = StyleSheet.create({
  zContainer: { padding: 14, gap: 12 },
  reportsContainer: { gap: 12, paddingTop: 4 },
  listContainer: { padding: 14, gap: 10 },
  bootstrapWrap: { flex: 1, backgroundColor: '#F3F4F6', paddingTop: 52 },
  bootstrapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  spaceBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniTile: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: '#E0F2FE',
  },
  chartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 112,
    gap: 8,
    paddingTop: 8,
  },
});
