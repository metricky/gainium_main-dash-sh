import { describe, expect, it } from 'vitest';
import {
  COMBO_FORM_DEFAULTS,
  DCA_FORM_DEFAULTS,
  SHARED_FORM_DEFAULTS,
} from '@/contexts/bots/form/formDefaults';
import {
  comboBotFragment,
  comboBotByIdSettingsFragment,
  comboDealFragment,
  dcaDealFragment,
} from '@/lib/api/GraphQLQueries-fragments';
import { mapBotSettingsToFormData } from '@/mappers/bots/dca/map-bot-settings-to-form-data';
import { mapFormDataToPayload } from '@/mappers/bots/dca/map-form-data-to-payload';
import { BotTypesEnum } from '@/types';
import type { BotFormData } from '@/types/bots/form';
import { trailingAvailable } from '@/types/orderExecution';

describe('native self-hosted Combo TP distance roundtrip', () => {
  it('offers only Combo TP, leaving other new self-hosted stages disabled', () => {
    expect(trailingAvailable('tp', 'level', { isCombo: true })).toBe(true);
    expect(trailingAvailable('tp', 'level', { isCombo: true, multiTarget: true })).toBe(false);
    expect(trailingAvailable('sl', 'level', { isCombo: true })).toBe(false);
    expect(trailingAvailable('entry', 'level')).toBe(false);
    expect(trailingAvailable('dca', 'level')).toBe(false);
    expect(trailingAvailable('addFunds', 'level')).toBe(false);
    expect(trailingAvailable('tp', 'level')).toBe(true);
  });

  it('requests native Combo opt-in and state without enabling other new selections', () => {
    expect(comboBotFragment).toContain('comboTrailOptIn');
    expect(comboBotByIdSettingsFragment).toContain('comboTrailOptIn');
    expect(comboDealFragment).toMatch(/comboTrail\s*\{\s*peak fireAt armedAt firePrice\s*\}/);
    expect(dcaDealFragment).not.toMatch(/dcaTrail\s*\{/);
  });

  for (const distance of ['100', '250']) {
    it(`keeps ${distance} through real save/load mappers with the server opt-in`, () => {
      const form = {
        ...SHARED_FORM_DEFAULTS,
        type: BotTypesEnum.combo,
        exchangeUUID: 'synthetic-exchange',
        dca: { ...DCA_FORM_DEFAULTS },
        combo: {
          ...COMBO_FORM_DEFAULTS,
          useTp: true,
          tpPerc: '300',
          trailingTp: true,
          trailingTpPerc: distance,
        },
      } as unknown as BotFormData;
      const saved = mapFormDataToPayload(form, { mode: 'edit' });
      expect(saved.success, saved.errors?.join('; ')).toBe(true);
      expect(saved.updatePayload?.trailingTpPerc).toBe(distance);
      const { formData } = mapBotSettingsToFormData(BotTypesEnum.combo, {
        ...saved.updatePayload,
        comboTrailOptIn: true,
      });
      expect(formData.combo?.trailingTp).toBe(true);
      expect(formData.combo?.trailingTpPerc).toBe(distance);
    });
  }
});
