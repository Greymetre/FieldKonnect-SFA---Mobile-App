import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';

// The phone's "Reduce Motion" setting: values and cards then appear without animating.
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then(enabled => { reduceMotion = enabled; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => { reduceMotion = enabled; });

type Viewport = { isVisible: (y: number) => boolean; subscribe: (listener: () => void) => () => void };
const ViewportContext = createContext<Viewport | null>(null);
/** True once the surrounding card has been scrolled into view. */
const ActiveContext = createContext(true);
export const useActive = () => useContext(ActiveContext);

/** Tracks the scroll position so that cards further down animate when they are reached. */
export const useViewport = (windowHeight: number) => {
  const bottom = useRef(windowHeight);
  const contentTop = useRef(0);
  const listeners = useRef(new Set<() => void>());
  const viewport = useMemo<Viewport>(() => ({
    isVisible: y => contentTop.current + y < bottom.current - 60,
    subscribe: listener => { listeners.current.add(listener); return () => { listeners.current.delete(listener); }; },
  }), []);
  const notify = useCallback(() => listeners.current.forEach(listener => listener()), []);
  const onScroll = useCallback((event: any) => {
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    bottom.current = contentOffset.y + layoutMeasurement.height;
    notify();
  }, [notify]);
  const onContentLayout = useCallback((event: LayoutChangeEvent) => {
    contentTop.current = event.nativeEvent.layout.y;
    notify();
  }, [notify]);
  return { viewport, onScroll, onContentLayout };
};
export const ViewportProvider = ViewportContext.Provider;

/** Fades and slides in; `onScroll` waits until the block is on screen, else it starts after `delay`. */
export const Reveal = ({ children, delay = 0, onScroll = false, style }: { children: React.ReactNode; delay?: number; onScroll?: boolean; style?: StyleProp<ViewStyle> }) => {
  const viewport = useContext(ViewportContext);
  const progress = useRef(new Animated.Value(0)).current;
  const top = useRef<number | null>(null);
  const [active, setActive] = useState(!onScroll || !viewport);

  const check = useCallback(() => {
    if (top.current !== null && viewport?.isVisible(top.current)) setActive(true);
  }, [viewport]);
  useEffect(() => (active || !viewport ? undefined : viewport.subscribe(check)), [active, check, viewport]);
  useEffect(() => {
    if (!active) return;
    if (reduceMotion) { progress.setValue(1); return; }
    const animation = Animated.timing(progress, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [active, delay, progress]);

  return (
    <Animated.View
      onLayout={onScroll ? event => { top.current = event.nativeEvent.layout.y; check(); } : undefined}
      style={[style, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}
    >
      <ActiveContext.Provider value={active}>{children}</ActiveContext.Provider>
    </Animated.View>
  );
};

/** Counts from the previous value to the new one. Always ends on the exact value. */
export const useCountUp = (target: number, duration = 900) => {
  const active = useActive();
  const [value, setValue] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    if (!active) return;
    const from = current.current;
    if (reduceMotion || from === target) { current.current = target; setValue(target); return; }
    let frame = 0;
    const startedAt = Date.now();
    const tick = () => {
      const time = Math.min(1, (Date.now() - startedAt) / duration);
      current.current = time === 1 ? target : from + (target - from) * (1 - (1 - time) ** 3);
      setValue(current.current);
      if (time < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, duration, target]);
  return value;
};

/** Horizontal bar that grows to `percent` of its track. */
export const GrowBar = ({ percent, style, children }: { percent: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) => {
  const active = useActive();
  const width = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    if (reduceMotion) { width.setValue(percent); return; }
    const animation = Animated.timing(width, { toValue: percent, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [active, percent, width]);
  return <Animated.View style={[style, { width: width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }]}>{children}</Animated.View>;
};

/** Grows its content up from the bottom edge, again whenever `trigger` changes. */
export const RiseUp = ({ trigger, style, children }: { trigger: unknown; style?: StyleProp<ViewStyle>; children: React.ReactNode }) => {
  const active = useActive();
  const scale = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    if (reduceMotion) { scale.setValue(1); return; }
    scale.setValue(0);
    const animation = Animated.timing(scale, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [active, scale, trigger]);
  return <Animated.View pointerEvents="none" style={[style, { transformOrigin: 'bottom', transform: [{ scaleY: scale }] }]}>{children}</Animated.View>;
};
