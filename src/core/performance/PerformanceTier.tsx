import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  getDevicePerformanceTier,
  type DevicePerformanceTier,
} from '../../native/bridge';

/**
 * 设备性能档位上下文。
 *
 * 【为什么需要】
 * 本应用的背景是「矢量场景层（300+ SVG 节点）+ 全局粒子场 + 每张卡片内嵌粒子」。
 * 在低端机（低内存 / memoryClass 紧张）上把这些图层同时铺满，
 * 很容易触发 ANR，严重时会被系统 OOM Killer 直接杀掉，表现为「打开就闪退」。
 *
 * 过去只能一刀切地削减特效，那会牺牲所有用户的观感；
 * 现在改为按设备能力分级：低端机自动降档，高端机保持全量。
 *
 * 判定完全交给系统的官方 API（ActivityManager.isLowRamDevice / memoryClass），
 * 不做拍脑袋的猜测。
 */
const PerformanceTierContext = createContext<DevicePerformanceTier>('medium');

export function PerformanceTierProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [tier, setTier] = useState<DevicePerformanceTier>('medium');

  useEffect(() => {
    let cancelled = false;
    void getDevicePerformanceTier().then(value => {
      if (!cancelled) {
        setTier(value);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(() => tier, [tier]);
  return (
    <PerformanceTierContext.Provider value={value}>
      {children}
    </PerformanceTierContext.Provider>
  );
}

export function usePerformanceTier(): DevicePerformanceTier {
  return useContext(PerformanceTierContext);
}

/**
 * 特效负载系数：把设备档位换算成 0~1 的强度倍率。
 *
 * - high   → 1.00（完整观感）
 * - medium → 0.75（轻微减量，正常机几乎看不出差别）
 * - low    → 0.45（大幅减量，优先保证不 ANR / 不 OOM）
 */
export function useEffectLoadFactor(): number {
  const tier = usePerformanceTier();
  return tier === 'high' ? 1 : tier === 'low' ? 0.45 : 0.75;
}
