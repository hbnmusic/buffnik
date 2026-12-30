import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Text, TextInput, View } from 'react-native';

import { RARITIES, type PackManifest, type PackRarity } from '@/data/packs';
import { listWarnings, parseSheetList, planFigure, planSheetPack, sameSheet, sheetsInPack, sliceAuto, type FigureTarget, type SheetPlanResult } from '@/data/sheet/plan';
import { DEFAULT_SLICE, sliceSheet, type Piece, type SliceResult } from '@/data/sheet/slicer';
import { loadSheetImage, pieceKey, writePreviews } from '@/data/sheetImport';
import { useGame } from '@/state/GameProvider';
import { packLookId } from '@/state/looks';
import { ItemIcon } from '@/ui/CharacterView';
import { Btn, C, Card, Chip, inputStyle, Screen, t } from '@/ui/theme';

const SENSITIVITY = [
  { label: 'Strict', tolerance: 28 },
  { label: 'Normal', tolerance: DEFAULT_SLICE.tolerance },
  { label: 'Loose', tolerance: 60 },
];
const MERGE = [
  { label: 'Auto', gap: -1 },
  { label: 'Split more', gap: 0 },
  { label: 'Normal', gap: DEFAULT_SLICE.mergeGap },
  { label: 'Merge more', gap: 0.02 },
];

const slugPack = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);

/** The outfits of a pack that a single figure can replace. */
const figuresOf = (p: PackManifest) => p.looks.filter((l) => !l.slot && !l.tiers);

export default function ImportSheet() {
  const { loaded, importSheet, pendingImage, setPendingImage, polishing } = useGame();
  // The emulator test build is handed its picture in the link; the real app never reads this.
  const { image: testImage } = useLocalSearchParams<{ image?: string }>();
  const [imageUri, setImageUri] = useState<string | null>(process.env.EXPO_PUBLIC_UI_TEST === '1' ? (testImage ?? null) : null);
  const [imageName, setImageName] = useState('');
  const [listText, setListText] = useState('');
  const [packName, setPackName] = useState('');
  const [addTo, setAddTo] = useState<string | null>(null); // existing pack id
  const [replace, setReplace] = useState<number | null>(null); // sheet of that pack to put new pictures on
  const [mode, setMode] = useState<'sheet' | 'figure'>('sheet');
  const [purpose, setPurpose] = useState<FigureTarget['kind']>('character');
  const [figurePack, setFigurePack] = useState<string | null>(null);
  const [outfitName, setOutfitName] = useState('');
  const [rarity, setRarity] = useState<PackRarity>('rare');
  const [sharper, setSharper] = useState<string | null>(null); // look id inside the pack
  const [hasCharacter, setHasCharacter] = useState(true);
  const [sens, setSens] = useState(1);
  const [merge, setMerge] = useState(0);
  const [autoGap, setAutoGap] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SliceResult | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const run = useRef(0);

  useEffect(() => {
    if (pendingImage) {
      setImageUri(pendingImage);
      setImageName('Shared image');
      setResult(null);
      setPendingImage(null);
    }
  }, [pendingImage, setPendingImage]);

  // A tall picture is one figure, a wide one is a sheet.
  useEffect(() => {
    if (!imageUri) return;
    const uri = imageUri.startsWith('/') ? `file://${imageUri}` : imageUri;
    Image.getSize(uri, (w, h) => setMode(h > w * 1.15 ? 'figure' : 'sheet'), () => undefined);
  }, [imageUri]);

  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;
  const existing = loaded.packs.find((p) => p.id === addTo);
  const sheets = sheetsInPack(existing).filter((x) => x.sheet > 0 && x.figures + x.items > 1);
  const list = parseSheetList(listText);
  const artPacks = loaded.packs.filter((p) => p.looks.some((l) => !l.slot && !l.tiers));
  const target = artPacks.find((p) => p.id === figurePack) ?? artPacks[0];
  const fail = (title: string, e: unknown) => Alert.alert(title, e instanceof Error ? e.message : String(e));

  const choose = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
      if (res.canceled) return;
      setImageUri(res.assets[0].uri);
      setImageName(res.assets[0].name);
      setResult(null);
    } catch (e) {
      fail('Could not open that image', e);
    }
  };

  const cut = async () => {
    if (!imageUri) return;
    setBusy(true);
    setResult(null);
    try {
      await new Promise((r) => setTimeout(r, 50)); // let the spinner draw before the heavy work
      const img = await loadSheetImage(imageUri);
      await new Promise((r) => setTimeout(r, 20));
      const base = { tolerance: SENSITIVITY[sens].tolerance, hasCharacter: mode === 'figure' || hasCharacter };
      let r: SliceResult;
      if (mode === 'figure') {
        const all = sliceSheet(img, { ...base, mergeGap: DEFAULT_SLICE.mergeGap });
        const one = all.pieces.find((p) => p.kind === 'character') ?? all.pieces[0];
        if (!one) throw new Error('No figure found. The background should be one flat colour, such as magenta.');
        r = { ...all, pieces: [one], warnings: one.image.height < 700 ? [`This figure is only ${one.image.height} pixels tall. Ask for a larger picture for the sharpest result.`] : [] };
        setAutoGap(null);
      } else if (MERGE[merge].gap < 0) {
        const auto = sliceAuto(img, list, base);
        r = auto.result;
        setAutoGap(auto.gap);
      } else {
        r = sliceSheet(img, { ...base, mergeGap: MERGE[merge].gap });
        setAutoGap(null);
      }
      run.current += 1;
      setPreviews(writePreviews(r.pieces, run.current));
      setRemoved(new Set());
      setResult(r);
    } catch (e) {
      fail('Could not cut the sheet', e);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (p: Piece) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      const k = pieceKey(p);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const freeId = (name: string): string => {
    const base = slugPack(name) || 'hero';
    let id = base;
    for (let n = 2; loaded.packs.some((p) => p.id === id); n++) id = `${base}-${n}`;
    return id;
  };

  const finish = async (plan: SheetPlanResult, message: string) => {
    if (!plan.ok) return Alert.alert('Cannot import', plan.errors.join('\n'));
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 30));
      await importSheet(plan.plan);
      setResult(null);
      setImageUri(null);
      Alert.alert('Imported', message, [{ text: 'Stay here' }, { text: 'See it', onPress: () => router.navigate('/character') }]);
    } catch (e) {
      fail('Import failed', e);
    } finally {
      setBusy(false);
    }
  };

  const importFigure = async () => {
    const piece = result?.pieces[0];
    if (!piece) return;
    if (purpose === 'character') {
      const name = packName.trim();
      if (!name) return Alert.alert('Name the character', 'Enter a name for the new character.');
      return finish(planFigure(piece, { kind: 'character', packId: freeId(name), packName: name }), `${name} is ready to play. New outfits made with the same prompt can be added to ${name}.`);
    }
    if (!target) return;
    if (purpose === 'outfit') {
      const name = outfitName.trim();
      if (!name) return Alert.alert('Name the outfit', 'Enter a name for the new outfit.');
      return finish(planFigure(piece, { kind: 'outfit', pack: target, name, rarity }), `${name} is in the wardrobe as a head, a top and legs to collect.`);
    }
    const look = figuresOf(target).find((l) => l.id === sharper);
    if (!look) return Alert.alert('Choose the outfit', 'Tap the outfit this picture is for.');
    return finish(planFigure(piece, { kind: 'sharper', pack: target, lookId: look.id }), `${look.name} has its new picture.`);
  };

  const doImport = async () => {
    if (!result) return;
    if (mode === 'figure') return importFigure();
    const name = existing?.name ?? packName.trim();
    if (!name) return Alert.alert('Name the pack', 'Enter a name for the new pack, or choose a pack to add to.');
    const packId = existing?.id ?? (slugPack(name) || 'sheet-pack');
    if (!existing && loaded.packs.some((p) => p.id === packId)) {
      return Alert.alert('That name is taken', 'A pack with that name exists. Pick it under "Add to a pack", or use a different name.');
    }
    const plan = planSheetPack(result.pieces, {
      packId,
      packName: name,
      list,
      existing,
      ...(existing && replace !== null ? { replaceSheet: replace } : {}),
      skipCharacter: removed.has('character'),
      skipItems: result.pieces.filter((p) => p.kind === 'item' && removed.has(pieceKey(p))).map((p) => p.number),
      skipOutfits: result.pieces.filter((p) => p.kind === 'outfit' && removed.has(pieceKey(p))).map((p) => p.outfit),
    });
    const a = plan.ok ? plan.plan : null;
    const added = a ? `${a.added.outfits} outfits and ${a.added.items} items added to ${name}.` : '';
    const swapped = a && a.replaced > 0 ? `${a.replaced} pictures replaced. ` : '';
    return finish(plan, `${swapped}${a && a.replaced > 0 && a.added.outfits + a.added.items === 0 ? '' : added}${a?.added.character ? ' A character slot now wears the base character.' : ''}`.trim());
  };

  const items = result?.pieces.filter((p) => p.kind === 'item') ?? [];
  const warnings = result ? (mode === 'figure' ? result.warnings : [...result.warnings, ...listWarnings(list, result.pieces)]) : [];
  const repeat = result && mode === 'sheet' && replace === null ? sameSheet(existing, result.pieces) : null;
  const old = replace === null ? undefined : sheets.find((x) => x.sheet === replace);
  const shifted = result && old && items.length !== old.last ? `Sheet ${old.sheet} had ${old.last} items and this cut found ${items.length}, so pictures may land on the wrong items. Try Split more or Merge more until the numbers match.` : null;
  const kept = result ? result.pieces.filter((p) => !removed.has(pieceKey(p))).length : 0;

  const tile = (p: Piece) => {
    const k = pieceKey(p);
    const listed = p.kind === 'item' ? list.items.find((i) => i.number === p.number) : p.kind === 'outfit' ? list.outfits[p.outfit - 1] : undefined;
    const label = p.kind === 'character' ? list.character ?? 'Character' : (listed?.name ?? (p.kind === 'item' ? `Item ${p.number}` : `Outfit ${p.outfit}`));
    const off = removed.has(k);
    return (
      <Pressable key={k} onPress={() => toggle(p)} style={{ width: '31%', alignItems: 'center', gap: 4, opacity: off ? 0.3 : 1 }}>
        <View style={{ width: '100%', aspectRatio: 1, backgroundColor: '#2A2540', borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <Image source={{ uri: previews[k] }} style={{ width: '88%', height: '88%' }} resizeMode="contain" />
          {off ? <Text style={{ position: 'absolute', color: C.bad, fontSize: 40, fontWeight: '700' }}>×</Text> : null}
        </View>
        <Text style={{ color: C.muted, fontSize: 11, textAlign: 'center' }} numberOfLines={2}>
          {p.kind === 'item' ? `${p.number}. ` : ''}
          {label}
        </Text>
      </Pressable>
    );
  };

  const importButton = (label: string, disabled = false) => <Btn label={polishing ? 'Wait: sharpening your older art…' : busy ? 'Working…' : label} onPress={doImport} disabled={busy || disabled || polishing !== null} />;

  return (
    <Screen>
      <Card title="1. Picture">
        <Text style={t.muted}>A picture made with one of the prompts under Characters and art. You can also share it to Buffnik straight from Gemini or your gallery.</Text>
        <Btn label={imageUri ? 'Choose a different image' : 'Choose image'} onPress={choose} secondary />
        {imageUri ? <Text style={t.small}>Selected: {imageName}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Whole sheet" selected={mode === 'sheet'} onPress={() => { setMode('sheet'); setResult(null); }} />
          <Chip label="One figure" selected={mode === 'figure'} onPress={() => { setMode('figure'); setResult(null); }} />
        </View>
      </Card>

      {mode === 'figure' ? (
        <>
          <Card title="2. What is it for?">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="New character" selected={purpose === 'character'} onPress={() => setPurpose('character')} />
              {target ? <Chip label="New outfit" selected={purpose === 'outfit'} onPress={() => setPurpose('outfit')} /> : null}
              {target ? <Chip label="Sharper picture" selected={purpose === 'sharper'} onPress={() => setPurpose('sharper')} /> : null}
            </View>
            {purpose !== 'character' && artPacks.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {artPacks.map((p) => <Chip key={p.id} label={p.name} selected={target?.id === p.id} onPress={() => { setFigurePack(p.id); setSharper(null); }} />)}
              </View>
            ) : null}
            {purpose === 'character' ? <TextInput style={inputStyle} value={packName} onChangeText={setPackName} placeholder="Character's name" placeholderTextColor={C.faint} maxLength={20} /> : null}
            {purpose === 'outfit' && target ? (
              <>
                <TextInput style={inputStyle} value={outfitName} onChangeText={setOutfitName} placeholder="Outfit name" placeholderTextColor={C.faint} maxLength={30} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {RARITIES.map((x) => <Chip key={x} label={x} selected={rarity === x} onPress={() => setRarity(x)} />)}
                </View>
                <Text style={t.small}>Rarity sets the price. For outfits to mix well, the pose should match {target.name}&apos;s other pictures.</Text>
              </>
            ) : null}
            {purpose === 'sharper' && target ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {figuresOf(target).map((l) => {
                  const look = loaded.lookCatalog.find((x) => x.id === packLookId(target.id, l.id));
                  return look ? (
                    <Pressable key={l.id} accessibilityLabel={`Replace ${l.name}`} onPress={() => setSharper(l.id)} style={{ width: 88, alignItems: 'center', gap: 3 }}>
                      <ItemIcon look={look} size={88} selected={sharper === l.id} />
                      <Text style={{ color: sharper === l.id ? C.text : C.muted, fontSize: 11, textAlign: 'center' }} numberOfLines={1}>{l.name}</Text>
                    </Pressable>
                  ) : null;
                })}
              </View>
            ) : null}
            <Btn label={busy ? 'Working…' : 'Cut it out'} onPress={cut} disabled={!imageUri || busy} secondary={!!result} />
            {busy ? <ActivityIndicator color={C.accentSoft} /> : null}
          </Card>
          {result ? (
            <Card title="3. Check the cut">
              {warnings.map((w) => <Text key={w} style={t.error}>{w}</Text>)}
              <View style={{ height: 380, borderRadius: 14, backgroundColor: '#3A3458', alignItems: 'center', justifyContent: 'center' }}>
                <Image source={{ uri: previews[pieceKey(result.pieces[0])] }} style={{ width: '94%', height: '94%' }} resizeMode="contain" />
              </View>
              {importButton('Import it')}
            </Card>
          ) : null}
        </>
      ) : null}

      {mode === 'sheet' ? (
        <>
      <Card title="2. Pack">
        <Text style={t.small}>Add to a pack</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="New pack" selected={addTo === null} onPress={() => { setAddTo(null); setReplace(null); setHasCharacter(true); }} />
          {loaded.packs.map((p) => (
            <Chip key={p.id} label={p.name} selected={addTo === p.id} onPress={() => { setAddTo(p.id); setReplace(null); setHasCharacter(false); }} />
          ))}
        </View>
        {addTo === null ? (
          <TextInput style={inputStyle} value={packName} onChangeText={setPackName} placeholder="Pack name, for example the character's name" placeholderTextColor={C.faint} maxLength={40} />
        ) : null}
        {sheets.length > 0 ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Add as new" selected={replace === null} onPress={() => { setReplace(null); setHasCharacter(false); }} />
              {sheets.map((x) => (
                <Chip key={x.sheet} label={`Replace pictures of sheet ${x.sheet}`} selected={replace === x.sheet} onPress={() => { setReplace(x.sheet); setHasCharacter(x.figures > 0); }} />
              ))}
            </View>
            <Text style={t.small}>{replace === null ? 'To sharpen pictures you already have, import the same sheet again and choose Replace.' : 'Everything you own stays yours. Only the pictures change.'}</Text>
          </>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Chip label="Sheet has the character on top" selected={hasCharacter} onPress={() => setHasCharacter(true)} />
          <Chip label="Items only" selected={!hasCharacter} onPress={() => setHasCharacter(false)} />
        </View>
      </Card>

      <Card title="3. List from Gemini (optional)">
        <Text style={t.muted}>Paste the numbered list Gemini wrote after the image. It names the items and sets their slot and rarity.</Text>
        <TextInput
          style={[inputStyle, { minHeight: 120, textAlignVertical: 'top' }]}
          value={listText}
          onChangeText={setListText}
          multiline
          placeholder={'CHARACTER | Name\nOUTFIT | Name | rare\n1 | Black Blindfold | face | rare'}
          placeholderTextColor={C.faint}
        />
        <Text style={t.small}>{list.items.length} items, {list.outfits.length} outfits read from the list.</Text>
      </Card>

      <Card title="4. Cut the sheet">
        <Text style={t.small}>Background detection</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {SENSITIVITY.map((o, i) => (
            <Chip key={o.label} label={o.label} selected={sens === i} onPress={() => setSens(i)} />
          ))}
        </View>
        <Text style={t.small}>Joining nearby parts</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {MERGE.map((o, i) => (
            <Chip key={o.label} label={o.label} selected={merge === i} onPress={() => setMerge(i)} />
          ))}
        </View>
        <Btn label={busy ? 'Working…' : result ? 'Cut again with these settings' : 'Cut the sheet'} onPress={cut} disabled={!imageUri || busy} />
        {busy ? <ActivityIndicator color={C.accentSoft} /> : null}
        <Text style={t.small}>
          Auto tries three settings and keeps the one whose piece count matches your list{autoGap !== null ? ` (it used ${autoGap === 0 ? 'Split more' : autoGap < DEFAULT_SLICE.mergeGap ? 'a finer cut' : 'Normal'})` : ''}.
        </Text>
        <Text style={t.small}>If items are split in two, use Merge more. If separate items are stuck together, use Split more. If the background leaves specks, use Loose; if parts of items vanish, use Strict.</Text>
      </Card>

      {result ? (
        <Card title={`Preview: ${result.pieces.length} pieces found`}>
          {warnings.map((w) => (
            <Text key={w} style={t.error}>{w}</Text>
          ))}
          {shifted ? <Text style={t.error}>{shifted}</Text> : null}
          {repeat !== null ? <Text style={t.error}>This looks like sheet {repeat} of {existing?.name} again. Choose &quot;Replace pictures of sheet {repeat}&quot; above, or you will have everything twice.</Text> : null}
          <Text style={t.small}>Tap a piece to leave it out (for example a stray mark). Items keep their list number.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
            {result.pieces.filter((p) => p.kind !== 'item').map(tile)}
            {items.map(tile)}
          </View>
          {importButton(`Import ${kept} pieces`, kept === 0)}
        </Card>
      ) : null}
        </>
      ) : null}
    </Screen>
  );
}
