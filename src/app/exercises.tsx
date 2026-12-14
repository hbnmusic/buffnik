import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';

import { normalizeExercise } from '@/engine';
import { shortDate } from '@/ui/format';
import { C, inputStyle, t } from '@/ui/theme';
import { useExercises } from '@/ui/useExercises';

/** Every exercise you have logged (in Buffnik or imported from Strong), most recent first. */
export default function Exercises() {
  const { logged } = useExercises();
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const words = normalizeExercise(query).split(' ').filter(Boolean);
    return words.length ? logged.filter((e) => words.every((w) => normalizeExercise(e.name).includes(w))) : logged;
  }, [logged, query]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 16, gap: 10 }}>
      <TextInput style={inputStyle} value={query} onChangeText={setQuery} placeholder="Search your exercises" placeholderTextColor={C.faint} />
      {logged.length === 0 && <Text style={t.muted}>No lifting logged yet. Exercises appear here once you log them or import them from Strong.</Text>}
      <FlatList
        data={list}
        keyExtractor={(e) => e.name}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: C.card2 }} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push({ pathname: '/exercise', params: { name: item.name } })} style={({ pressed }) => ({ paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
            <Text style={t.body}>{item.name}</Text>
            <Text style={t.small}>
              Last {shortDate(item.lastDate)} {item.lastDate.slice(0, 4)} · {item.workouts} workout{item.workouts === 1 ? '' : 's'}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}
