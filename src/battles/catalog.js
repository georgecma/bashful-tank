import { PROKHOROVKA_BATTLE } from './prokhorovka.js';

/**
 * Registry of all Historic Battles playable in Bashful KV-2.
 * Future historic battles (Moscow 1941, Stalingrad 1942, Berlin 1945) plug in here!
 */
export const HISTORIC_BATTLES = [PROKHOROVKA_BATTLE];

export function getHistoricBattleById(id) {
  return HISTORIC_BATTLES.find((b) => b.id === id) || HISTORIC_BATTLES[0];
}
