/** Full-screen list to pick an exercise: search, recent ones first, or make your own. */
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';

import { searchExercises, type ExerciseDef, type ExerciseKind } from '@/data/exercises';
import { normalizeExercise } from '@/engine';
import { Btn, C, Chip, inputStyle, t } from './theme';

const KIND_LABEL: Record<ExerciseKind, string> = {
  weight: 'Weight × reps',
  bodyweight: 'Bodyweight reps',
  assisted: 'Assisted (help × reps)',
  duration: 'Time',
  cardio: 'Cardio (time, distance)',
};

export function ExercisePicker({
  visible,
  library,
  recent,
  onPick,
  onCreate,
  onClose,
}: {
  visible: boolean;
  library: ExerciseDef[];
  /** Names done recently, shown first when nothing is typed. */
  recent: string[];
  onPick: (def: ExerciseDef) => void;
  onCreate: (def: ExerciseDef) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState<ExerciseKind>('weight');
  const [error, setError] = useState<string | null>(null);

  const results = useMemo(() => {
    if (query.trim()) return searchExercises(library, query);
    const byKey = new Map(library.map((d) => [normalizeExercise(d.name), d]));
    const rec = recent.map((n) => byKey.get(normalizeExercise(n))).filter((d): d is ExerciseDef => !!d);
    const recKeys = new Set(rec.map((d) => normalizeExercise(d.name)));
    return [...rec, ...library.filter((d) => !recKeys.has(normalizeExercise(d.name)))];
  }, [library, recent, query]);

  const close = () => {
    setQuery('');
    setCreating(false);
    setError(null);
    onClose();
  };

  const create = async () => {
    const name = query.trim();
    if (!name) {
      setError('Type the name first.');
      return;
    }
    if (library.some((d) => normalizeExercise(d.name) === normalizeExercise(name))) {
      setError('That exercise already exists. Pick it from the list.');
      return;
    }
    const def: ExerciseDef = { name, kind, group: 'Other', custom: true };
    await onCreate(def);
    onPick(def);
    close();
  };

  const recentCount = query.trim() ? 0 : recent.filter((n) => library.some((d) => normalizeExercise(d.name) === normalizeExercise(n))).length;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: C.bg, padding: 16, paddingTop: 48, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TextInput
            style={[inputStyle, { flex: 1 }]}
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setError(null);
            }}
            placeholder="Search, e.g. row db"
            placeholderTextColor={C.faint}
            autoFocus
          />
          <Pressable onPress={close} hitSlop={10}>
            <Text style={{ color: C.accentSoft, fontWeight: '600', fontSize: 15 }}>Close</Text>
          </Pressable>
        </View>
        {creating ? (
          <View style={{ gap: 8 }}>
            <Text style={t.body}>New exercise: {query.trim() || '(type a name above)'}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(Object.keys(KIND_LABEL) as ExerciseKind[]).map((k) => (
                <Chip key={k} label={KIND_LABEL[k]} selected={kind === k} onPress={() => setKind(k)} />
              ))}
            </View>
            {error && <Text style={t.error}>{error}</Text>}
            <Btn label="Add this exercise" onPress={create} />
            <Btn label="Back to the list" onPress={() => setCreating(false)} secondary />
          </View>
        ) : (
          <>
            <Btn label={query.trim() ? `Create "${query.trim()}"` : 'Create your own exercise'} onPress={() => setCreating(true)} secondary />
            <FlatList
              data={results}
              keyExtractor={(d) => d.name}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={30}
              ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: C.card2 }} />}
              renderItem={({ item, index }) => (
                <Pressable
                  onPress={() => {
                    onPick(item);
                    close();
                  }}
                  style={({ pressed }) => ({ paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}
                >
                  <Text style={t.body}>{item.name}</Text>
                  <Text style={t.small}>
                    {index < recentCount ? 'Recent · ' : ''}
                    {item.group} · {KIND_LABEL[item.kind]}
                    {item.custom ? ' · yours' : ''}
                  </Text>
                </Pressable>
              )}
            />
          </>
        )}
      </View>
    </Modal>
  );
}
