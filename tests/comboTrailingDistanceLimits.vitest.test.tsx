import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render } from '@testing-library/react';
import {
  EXECUTION_LIMITS,
  trailingDistanceLimits,
  type ExecutionStage,
} from '@/types/orderExecution';
import {
  resolveVariableBindingEffects,
  sanitizeTrailingTpDistance,
} from '@/utils/bots/dca/take-profit-behaviours';
import type { GlobalVariable } from '@/types/globalVariables';

const state = vi.hoisted(() => ({
  isCombo: true,
  setValue: vi.fn(),
  selected: undefined as ((v: unknown) => void) | undefined,
  resolved: undefined as ((v: unknown) => void) | undefined,
}));
vi.mock('@/features/bots/shared/hooks/useTrailingBeta', () => ({
  useTrailingBeta: () => ({ allowed: true, beta: false }),
}));
vi.mock('@/features/bots/shared/hooks/useExitExecution', () => ({
  useExitExecution: () => [
    { mode: 'market', trail: true, trailPerc: 1 },
    state.setValue,
  ],
}));
vi.mock('@/contexts/bots/form/BotFormProvider', () => ({
  useBotFormSelector: (key: string) =>
    (
      ({
        dealCloseCondition: 'tp',
        dealCloseConditionSL: 'tp',
        strategy: 'LONG',
        futures: true,
      }) as Record<string, unknown>
    )[key],
  useBotFormTopLevelSelector: () => (state.isCombo ? 'combo' : 'dca'),
}));
vi.mock('@/contexts/bots/form/HedgeBotFormProvider', () => ({
  useHedgeBotFormOptional: () => undefined,
}));
vi.mock('@/hooks/bots/global-variables/useBotVarBinding', () => ({
  default: () => ({ isBound: false }),
}));
vi.mock('@/components/ui/field-variable-binding', () => ({
  FieldVariableBinding: (props: {
    children: ReactNode;
    onVariableSelected: (v: unknown) => void;
    onVariableResolved: (v: unknown) => void;
  }) => {
    state.selected = props.onVariableSelected;
    state.resolved = props.onVariableResolved;
    return props.children;
  },
}));

import {
  ExitExecutionRow,
  OrderExecutionSettings,
} from '@/features/bots/shared/components/OrderExecutionSettings';

const renderWithRouter = (node: ReactElement) =>
  render(node, { wrapper: MemoryRouter });

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  state.setValue.mockClear();
  state.selected = undefined;
  state.resolved = undefined;
});

describe('Combo TP trailing distance in profit percentage points', () => {
  it('extends only Combo TP, not other stages or the default price limit', () => {
    expect(trailingDistanceLimits('tp', true)).toEqual({ min: 0.1, max: 250 });
    expect(trailingDistanceLimits('tp', false)).toEqual({ min: 0.1, max: 10 });
    for (const stage of [
      'entry',
      'dca',
      'sl',
      'close',
      'addFunds',
      'reduceFunds',
    ] as ExecutionStage[]) {
      expect(trailingDistanceLimits(stage, true).max).toBe(10);
    }
    expect(EXECUTION_LIMITS.trailPerc.max).toBe(10);
  });

  for (const value of ['25', '100', '250']) {
    it(`preserves ${value} through repeated Combo hydration and caps DCA at 10`, () => {
      let saved = { trailingTp: true, trailingTpPerc: value };
      for (let reload = 0; reload < 3; reload++) {
        saved = JSON.parse(JSON.stringify(saved));
        saved.trailingTpPerc = sanitizeTrailingTpDistance(
          saved.trailingTpPerc,
          true,
        );
        expect(saved.trailingTpPerc).toBe(value);
      }
      expect(sanitizeTrailingTpDistance(value)).toBe('10');
    });
  }

  it('caps Combo at 250 and preserves the existing DCA sanitization', () => {
    expect(sanitizeTrailingTpDistance('999', true)).toBe('250');
    expect(sanitizeTrailingTpDistance('0')).toBe('0');
  });

  for (const isCombo of [true, false]) {
    it(`${isCombo ? 'Combo' : 'DCA'} variable helper uses the matching maximum`, () => {
      const effect = resolveVariableBindingEffects(
        'trailingTpPerc',
        { value: '250' } as GlobalVariable,
        isCombo,
      );
      expect(effect?.updates).toEqual([
        ['trailingTp', true],
        ['trailingTpPerc', isCombo ? '250' : '10'],
      ]);
    });

    it(`${isCombo ? 'Combo' : 'DCA'} actual input enforces its own bound`, () => {
      const changed = vi.fn();
      const view = renderWithRouter(
        createElement(OrderExecutionSettings, {
          bare: true,
          stage: 'tp',
          offerTrailing: true,
          modeContext: { isCombo },
          value: { mode: 'market', trail: true, trailPerc: 1 },
          onChange: changed,
        }),
      );
      const max = isCombo ? 250 : 10;
      const input = view.container.querySelector(
        `input[max="${max}"]`,
      ) as HTMLInputElement;
      expect(input).not.toBeNull();
      fireEvent.change(input, { target: { value: '250' } });
      expect(changed).toHaveBeenLastCalledWith(
        expect.objectContaining({ trailPerc: max }),
      );
      if (isCombo) {
        view.rerender(
          createElement(OrderExecutionSettings, {
            bare: true,
            stage: 'tp',
            offerTrailing: true,
            modeContext: { isCombo },
            value: { mode: 'market', trail: true, trailPerc: 250 },
            onChange: changed,
          }),
        );
        expect(
          (view.container.querySelector('input[max="250"]') as HTMLInputElement)
            .value,
        ).toBe('250');
      }
    });

    it(`${isCombo ? 'Combo' : 'DCA'} actual variable-selection and refresh callbacks agree`, () => {
      state.isCombo = isCombo;
      renderWithRouter(
        createElement(ExitExecutionRow, { stage: 'tp', isCombo }),
      );
      expect(state.selected).toBeTypeOf('function');
      expect(state.resolved).toBeTypeOf('function');
      for (const callback of [state.selected, state.resolved]) {
        callback?.({ value: '250' });
        expect(state.setValue).toHaveBeenLastCalledWith(
          expect.objectContaining({
            trail: true,
            trailPerc: isCombo ? 250 : 10,
          }),
        );
      }
    });
  }
});
