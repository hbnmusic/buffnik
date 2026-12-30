import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { CONFIG, budgetRemainingUsd, checkRedeem, isDollarBacked, priceInCoins, type Look, type ShopItem } from '@/engine';
import { activeCharacter } from '@/state/characters';
import { useGame } from '@/state/GameProvider';
import { ItemIcon } from '@/ui/CharacterView';
import { RARITY_COLOR } from '@/ui/characterSpec';
import { shortDate, usd } from '@/ui/format';
import { Btn, C, Card, Row, Screen, t } from '@/ui/theme';
import { collection, offerFor } from '@/ui/wardrobeFilters';

export default function Shop() {
  const { loaded, purchase, refreshSteamWishlist } = useGame();
  const [steamBusy, setSteamBusy] = useState(false);
  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;
  const { state, shopItems, steam, lookCatalog, ownedLookIds, characters } = loaded;

  const treats = shopItems.filter((i) => i.kind === 'real' || i.kind === 'vault');
  const games = shopItems.filter((i) => i.kind === 'steam');
  const utility = shopItems.filter((i) => !isDollarBacked(i));
  const hero = activeCharacter(characters);
  const owned = new Set(ownedLookIds);
  const have = collection(lookCatalog, owned);
  // Your own art first, then the cheapest things left.
  const wardrobePicks = lookCatalog
    .filter((l) => !l.piece && !owned.has(l.id))
    .map((l) => ({ l, key: (l.pack ? 0 : 1e6) + offerFor(l, lookCatalog, owned)!.price }))
    .sort((x, y) => x.key - y.key)
    .slice(0, 12)
    .map((x) => x.l);

  const confirm = (name: string, coinCost: number, dollars: number, buyIt: () => Promise<{ ok: boolean; reason?: string }>) => {
    const cost = [`${coinCost} coins`, dollars > 0 ? `${usd(dollars)} from this month's budget` : null].filter(Boolean).join(' and ');
    Alert.alert(name, `Spend ${cost}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Buy',
        onPress: async () => {
          const r = await buyIt();
          Alert.alert(r.ok ? 'Done' : 'Not yet', r.ok ? `${name} is yours. Enjoy it.` : (r.reason ?? 'Something went wrong.'));
        },
      },
    ]);
  };

  const item = (i: ShopItem, note?: string) => {
    const check = checkRedeem(i, state.wallet, state.budget);
    const coinCost = check.ok ? check.coinCost : priceInCoins(i);
    const dollars = isDollarBacked(i) ? (i.priceUsd ?? 0) : 0;
    return (
      <Card key={i.id}>
        <Row left={i.name} right={`${coinCost} coins${dollars ? ` · ${usd(dollars)}` : ''}`} />
        {note ? <Text style={t.small}>{note}</Text> : null}
        {!check.ok && <Text style={t.small}>{check.reason}</Text>}
        <Btn label="Buy" onPress={() => confirm(i.name, coinCost, dollars, () => purchase(i.id))} disabled={!check.ok} secondary />
      </Card>
    );
  };

  const wardrobeTile = (l: Look) => {
    const offer = offerFor(l, lookCatalog, owned)!;
    return (
      <Pressable key={l.id} accessibilityLabel={`Try on ${l.name}`} onPress={() => router.push({ pathname: '/character', params: { try: l.id, at: String(Date.now()) } })} style={{ width: 96, gap: 3, alignItems: 'center' }}>
        <ItemIcon look={l} size={96} character={hero} missing={offer.missing.length < 3 ? offer.missing : []} />
        <Text style={{ color: RARITY_COLOR[l.rarity], fontSize: 12, fontWeight: '600', textAlign: 'center' }} numberOfLines={1}>{l.name}</Text>
        <Text style={{ color: offer.price <= state.coins ? C.gold : C.faint, fontSize: 11 }}>
          {offer.missing.length > 0 && offer.missing.length < 3 ? `${3 - offer.missing.length}/3 · ` : ''}{offer.price.toLocaleString()} coins
        </Text>
      </Pressable>
    );
  };

  const refreshSteam = async () => {
    setSteamBusy(true);
    try {
      await refreshSteamWishlist();
    } finally {
      setSteamBusy(false);
    }
  };

  return (
    <Screen>
      <Card title="Your treat budget">
        <Row left="Unlocked this month" right={`${usd(state.budget.spentUsd)} of ${usd(CONFIG.economy.monthlyBudgetUsd)}`} rightColor={C.good} />
        <Text style={t.small}>{usd(budgetRemainingUsd(state.budget))} still available to unlock this month.</Text>
        <Row left="Vault" right={`${usd(state.budget.vaultUsd)} (cap ${usd(CONFIG.economy.vaultCapUsd)})`} />
        <Row left="Coins" right={state.coins.toLocaleString()} rightColor={C.gold} />
        {state.wallet.vouchersUsd.length > 0 && <Row left="Vouchers" right={state.wallet.vouchersUsd.map(usd).join(', ')} />}
        <Text style={t.small}>
          {CONFIG.economy.coinsPerUsd} coins = $1. Unspent budget rolls into the vault each month. Buying here records the treat; you still pay for it yourself.
        </Text>
      </Card>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={t.h2}>Treats</Text>
        <Text style={{ color: C.accentSoft, fontWeight: '600' }} onPress={() => router.push('/edit-shop')}>Edit list</Text>
      </View>
      <View style={{ gap: 12 }}>{treats.map((i) => item(i, i.kind === 'vault' ? 'Big-ticket: can also draw on the vault.' : undefined))}</View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={t.h2}>Steam wishlist</Text>
      </View>
      <Card>
        <Text style={t.muted}>
          {steam
            ? `${games.length} games priced · updated ${shortDate(steam.fetchedAt.slice(0, 10))}${steam.unpriced ? ` · ${steam.unpriced} unpriced (free or unreleased)` : ''}`
            : 'Pull your wishlist and current prices from Steam. Your profile and game details must be public.'}
        </Text>
        {steam?.problem ? <Text style={t.error}>{steam.problem}</Text> : null}
        <Btn label={steamBusy ? 'Checking Steam…' : steam ? 'Refresh prices' : 'Load my wishlist'} onPress={refreshSteam} disabled={steamBusy} secondary />
      </Card>
      <View style={{ gap: 12 }}>
        {games.map((i) => {
          const g = steam?.games.find((x) => `steam:${x.appid}` === i.id);
          return item(i, g && g.discountPct > 0 ? `${g.discountPct}% off (was ${usd(g.listUsd)})` : undefined);
        })}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={t.h2}>Wardrobe</Text>
        <Text style={{ color: C.accentSoft, fontWeight: '600' }} onPress={() => router.push('/character')}>See all</Text>
      </View>
      <Text style={t.small}>
        {have.sets.owned} of {have.sets.total} outfits{have.items.total > 0 ? ` · ${have.items.owned} of ${have.items.total} items` : ''}. Tap one to try it on before you buy.
      </Text>
      {wardrobePicks.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          {wardrobePicks.map(wardrobeTile)}
        </ScrollView>
      ) : (
        <Text style={t.muted}>You own everything.</Text>
      )}

      <Text style={t.h2}>Utilities</Text>
      <View style={{ gap: 12 }}>{utility.map((i) => item(i))}</View>
    </Screen>
  );
}
