import { router, Tabs, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { isMixable, missingZones, type GearSlot, type Look } from '@/engine';
import { activeCharacter, equipGear, isWearing, updateCharacter, wearLook, wornZones, type CharacterBook } from '@/state/characters';
import { useGame } from '@/state/GameProvider';
import { ItemIcon } from '@/ui/CharacterView';
import { RARITY_COLOR } from '@/ui/characterSpec';
import { adjustFit, isBehind, isShown, NO_FIT, wornGear, type GearFit } from '@/ui/gearPlacement';
import { HeroStage } from '@/ui/HeroStage';
import { Icon } from '@/ui/icons';
import { SlotGlyph } from '@/ui/SlotGlyph';
import { Bar, Btn, C, Chip, Screen, t } from '@/ui/theme';
import { FILTER_LABEL, FILTER_SLOTS, FILTERS, filterOf, offerFor, wardrobe, type Filter } from '@/ui/wardrobeFilters';

const LEFT: Filter[] = ['head', 'top', 'legs'];
const RIGHT: Filter[] = ['weapon', 'back', 'extra'];
const SLOT_NAME: Record<GearSlot, string> = { head: 'head', face: 'face', body: 'body', hands: 'hands', feet: 'feet', back: 'back', weapon: 'weapon', accessory: 'extra' };

export default function HeroTab() {
  const { loaded, saveCharacterBook, purchaseLook, polishing } = useGame();
  const { try: wanted, at } = useLocalSearchParams<{ try?: string; at?: string }>();
  const window = useWindowDimensions();
  const [filter, setFilter] = useState<Filter>('sets');
  const [selected, setSelected] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  // Changes show at once; saving them reloads the game, which takes a moment.
  const [draft, setDraft] = useState<CharacterBook | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  // Opened from the shop with something to try on.
  const [handled, setHandled] = useState<string | undefined>(undefined);
  const request = wanted ? `${wanted}@${at ?? ''}` : undefined;
  if (loaded && request !== handled) {
    setHandled(request);
    const look = loaded.lookCatalog.find((l) => l.id === wanted);
    if (look) {
      setFilter(filterOf(look));
      setSelected(look.id);
      setAdjusting(null);
    }
  }

  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;

  const { lookCatalog: catalog, state } = loaded;
  const owned = new Set(loaded.ownedLookIds);
  const book = draft ?? loaded.characters;
  const hero = activeCharacter(book);
  const byId = (id: string | null | undefined) => catalog.find((l) => l.id === id);
  const look = byId(selected);
  const offer = look ? offerFor(look, catalog, owned) : null;

  const save = (next: CharacterBook, wait = 0) => {
    setDraft(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await saveCharacterBook(next);
      } catch (e) {
        Alert.alert('Could not save that', e instanceof Error ? e.message : String(e));
      } finally {
        setDraft((d) => (d === next ? null : d));
      }
    }, wait);
  };

  // Something not owned yet is tried on: the stage shows it, nothing is saved.
  const trying = look && offer && !adjusting ? look : undefined;
  const dressed = trying ? activeCharacter(wearLook(book, hero.id, trying, catalog)) : hero;
  const gear = wornGear(dressed.gear, dressed.fit, catalog);
  const adjustItem = gear.find((g) => g.look.id === adjusting);

  const setFit = (id: string, fit: GearFit, wait = 500) => save(updateCharacter(book, hero.id, { fit: { ...(hero.fit ?? {}), [id]: fit } }), wait);

  const pick = (l: Look) => {
    setAdjusting(null);
    setSelected(l.id);
    if (!owned.has(l.id) || isWearing(hero, l, catalog)) return;
    save(wearLook(book, hero.id, l, catalog));
  };

  const buy = async () => {
    if (!look || !offer) return;
    setBuying(true);
    try {
      for (const id of offer.ids) {
        const r = await purchaseLook(id);
        if (!r.ok) return Alert.alert('Not yet', r.reason);
      }
      save(wearLook(book, hero.id, look, catalog));
      const outfit = look.piece ? byId(look.piece.outfitId) : isMixable(look) ? look : undefined;
      const left = outfit ? missingZones(outfit, new Set([...owned, ...offer.ids])).length : 1;
      if (outfit && left === 0) Alert.alert('Set complete', `You own every piece of ${outfit.name}. Find it under Outfits to wear it all at once.`);
    } catch (e) {
      Alert.alert('Could not buy that', e instanceof Error ? e.message : String(e));
    } finally {
      setBuying(false);
    }
  };

  const stageHeight = Math.round(Math.min(480, window.height * 0.45));
  const tile = Math.round(Math.min(62, stageHeight * 0.17));
  const zones = wornZones(dressed, catalog);
  const wornIn = (f: Filter): Look | undefined => {
    const g = gear.find((x) => FILTER_SLOTS[f].includes(x.slot))?.look;
    if (f === 'head' || f === 'top' || f === 'legs') return zones ? catalog.find((l) => l.piece?.outfitId === zones[f].id && l.piece.zone === f) : g;
    return g;
  };
  const slotTile = (f: Filter) => {
    const w = wornIn(f);
    const on = filter === f;
    return (
      <Pressable key={f} accessibilityLabel={`${FILTER_LABEL[f]} slot`} onPress={() => { setFilter(f); setSelected(w && owned.has(w.id) ? w.id : null); }} style={{ alignItems: 'center', gap: 3 }}>
        {w ? (
          <ItemIcon look={w} size={tile} selected={on} />
        ) : (
          <View style={{ width: tile, height: tile, borderRadius: 14, borderWidth: on ? 3 : 1.5, borderColor: on ? '#FFFFFF' : '#FFFFFF26', backgroundColor: '#14121FB0', alignItems: 'center', justifyContent: 'center' }}>
            <SlotGlyph slot={f} size={tile * 0.48} color="#FFFFFF55" />
          </View>
        )}
        <Text style={{ color: on ? C.text : C.muted, fontSize: 11, fontWeight: '600' }}>{FILTER_LABEL[f]}</Text>
      </Pressable>
    );
  };

  const bar = () => {
    if (polishing) {
      return (
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={t.body}>Sharpening your art: {polishing.done} of {polishing.total}</Text>
          <Bar value={polishing.done} max={polishing.total} color={C.gold} />
        </View>
      );
    }
    if (look && offer) {
      const short = offer.price - state.coins;
      const set = offer.missing.length > 0 ? `${3 - offer.missing.length} of 3 owned` : 'Trying on';
      return (
        <>
          <View style={{ flex: 1 }}>
            <Text style={{ color: RARITY_COLOR[look.rarity], fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{look.name}</Text>
            <Text style={t.small} numberOfLines={1}>{short > 0 ? `${set} · ${short.toLocaleString()} short` : `${set} · ${look.rarity}`}</Text>
          </View>
          <View style={{ minWidth: 118 }}>
            <Btn label={buying ? 'Buying…' : `${offer.price.toLocaleString()} coins`} onPress={buy} disabled={short > 0 || buying} />
          </View>
          <Pressable accessibilityLabel="Stop trying it on" onPress={() => setSelected(null)} hitSlop={10}><Icon name="close" color={C.muted} /></Pressable>
        </>
      );
    }
    if (look?.slot && hero.gear?.[look.slot] === look.id) {
      const shown = isShown(look.slot, hero.fit?.[look.id]);
      const fit = hero.fit?.[look.id] ?? NO_FIT;
      return (
        <>
          <View style={{ flex: 1 }}>
            <Text style={{ color: RARITY_COLOR[look.rarity], fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{look.name}</Text>
            <Text style={t.small}>{shown ? 'Worn' : 'Worn, not drawn'}</Text>
          </View>
          {shown ? <Chip label="Adjust" selected={false} onPress={() => setAdjusting(look.id)} /> : null}
          <Chip label={shown ? 'Hide' : 'Show'} selected={false} onPress={() => setFit(look.id, { ...fit, show: !shown }, 0)} />
          <Chip label="Take off" selected={false} onPress={() => { save(equipGear(book, hero.id, look.slot!, null)); setSelected(null); }} />
        </>
      );
    }
    return (
      <>
        <View style={{ flex: 1 }}>
          <Text style={{ color: look ? RARITY_COLOR[look.rarity] : C.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{look ? look.name : hero.name}</Text>
          <Text style={t.small} numberOfLines={1}>{look ? 'Wearing it' : 'Tap anything to try it on'}</Text>
        </View>
        <Text style={{ color: C.gold, fontWeight: '700', fontSize: 15 }}>{state.coins.toLocaleString()} coins</Text>
      </>
    );
  };

  const adjustPanel = () => {
    if (!adjustItem) return null;
    const { look: item, slot, fit } = adjustItem;
    const now = fit ?? NO_FIT;
    const step = (s: Parameters<typeof adjustFit>[1]) => setFit(item.id, adjustFit(fit, s));
    const behind = isBehind(slot, fit);
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={t.h2}>{item.name}</Text>
        <Text style={t.muted}>Drag it with one finger. Use two fingers to resize and turn it.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Smaller" selected={false} onPress={() => step({ scaleBy: 1 / 1.08 })} />
          <Chip label="Bigger" selected={false} onPress={() => step({ scaleBy: 1.08 })} />
          <Chip label="Turn left" selected={false} onPress={() => step({ rotBy: -10 })} />
          <Chip label="Turn right" selected={false} onPress={() => step({ rotBy: 10 })} />
          <Chip label="Flip" selected={!!now.flip} onPress={() => setFit(item.id, { ...now, flip: !now.flip })} />
          <Chip label={behind ? 'Move to front' : 'Move behind'} selected={false} onPress={() => setFit(item.id, { ...now, behind: !behind })} />
          <Chip label="Reset" selected={false} onPress={() => setFit(item.id, { ...NO_FIT, show: true })} />
        </View>
        <Btn label="Done" onPress={() => setAdjusting(null)} />
      </ScrollView>
    );
  };

  const card = (l: Look) => {
    const has = owned.has(l.id);
    const on = has && isWearing(hero, l, catalog);
    const missing = isMixable(l) ? missingZones(l, owned) : [];
    const o = has ? null : offerFor(l, catalog, owned);
    const size = Math.floor((window.width - 32 - 20) / 3);
    const note = on ? 'Wearing' : has ? (l.slot && filter !== 'weapon' && filter !== 'back' && filter !== 'extra' ? SLOT_NAME[l.slot] : 'Owned') : missing.length > 0 && missing.length < 3 ? `${3 - missing.length}/3 · ${o!.price.toLocaleString()}` : `${o!.price.toLocaleString()} coins`;
    const short = o !== null && o.price > state.coins;
    return (
      <Pressable key={l.id} accessibilityLabel={l.name} onPress={() => pick(l)} style={{ width: size, gap: 3, alignItems: 'center' }}>
        <ItemIcon look={l} size={size} character={hero} missing={missing.length < 3 ? missing : []} dim={!has && (missing.length === 0 || missing.length === 3)} selected={selected === l.id} />
        {on ? (
          <View style={{ position: 'absolute', top: 7, right: 7, width: 22, height: 22, borderRadius: 11, backgroundColor: C.good, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={14} color="#10291B" strokeWidth={3.2} />
          </View>
        ) : null}
        <Text style={{ color: has ? RARITY_COLOR[l.rarity] : C.muted, fontSize: 12, fontWeight: '600', textAlign: 'center' }} numberOfLines={1}>{l.piece ? byId(l.piece.outfitId)?.name : l.name}</Text>
        <Text style={{ color: on ? C.good : has ? C.faint : short ? C.faint : C.gold, fontSize: 11 }}>{note}</Text>
      </Pressable>
    );
  };

  const list = wardrobe(catalog, filter, owned);
  const pieces = list.filter((l) => !l.slot);
  const items = list.filter((l) => l.slot);
  const grid = (looks: Look[]) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{looks.map(card)}</View>;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Tabs.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/heroes')} hitSlop={10} style={{ paddingHorizontal: 16 }}>
              <Text style={{ color: C.accentSoft, fontWeight: '600' }}>Characters</Text>
            </Pressable>
          ),
        }}
      />
      <HeroStage character={dressed} catalog={catalog} tier={state.buildTier} gear={gear} width={window.width} height={stageHeight} adjusting={adjustItem} onFit={(fit) => adjustItem && setFit(adjustItem.look.id, fit)}>
        <View style={{ position: 'absolute', left: 12, top: 10, bottom: 10, justifyContent: 'space-evenly' }}>{LEFT.map(slotTile)}</View>
        <View style={{ position: 'absolute', right: 12, top: 10, bottom: 10, justifyContent: 'space-evenly' }}>{RIGHT.map(slotTile)}</View>
      </HeroStage>

      {adjustItem ? (
        adjustPanel()
      ) : (
        <>
          <View style={{ height: 66, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, backgroundColor: C.card }}>{bar()}</View>
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
              {FILTERS.map((f) => <Chip key={f} label={FILTER_LABEL[f]} selected={filter === f} onPress={() => setFilter(f)} />)}
            </ScrollView>
          </View>
          <ScrollView key={filter} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 14 }}>
            {pieces.length > 0 ? grid(pieces) : null}
            {items.length > 0 ? (
              <>
                {pieces.length > 0 ? <Text style={t.h2}>Gear</Text> : null}
                {grid(items)}
              </>
            ) : null}
            {list.length === 0 ? <Text style={t.muted}>Nothing here yet. {FILTER_LABEL[filter]} pieces come with your own character art.</Text> : null}
            {loaded.packs.length === 0 ? <Btn label="Use your own character art" onPress={() => router.push('/heroes')} secondary /> : null}
            {filter === 'sets' ? <Text style={t.small}>Outfits from your art are collected in three pieces: head, top and legs. Wear any mix. Own all three and the whole outfit is yours. Pieces and gear also drop as loot after workouts.</Text> : null}
          </ScrollView>
        </>
      )}
    </View>
  );
}
