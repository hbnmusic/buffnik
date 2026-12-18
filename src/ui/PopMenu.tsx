import { useState } from 'react';
import { Modal, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Icon, type IconName } from './icons';

export interface MenuItem {
  label: string;
  icon?: IconName;
  /** Icon colour; the label stays white unless `danger`. */
  color?: string;
  danger?: boolean;
  /** Draw a divider above this item. */
  divider?: boolean;
  onPress: () => void;
}

export interface Anchor {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Measure a view on screen, to open a menu next to it. */
export interface Measurable {
  measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void;
}

export function measure(ref: Measurable | null, then: (a: Anchor) => void) {
  ref?.measureInWindow((x, y, w, h) => then({ x, y, w, h }));
}

export const MENU_BG = '#262C32';
const ROW = 58;

/** A dropdown menu next to the button that opened it (like Strong's exercise menu). */
export function PopMenu({ anchor, items, onClose, width = 300 }: { anchor: Anchor | null; items: MenuItem[]; onClose: () => void; width?: number }) {
  const { width: sw, height: sh } = useWindowDimensions();
  const [h, setH] = useState(items.length * ROW + 16);
  if (!anchor) return null;
  const right = Math.max(8, sw - (anchor.x + anchor.w) - 4);
  const below = anchor.y + anchor.h + 4;
  const top = below + h > sh - 24 ? Math.max(24, anchor.y - h - 4) : below;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose}>
        <View
          onLayout={(e) => setH(e.nativeEvent.layout.height)}
          style={{ position: 'absolute', top, right, width: Math.min(width, sw - 16), backgroundColor: MENU_BG, borderRadius: 14, paddingVertical: 8, elevation: 12 }}
        >
          {items.map((it, k) => (
            <View key={it.label}>
              {it.divider && k > 0 && <View style={{ height: 1, backgroundColor: '#3A424A', marginVertical: 4 }} />}
              <Pressable
                onPress={() => {
                  onClose();
                  it.onPress();
                }}
                android_ripple={{ color: '#3A424A' }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, height: ROW - 8 }}
              >
                {it.icon && <Icon name={it.icon} size={22} color={it.color ?? (it.danger ? '#FF5A5F' : '#3FA2F7')} />}
                <Text style={{ color: '#FFFFFF', fontSize: 17 }}>{it.label}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}
