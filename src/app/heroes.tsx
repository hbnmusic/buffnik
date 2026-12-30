import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';

import { ART_PROMPTS } from '@/data/artPrompts';
import { activeCharacter, addCharacter, MAX_CHARACTERS, removeCharacter, setActive, updateCharacter, type Character } from '@/state/characters';
import { useGame } from '@/state/GameProvider';
import { CharacterView } from '@/ui/CharacterView';
import { EYE_COLORS, HAIR_COLORS, HAIR_STYLES, SKIN_TONES } from '@/ui/characterSpec';
import { sharePrompt } from '@/ui/sharePrompt';
import { Btn, C, Card, Chip, inputStyle, Screen, t } from '@/ui/theme';

function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {colors.map((c) => (
        <Pressable
          key={c}
          onPress={() => onPick(c)}
          accessibilityLabel={`colour ${c}`}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: value === c ? 3 : 1, borderColor: value === c ? '#FFFFFF' : '#00000055' }}
        />
      ))}
    </View>
  );
}

/** Character slots, the drawn figure's looks, and art packs. Dressing up is on the Hero tab. */
export default function Heroes() {
  const { loaded, saveCharacterBook, importPack, deletePack } = useGame();
  const [busy, setBusy] = useState(false);
  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;

  const { characters: book, lookCatalog, state, packs } = loaded;
  const hero = activeCharacter(book);
  const drawn = !lookCatalog.find((l) => l.id === hero.lookId)?.pack;
  const patch = (p: Partial<Omit<Character, 'id'>>) => saveCharacterBook(updateCharacter(book, hero.id, p));
  const fail = (e: unknown) => Alert.alert('Could not do that', e instanceof Error ? e.message : String(e));

  const pickPack = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'], copyToCacheDirectory: true });
      if (res.canceled) return;
      setBusy(true);
      const name = await importPack(res.assets[0].uri);
      Alert.alert('Pack added', `${name} is installed. Its looks drop as loot and can be bought on the Hero tab.`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card title="Characters">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {book.slots.map((c) => (
            <Pressable key={c.id} accessibilityLabel={`Play as ${c.name}`} onPress={() => saveCharacterBook(setActive(book, c.id))} style={{ alignItems: 'center', gap: 4 }}>
              <View style={{ borderWidth: 2, borderRadius: 18, borderColor: c.id === book.activeId ? '#FFFFFF' : 'transparent' }}>
                <CharacterView character={c} catalog={lookCatalog} tier={state.buildTier} width={84} />
              </View>
              <Text style={{ color: c.id === book.activeId ? C.text : C.muted, fontSize: 13, fontWeight: '600' }}>{c.name}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={inputStyle}
          defaultValue={hero.name}
          key={hero.id}
          placeholder="Name"
          placeholderTextColor={C.faint}
          maxLength={20}
          onEndEditing={(e) => patch({ name: e.nativeEvent.text.trim() || hero.name })}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Btn
              label="Add character"
              secondary
              disabled={book.slots.length >= MAX_CHARACTERS}
              onPress={() => {
                try {
                  saveCharacterBook(addCharacter(book, `Hero ${book.slots.length + 1}`, `hero-${Date.now()}`));
                } catch (e) {
                  fail(e);
                }
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Btn
              label="Delete"
              secondary
              disabled={book.slots.length <= 1}
              onPress={() =>
                Alert.alert(`Delete ${hero.name}?`, 'Everything you own stays in your wardrobe.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => saveCharacterBook(removeCharacter(book, hero.id)) },
                ])
              }
            />
          </View>
        </View>
        {drawn ? <Text style={t.small}>{hero.name} is at build tier {state.buildTier}. It changes as your strength and body composition do.</Text> : null}
      </Card>

      {drawn ? (
        <Card title="Appearance">
          <Text style={t.small}>Skin</Text>
          <Swatches colors={SKIN_TONES} value={hero.skin} onPick={(c) => patch({ skin: c })} />
          <Text style={t.small}>Hair style</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {HAIR_STYLES.map((name, i) => (
              <Chip key={name} label={name} selected={hero.hairStyle === i} onPress={() => patch({ hairStyle: i })} />
            ))}
          </View>
          <Text style={t.small}>Hair colour</Text>
          <Swatches colors={HAIR_COLORS} value={hero.hairColor} onPick={(c) => patch({ hairColor: c })} />
          <Text style={t.small}>Eyes</Text>
          <Swatches colors={EYE_COLORS} value={hero.eyeColor} onPick={(c) => patch({ eyeColor: c })} />
        </Card>
      ) : null}

      <Card title="Your art">
        <Text style={t.muted}>Import one large figure or a whole sheet. Its outfits split into head, top and legs to mix, and its items become gear.</Text>
        {packs.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <Text style={[t.body, { flexShrink: 1 }]}>{p.name} · {p.looks.filter((l) => !l.slot).length} outfits, {p.looks.filter((l) => l.slot).length} items</Text>
            <Pressable
              hitSlop={8}
              onPress={() =>
                Alert.alert(`Remove ${p.name}?`, 'Its looks leave your wardrobe and the shop.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => deletePack(p.id).catch(fail) },
                ])
              }
            >
              <Text style={{ color: C.bad }}>Remove</Text>
            </Pressable>
          </View>
        ))}
        <Btn label="Import an image" onPress={() => router.push('/import-sheet')} />
        <Btn label={busy ? 'Importing…' : 'Import art pack (.zip)'} onPress={pickPack} disabled={busy} secondary />
      </Card>

      <Card title="Prompts for Gemini">
        <Text style={t.small}>Share one to Gemini, or copy it, and fill in the parts in [brackets]. Then share the picture back to Buffnik.</Text>
        {ART_PROMPTS.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={t.body}>{p.title}</Text>
              <Text style={t.small}>{p.about}</Text>
            </View>
            <Chip label="Share" selected={false} onPress={() => sharePrompt(p.text, p.title).catch(fail)} />
          </View>
        ))}
      </Card>
    </Screen>
  );
}
