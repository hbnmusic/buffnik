import { useIsFocused } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type GestureResponderEvent } from 'react-native';

import type { Look } from '../engine';
import type { Character } from '../state/characters';
import { Backdrop, Figure, wornRarity } from './CharacterView';
import { gestureFit, placeGear, type Finger, type GearFit, type WornItem } from './gearPlacement';

const STILL = process.env.EXPO_PUBLIC_UI_TEST === '1';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(STILL);
  useEffect(() => {
    if (STILL) return;
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

const fingers = (e: GestureResponderEvent): Finger[] => e.nativeEvent.touches.slice(0, 2).map((p) => ({ x: p.pageX, y: p.pageY }));

export interface HeroStageProps {
  character: Character;
  catalog: Look[];
  tier: number;
  gear: WornItem[];
  width: number;
  height: number;
  /** The item being placed by hand, if any. */
  adjusting?: WornItem;
  onFit?: (fit: GearFit) => void;
  /** Slot tiles and labels drawn over the stage. */
  children?: ReactNode;
}

/** The character on a lit stage: breathes gently, flashes when something new is put on, and lets fingers place gear. */
export function HeroStage({ character, catalog, tier, gear, width, height, adjusting, onFit, children }: HeroStageProps) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const [breath] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  const [drag, setDrag] = useState<{ from: Finger[]; fit: GearFit | undefined } | null>(null);

  const top = Math.round(height * 0.055);
  const figure = Math.round(height * 0.87);
  const moving = focused && !reduced && !adjusting;
  useEffect(() => {
    if (!moving) {
      breath.setValue(0);
      return;
    }
    const half = (toValue: number) => Animated.timing(breath, { toValue, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]));
    loop.start();
    return () => loop.stop();
  }, [breath, moving]);

  const wearing = JSON.stringify([character.id, character.lookId, character.mix ?? {}, gear.map((g) => g.look.id)]);
  const [shown, setShown] = useState(wearing);
  const changed = shown !== wearing;
  useEffect(() => {
    if (!changed) return;
    setShown(wearing);
    if (reduced) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [changed, wearing, reduced, flash]);

  const rarity = wornRarity(character, catalog);
  const box = adjusting ? placeGear(adjusting.slot, adjusting.fit, figure) : null;

  const move = (e: GestureResponderEvent) => {
    const now = fingers(e);
    // A finger came down or went up: carry on from here, so nothing jumps.
    if (!drag || drag.from.length !== now.length) setDrag({ from: now, fit: adjusting?.fit });
    else onFit?.(gestureFit(drag.fit, drag.from, now, figure));
  };

  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Backdrop width={width} height={height} rarity={rarity} ground={top + figure - 4} id="stage" />
      <Animated.View style={{ position: 'absolute', width, height, opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }) }}>
        <Backdrop width={width} height={height} rarity={rarity} ground={top + figure - 4} id="flash" bright />
      </Animated.View>
      <Animated.View
        renderToHardwareTextureAndroid
        style={{
          position: 'absolute',
          width,
          height,
          paddingTop: top,
          transformOrigin: `50% ${top + figure}px`,
          transform: [
            { scale: flash.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }) },
            { scaleY: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.009] }) },
          ],
        }}
      >
        <Figure character={character} catalog={catalog} tier={tier} height={figure} width={width} gear={gear} />
      </Animated.View>
      {box ? (
        <View
          accessibilityLabel="Drag to place the item"
          style={{ position: 'absolute', width, height }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => setDrag({ from: fingers(e), fit: adjusting?.fit })}
          onResponderMove={move}
          onResponderRelease={() => setDrag(null)}
          onResponderTerminate={() => setDrag(null)}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: width / 2 + box.cx - box.size / 2,
              top: top + box.cy - box.size / 2,
              width: box.size,
              height: box.size,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: '#FFFFFFAA',
              borderRadius: 10,
              transform: [{ rotate: `${box.rot}deg` }],
            }}
          />
        </View>
      ) : (
        children
      )}
    </View>
  );
}
